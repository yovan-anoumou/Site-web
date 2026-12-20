import ICAL from 'ical.js';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Fonction serveur Vercel : GET /api/agenda
 *
 * Lit deux calendriers iCal dont les liens restent secrets (variables d'environnement) :
 *   - FAC_ICS_URL    : emploi du temps de la fac (ADE)
 *   - GOOGLE_ICS_URL : « adresse secrète au format iCal » de Google Agenda
 * et renvoie leurs événements en JSON, heures en Europe/Paris.
 *
 * Aucun paramètre n'est accepté : ce n'est donc pas un proxy ouvert.
 * Si ACCESS_KEY est définie, la requête doit porter l'en-tête « x-access-key »
 * avec la même valeur : sans ça, n'importe qui connaissant l'adresse du site
 * pourrait lire ton agenda.
 * Ce fichier est autonome (pas d'import local) pour éviter les soucis de
 * résolution de modules dans les fonctions Vercel. L'app réutilise `parseIcs`
 * pour l'import manuel d'un fichier .ics.
 */

export interface EdtEvent {
  uid: string;
  title: string;
  start: string; // "yyyy-MM-ddTHH:mm" heure de Paris ; "yyyy-MM-ddT00:00" si journée entière
  end: string; // fin exclue ; pour une journée entière : le lendemain à 00:00
  location?: string;
  details?: string;
  allDay?: boolean;
}

/* ---------- Dates ---------- */

const parisFmt = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const p2 = (n: number) => String(n).padStart(2, '0');
/** Date JS (instant absolu) → heure murale de Paris. */
const instantToParis = (d: Date) => parisFmt.format(d).replace(' ', 'T');
/** Heure « murale » telle qu'écrite dans le fichier. */
const wall = (t: ICAL.Time) => `${t.year}-${p2(t.month)}-${p2(t.day)}T${p2(t.hour)}:${p2(t.minute)}`;

/**
 * Convertit une heure iCal en heure de Paris :
 * - journée entière : la date à 00:00 ;
 * - UTC (…Z) ou fuseau connu (VTIMEZONE du fichier) : conversion exacte ;
 * - heure « flottante » ou fuseau inconnu : on la prend telle quelle (= heure de Paris).
 */
function toParis(t: ICAL.Time): string {
  if (t.isDate) return `${t.year}-${p2(t.month)}-${p2(t.day)}T00:00`;
  const z = t.zone;
  const known =
    z && (z === ICAL.Timezone.utcTimezone || z.tzid === 'UTC' || (z.tzid !== 'floating' && ICAL.TimezoneService.has(z.tzid)));
  return known && z !== ICAL.Timezone.localTimezone ? instantToParis(t.toJSDate()) : wall(t);
}

/* ---------- Nettoyage des descriptions ADE ---------- */

/**
 * La description ADE mélange codes de groupes (B2TCS4TDBDMRC1, MDEE…), statuts
 * (« A Attester », #TRANSFERE#…) et le nom de l'enseignant. On ne garde que les noms.
 * Pour les autres agendas (Google), on garde la description telle quelle.
 */
function cleanDescription(raw: string | null | undefined, isAde: boolean): string | undefined {
  if (!raw) return undefined;
  if (!isAde) return raw.trim().slice(0, 2000) || undefined;
  const names = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[A-ZÀ-Ý][a-zà-ÿ'-]+(?: [A-ZÀ-Ýa-zà-ÿ'-]+)+$/.test(l) && !/^A Attester$/i.test(l));
  if (!names.length) return undefined;
  return `${names.length > 1 ? 'Enseignants' : 'Enseignant'} : ${names.join(', ')}`;
}

/* ---------- Analyse d'un fichier .ics ---------- */

const DAY = 86400000;

/**
 * Analyse un fichier iCal et renvoie les événements entre `from` et `to`.
 * Gère : RRULE (récurrences), EXDATE (dates exclues), RECURRENCE-ID (occurrence
 * modifiée), STATUS:CANCELLED (annulé), événements « journée entière », VTIMEZONE.
 */
