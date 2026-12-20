import { addDays, isBefore } from 'date-fns';
import type { PlanEvent, Task } from '../types';
import { durationMin, parse } from './dates';
import { eventsForDay, type ExpandInput } from './expand';

const allDone = (e: PlanEvent) => !!e.subtasks?.length && e.subtasks.every((t) => t.done);

/**
 * Progression du jour : une tâche cochée = 1 point, une sous-tâche cochée = 1 point,
 * un événement d'agenda sans sous-tâche compte quand il est terminé.
 */
export function dayProgress(events: PlanEvent[], tasks: Task[], now = new Date()) {
  let done = tasks.filter((t) => t.done).length;
  let total = tasks.length;
  for (const e of events) {
    if (e.category === 'trajet' || e.source === 'task' || e.allDay) continue;
    if (e.subtasks?.length) {
      total += e.subtasks.length;
      done += e.subtasks.filter((t) => t.done).length;
    } else {
      total += 1;
      if (isBefore(parse(e.end), now)) done += 1;
    }
  }
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

export function dayStats(events: PlanEvent[]) {
  const subs = events.flatMap((e) => e.subtasks ?? []);
  const coursMin = events
    .filter((e) => e.source === 'ical')
    .reduce((a, e) => a + durationMin(e.start, e.end), 0);
  const sport = events.find((e) => e.category === 'sport');
  const depart = events.find((e) => e.category === 'trajet' && e.id.includes('-aller@'));
  return { subsDone: subs.filter((t) => t.done).length, subsTotal: subs.length, coursMin, sport, depart };
}

/** Série : séances de sport consécutives entièrement cochées (on ignore celle du jour si pas encore faite). */
export function sportStreak(input: ExpandInput, today = new Date()) {
  let streak = 0;
  for (let i = 0; i < 90; i++) {
    const evs = eventsForDay(addDays(today, -i), input).filter((e) => e.category === 'sport');
    for (const e of evs) {
      if (allDone(e)) streak++;
      else if (i === 0) continue;
      else return streak;
    }
  }
  return streak;
}
