import { format, parseISO, addMinutes, getISODay } from 'date-fns';
import { fr } from 'date-fns/locale';

export const dayKey = (d: Date) => format(d, 'yyyy-MM-dd');
export const toLocal = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm");
export const parse = (s: string) => parseISO(s);
export const minutesOfDay = (s: string) => {
  const d = parseISO(s);
  return d.getHours() * 60 + d.getMinutes();
};
export const hm = (s: string) => format(parseISO(s), 'HH:mm');
export const shift = (s: string, min: number) => toLocal(addMinutes(parseISO(s), min));
export const isoDay = (d: Date) => getISODay(d); // 1 = lundi
export const fmt = (d: Date, f: string) => format(d, f, { locale: fr });
export const durationMin = (a: string, b: string) => (parseISO(b).getTime() - parseISO(a).getTime()) / 60000;
