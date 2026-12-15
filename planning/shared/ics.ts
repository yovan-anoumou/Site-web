import ICAL from 'ical.js';

/** Événement de l'emploi du temps, heures en Europe/Paris. Partagé entre le serveur et l'app. */
export interface EdtEvent {
  uid: string;
  title: string;
  start: string; // "yyyy-MM-ddTHH:mm"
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
const toParis = (d: Date) => parisFmt.format(d).replace(' ', 'T');

/**
 * La description ADE mélange codes de groupes (B2TCS4TDBDMRC1, MDEE…), statuts
 * (« A Attester », #TRANSFERE#…) et le nom de l'enseignant. On ne garde que les noms.
 */
function teachers(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const names = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[A-ZÀ-Ý][a-zà-ÿ'-]+(?: [A-ZÀ-Ýa-zà-ÿ'-]+)+$/.test(l) && !/^A Attester$/i.test(l));
  if (!names.length) return undefined;
  return `${names.length > 1 ? 'Enseignants' : 'Enseignant'} : ${names.join(', ')}`;
}

export function parseIcs(text: string): EdtEvent[] {
  const comp = new ICAL.Component(ICAL.parse(text));
  const byKey = new Map<string, EdtEvent>();
  for (const v of comp.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(v);
    if (!ev.startDate || !ev.endDate) continue;
    const e: EdtEvent = {
      uid: ev.uid || `${ev.summary}-${ev.startDate.toString()}`,
      title: (ev.summary || 'Cours').replace(/\s+/g, ' ').trim(),
      start: toParis(ev.startDate.toJSDate()),
      end: toParis(ev.endDate.toJSDate()),
      location: ev.location?.trim() || undefined,
      details: teachers(ev.description),
    };
    // ADE exporte parfois le même créneau en double (un par sous-groupe, salles différentes) : on fusionne.
    const key = `${e.title}|${e.start}|${e.end}`;
    const prev = byKey.get(key);
    if (prev) {
      if (e.location && !prev.location?.includes(e.location))
        prev.location = prev.location ? `${prev.location} / ${e.location}` : e.location;
      if (e.details && e.details !== prev.details) prev.details = [prev.details, e.details].filter(Boolean).join('\n');
    } else byKey.set(key, e);
  }
  return [...byKey.values()].sort((a, b) => a.start.localeCompare(b.start));
}
