import type { PlanEvent } from '../types';
import { hm, parse } from './dates';

/**
 * Rappels locaux. Limite connue : ils ne partent que si l'app est ouverte
 * (ou vient d'être mise en arrière-plan). Une PWA ne peut pas programmer
 * une notification à l'avance sans serveur de push.
 */
export function notificationsSupported() {
  return 'Notification' in window && 'serviceWorker' in navigator;
}

export async function askPermission(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  const p = await Notification.requestPermission();
  return p === 'granted';
}

export async function checkReminders(
  events: PlanEvent[],
  minutesBefore: number,
  notified: Record<string, number>,
  mark: (id: string) => void,
) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const now = Date.now();
  const reg = await navigator.serviceWorker.ready;
  for (const e of events) {
    if (e.category === 'repas' || notified[e.id]) continue;
    const t = parse(e.start).getTime();
    const delta = (t - now) / 60000;
    if (delta <= minutesBefore && delta > -1) {
      mark(e.id);
      await reg.showNotification(e.title, {
        body: `${hm(e.start)} – ${hm(e.end)}${e.location ? ` · ${e.location}` : ''}`,
        tag: e.id,
        icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
      });
    }
  }
}
