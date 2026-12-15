import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseIcs } from '../shared/ics.js';

/**
 * Proxy iCal : lit uniquement process.env.ICAL_URL (aucun paramètre accepté,
 * donc pas de proxy ouvert), parse le flux et renvoie du JSON en heure de Paris.
 */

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
