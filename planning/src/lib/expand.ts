import type { Override, PlanEvent, PlanningData, SportProgram, Task, TravelRule } from '../types';
import { getISOWeek } from 'date-fns';
import { dayKey, isoDay, shift } from './dates';

export interface ExpandInput {
  base: PlanningData;
  localEvents: PlanEvent[];
  icalEvents: PlanEvent[];
  /** Google Agenda (lecture seule). */
  googleEvents?: PlanEvent[];
  tasks: Task[];
  programOverrides?: Record<string, SportProgram>;
  exerciseChecks?: Record<string, string[]>;
  overrides: Record<string, Override>;
  travelOverrides: Record<string, { minutesTo: number; minutesBack: number }>;
}

function applyOverride(e: PlanEvent, ov?: Override): PlanEvent | null {
  if (!ov) return e;
  if (ov.hidden) return null;
  return { ...e, ...ov.patch, subtasks: ov.subtasks ?? e.subtasks };
}

function matches(rule: TravelRule, e: PlanEvent): boolean {
  if (e.category === 'trajet' || e.allDay) return false;
  const m = rule.match;
  if (e.source === 'task' || e.source === 'google') return false;
  if (m.ical && e.source === 'ical') return true;
  if (m.categories?.includes(e.category)) return true;
  if (m.keywords?.length) {
    const hay = `${e.title} ${e.location ?? ''}`.toLowerCase();
    return m.keywords.some((k) => hay.includes(k.toLowerCase()));
  }
  return false;
}

/**
 * Trajets : un aller avant le premier événement concerné de la journée,
 * un retour après le dernier. Pas de trajet entre deux cours consécutifs.
 */
function travelFor(day: string, events: PlanEvent[], input: ExpandInput): PlanEvent[] {
  const out: PlanEvent[] = [];
  for (const rule of input.base.travel) {
    const t = { ...rule, ...input.travelOverrides[rule.id] };
    const hit = events.filter((e) => matches(rule, e));
    if (!hit.length) continue;
    const first = hit.reduce((a, b) => (a.start <= b.start ? a : b));
    const last = hit.reduce((a, b) => (a.end >= b.end ? a : b));
    if (t.minutesTo > 0)
      out.push({
        id: `trajet-${rule.id}-aller@${day}`,
        title: `Trajet → ${rule.label}`,
        start: shift(first.start, -t.minutesTo),
        end: first.start,
        category: 'trajet',
        source: 'auto',
      });
    if (t.minutesBack > 0)
      out.push({
        id: `trajet-${rule.id}-retour@${day}`,
        title: `Trajet ${rule.label} → maison`,
        start: last.end,
        end: shift(last.end, t.minutesBack),
        category: 'trajet',
        source: 'auto',
      });
  }
  return out;
}

/** Tous les événements d'une journée, triés, avec récurrences, overrides et trajets. */
export function eventsForDay(date: Date, input: ExpandInput): PlanEvent[] {
  const day = dayKey(date);
  const wd = isoDay(date);
  const raw: PlanEvent[] = [];

  for (const r of input.base.recurring) {
    if (!r.days.includes(wd)) continue;
    if (r.from && day < r.from) continue;
    if (r.until && day > r.until) continue;
    if (r.weeks && (getISOWeek(date) % 2 === 0 ? 'paire' : 'impaire') !== r.weeks) continue;
    const id = `${r.id}@${day}`;
    // Séance de sport : tout vient du programme (planning.json, ou version modifiée dans l'app).
    const prog = r.program ? (input.programOverrides?.[r.program] ?? input.base.sportPrograms?.[r.program]) : undefined;
    if (r.program && !prog) continue;
    const start = `${day}T${prog ? prog.start : r.start}`;
    raw.push({
      id,
      title: prog ? prog.title : (r.title ?? ''),
      start,
      end: prog ? shift(start, prog.duration) : `${day}T${r.end}`,
      category: r.category,
      location: r.location,
      details: prog ? prog.notes : r.details,
      exercises: prog ? prog.exercises : r.exercises,
      programId: r.program,
      exercisesDone: r.program ? (input.exerciseChecks?.[id] ?? []) : undefined,
      why: r.why,
      subtasks: r.subtasks?.map((label, i) => ({ id: String(i), label, done: false })),
      source: 'recurring',
    });
  }
  for (const e of input.base.events) if (e.start.startsWith(day)) raw.push({ ...e, source: 'base' });
  for (const e of input.localEvents) if (e.start.startsWith(day)) raw.push({ ...e, source: 'local' });
  // Événements importés : une journée entière peut couvrir plusieurs jours (fin exclue).
  const onDay = (e: PlanEvent) =>
    e.allDay ? e.start.slice(0, 10) <= day && (day < e.end.slice(0, 10) || e.start.slice(0, 10) === day) : e.start.startsWith(day);
  for (const e of input.icalEvents) if (onDay(e)) raw.push(e);
  for (const e of input.googleEvents ?? []) if (onDay(e)) raw.push(e);

  // Tâches placées sur un créneau : elles deviennent des blocs (non concernés par les trajets).
  for (const t of input.tasks) {
    if (t.date !== day || !t.start) continue;
    const start = `${day}T${t.start}`;
    raw.push({
      id: `task:${t.id}`,
      taskId: t.id,
      title: t.title,
      start,
      end: shift(start, t.duration),
      category: t.category,
      details: t.notes,
      done: t.done,
      source: 'task',
    });
  }

  const visible = raw
    .map((e) => applyOverride(e, input.overrides[e.id]))
    .filter((e): e is PlanEvent => !!e);

  const travel = travelFor(day, visible, input)
    .map((e) => applyOverride(e, input.overrides[e.id]))
    .filter((e): e is PlanEvent => !!e);

  return [...visible, ...travel].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** Positionnement en colonnes des événements qui se chevauchent. */
export function layoutColumns(events: PlanEvent[]): Map<string, { col: number; cols: number }> {
  const res = new Map<string, { col: number; cols: number }>();
  let cluster: PlanEvent[] = [];
  let clusterEnd = '';
  const flush = () => {
    const colsEnd: string[] = [];
    const assign: [string, number][] = [];
    for (const e of cluster) {
      let c = colsEnd.findIndex((end) => end <= e.start);
      if (c === -1) c = colsEnd.length;
      colsEnd[c] = e.end;
      assign.push([e.id, c]);
    }
    for (const [id, col] of assign) res.set(id, { col, cols: colsEnd.length });
    cluster = [];
  };
  for (const e of events) {
    if (cluster.length && e.start >= clusterEnd) flush();
    cluster.push(e);
    clusterEnd = cluster.length === 1 || e.end > clusterEnd ? e.end : clusterEnd;
  }
  if (cluster.length) flush();
  return res;
}
