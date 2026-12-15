import ICAL from 'ical.js';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Proxy iCal : lit uniquement process.env.ICAL_URL (aucun paramètre accepté,
 * donc pas de proxy ouvert), parse le flux et renvoie du JSON en heure de Paris.
 */

export interface EdtEvent {
  uid: string;
  title: string;
  start: string; // "yyyy-MM-ddTHH:mm" heure de Paris
  end: string;
  location?: string;
  details?: string;
}

const parisFmt = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function toParis(d: Date): string {
  // sv-SE donne "2026-12-15 08:00"
  return parisFmt.format(d).replace(' ', 'T');
}

function cleanDescription(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\(Export(é|e) le/i.test(l) && !/^\(Updated/i.test(l));
  return lines.length ? lines.join('\n') : undefined;
}

export function parseIcs(text: string): EdtEvent[] {
  const comp = new ICAL.Component(ICAL.parse(text));
  const out: EdtEvent[] = [];
  for (const v of comp.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(v);
    if (!ev.startDate || !ev.endDate) continue;
    out.push({
      uid: ev.uid || `${ev.summary}-${ev.startDate.toString()}`,
      title: (ev.summary || 'Cours').trim(),
      start: toParis(ev.startDate.toJSDate()),
      end: toParis(ev.endDate.toJSDate()),
      location: ev.location?.trim() || undefined,
      details: cleanDescription(ev.description),
    });
  }
  out.sort((a, b) => a.start.localeCompare(b.start));
  return out;
}

function send(res: ServerResponse, status: number, body: unknown, cache = 'no-store') {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(JSON.stringify(body));
}

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  const url = process.env.ICAL_URL;
  if (!url) return send(res, 500, { error: "Variable ICAL_URL non configurée sur le serveur." });

  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'planning-pwa/1.0' } });
    if (!r.ok) return send(res, 502, { error: `Le serveur de la fac a répondu ${r.status}.` });
    const text = await r.text();
    if (!text.includes('BEGIN:VCALENDAR')) {
      return send(res, 502, { error: "La réponse de la fac n'est pas un fichier iCal (URL expirée ?)." });
    }
    const events = parseIcs(text);
    // Cache CDN 10 min, puis resservi périmé pendant 1 h pendant la revalidation.
    return send(res, 200, { fetchedAt: new Date().toISOString(), events }, 's-maxage=600, stale-while-revalidate=3600');
  } catch (e) {
    return send(res, 502, { error: `Impossible de joindre la fac : ${(e as Error).message}` });
  }
}