export function parseIcs(
  text: string,
  from = new Date(Date.now() - 60 * DAY),
  to = new Date(Date.now() + 365 * DAY),
): EdtEvent[] {
  const comp = new ICAL.Component(ICAL.parse(text));
  const isAde = /PRODID:-\/\/ADE/i.test(text);

  // Fuseaux horaires déclarés dans le fichier (Google en fournit toujours).
  for (const tz of comp.getAllSubcomponents('vtimezone')) {
    const tzid = tz.getFirstPropertyValue('tzid');
    if (typeof tzid === 'string' && !ICAL.TimezoneService.has(tzid)) ICAL.TimezoneService.register(tz);
  }

  const winStart = ICAL.Time.fromJSDate(from, true);
  const winEnd = ICAL.Time.fromJSDate(to, true);

  // Regroupe par UID : l'événement « maître » et ses occurrences modifiées.
  const masters = new Map<string, ICAL.Component>();
  const exceptions = new Map<string, ICAL.Component[]>();
  for (const v of comp.getAllSubcomponents('vevent')) {
    const uid = String(v.getFirstPropertyValue('uid') ?? '');
    if (v.hasProperty('recurrence-id')) exceptions.set(uid, [...(exceptions.get(uid) ?? []), v]);
    else masters.set(uid || `sans-uid-${masters.size}`, v);
  }

  const out: EdtEvent[] = [];
  const push = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time, uid: string) => {
    if (String(item.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return;
    const allDay = start.isDate;
    let e = toParis(end);
    if (allDay && e === toParis(start)) {
      // DTEND absent pour une journée entière : on la fait durer 1 jour.
      const n = start.clone();
      n.day += 1;
      e = toParis(n);
    }
    out.push({
      uid,
      title: (item.summary || 'Sans titre').replace(/\s+/g, ' ').trim(),
      start: toParis(start),
      end: e,
      location: item.location?.trim() || undefined,
      details: cleanDescription(item.description, isAde),
      allDay: allDay || undefined,
    });
  };

  for (const [uid, master] of masters) {
    const ev = new ICAL.Event(master);
    if (!ev.startDate) continue;
    for (const x of exceptions.get(uid) ?? []) ev.relateException(x);
    exceptions.delete(uid);

    if (!ev.isRecurring()) {
      const end = ev.endDate ?? ev.startDate;
      if (end.compare(winStart) < 0 || ev.startDate.compare(winEnd) > 0) continue;
      push(ev, ev.startDate, end, uid);
      continue;
    }

    // Récurrence : on parcourt les occurrences jusqu'à la fin de la fenêtre.
    const it = ev.iterator();
    for (let next = it.next(), guard = 0; next && guard < 3000; next = it.next(), guard++) {
      if (next.compare(winEnd) > 0) break;
      const det = ev.getOccurrenceDetails(next);
      if (det.endDate.compare(winStart) < 0) continue;
      push(det.item, det.startDate, det.endDate, `${uid}@${toParis(det.recurrenceId)}`);
    }
  }

  // Occurrences modifiées dont l'événement maître est absent du fichier.
  for (const [uid, list] of exceptions)
    for (const x of list) {
      const ev = new ICAL.Event(x);
      if (ev.startDate) push(ev, ev.startDate, ev.endDate ?? ev.startDate, `${uid}@${toParis(ev.startDate)}`);
    }

  // ADE exporte parfois le même créneau en double (un par sous-groupe) : on fusionne.
  const byKey = new Map<string, EdtEvent>();
  for (const e of out) {
    const key = `${e.title}|${e.start}|${e.end}`;
    const prev = byKey.get(key);
    if (!prev) byKey.set(key, e);
    else {
      if (e.location && !prev.location?.includes(e.location))
        prev.location = prev.location ? `${prev.location} / ${e.location}` : e.location;
      if (e.details && e.details !== prev.details) prev.details = [prev.details, e.details].filter(Boolean).join('\n');
    }
  }
  return [...byKey.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/* ---------- Fonction serveur ---------- */

interface SourceResult {
  configured: boolean;
  events: EdtEvent[];
  error?: string;
}

async function load(url: string | undefined): Promise<SourceResult> {
  if (!url) return { configured: false, events: [] };
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'planning-pwa/1.0' } });
    if (!r.ok) return { configured: true, events: [], error: `Le serveur a répondu ${r.status}.` };
    const text = await r.text();
    if (!text.includes('BEGIN:VCALENDAR'))
      return { configured: true, events: [], error: "La réponse n'est pas un fichier iCal (lien expiré ou faux ?)." };
    return { configured: true, events: parseIcs(text) };
  } catch (e) {
    return { configured: true, events: [], error: `Impossible de joindre le calendrier : ${(e as Error).message}` };
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const key = process.env.ACCESS_KEY;
  if (key && req.headers['x-access-key'] !== key) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'Clé d’accès manquante ou fausse : saisis-la dans Réglages.' }));
    return;
  }
  const [fac, google] = await Promise.all([
    load(process.env.FAC_ICS_URL || process.env.ICAL_URL),
    load(process.env.GOOGLE_ICS_URL),
  ]);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  // Données personnelles : pas de cache partagé (CDN), sinon la clé d'accès serait contournée.
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(JSON.stringify({ fetchedAt: new Date().toISOString(), fac, google }));
}
