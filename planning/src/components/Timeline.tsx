import { isToday } from 'date-fns';
import { useEffect, useState } from 'react';
import type { PlanEvent } from '../types';
import { fmt, hm, minutesOfDay } from '../lib/dates';
import { layoutColumns } from '../lib/expand';
import { exerciseProgress } from '../lib/stats';
import { alpha, useCategories } from '../lib/useCategories';

interface Props {
  days: Date[];
  eventsByDay: PlanEvent[][];
  startHour: number;
  endHour: number;
  hourHeight: number;
  compact?: boolean;
  onOpen: (e: PlanEvent) => void;
  onDayClick?: (d: Date) => void;
  /** Vue jour : colonne utilisée pour le glisser-déposer. */
  columnRef?: React.Ref<HTMLDivElement>;
  onToggleTask?: (taskId: string) => void;
  onDragTask?: (ev: React.PointerEvent, e: PlanEvent, offsetY: number) => void;
}

function useNowMinutes() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  return now.getHours() * 60 + now.getMinutes();
}

export function Timeline({
  days,
  eventsByDay,
  startHour,
  endHour,
  hourHeight,
  compact,
  onOpen,
  onDayClick,
  columnRef,
  onToggleTask,
  onDragTask,
}: Props) {
  const nowMin = useNowMinutes();
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i);
  const height = (endHour - startHour) * hourHeight;
  const y = (min: number) => ((min - startHour * 60) / 60) * hourHeight;
  const gutter = compact ? 30 : 44;

  return (
    <div>
      {compact && (
        <div className="sticky top-0 z-20 flex bg-bg/95 backdrop-blur border-b border-line" style={{ paddingLeft: gutter }}>
          {days.map((d) => {
            const today = isToday(d);
            return (
              <button key={d.toISOString()} onClick={() => onDayClick?.(d)} className="flex-1 py-2 text-center">
                <div className="text-[10px] uppercase tracking-wide text-muted">{fmt(d, 'EEEEE')}</div>
                <div
                  className={`mx-auto mt-0.5 grid h-7 w-7 place-items-center rounded-full text-[14px] font-semibold ${
                    today ? 'bg-accent text-white' : 'text-white'
                  }`}
                >
                  {fmt(d, 'd')}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative" style={{ height: height + 24, paddingTop: 12 }}>
        {/* Lignes des heures */}
        {hours.map((h) => (
          <div key={h} className="absolute left-0 right-0 flex items-start" style={{ top: 12 + y(h * 60) }}>
            <span
              className="-translate-y-1/2 pr-2 text-right text-[11px] tabular-nums text-muted"
              style={{ width: gutter }}
            >
              {compact ? h : `${String(h).padStart(2, '0')}:00`}
            </span>
            <div className="flex-1 border-t border-line/70" />
          </div>
        ))}

        {/* Colonnes des jours */}
        <div className="absolute bottom-0 right-0 flex" style={{ left: gutter, top: 12, height }}>
          {days.map((d, i) => {
            // Les « journées entières » s'affichent au-dessus de la timeline, pas dedans.
            const evs = (eventsByDay[i] ?? []).filter((e) => !e.allDay);
            const cols = layoutColumns(evs);
            return (
              <div
                key={d.toISOString()}
                ref={days.length === 1 ? columnRef : undefined}
                className={`relative flex-1 ${compact && i > 0 ? 'border-l border-line/50' : ''}`}
              >
                {evs.map((e) => {
                  const s = minutesOfDay(e.start);
                  const en = Math.max(minutesOfDay(e.end), s + 15);
                  const { col, cols: n } = cols.get(e.id) ?? { col: 0, cols: 1 };
                  return (
                    <EventBlock
                      key={e.id}
                      e={e}
                      compact={compact}
                      style={{
                        top: y(s) + 1,
                        height: Math.max(y(en) - y(s) - 2, compact ? 14 : 22),
                        left: `calc(${(col / n) * 100}% + ${compact ? 1 : 2}px)`,
                        width: `calc(${100 / n}% - ${compact ? 2 : 4}px)`,
                      }}
                      onOpen={onOpen}
                      onToggleTask={onToggleTask}
                      onDragTask={onDragTask}
                    />
                  );
                })}
                {isToday(d) && nowMin >= startHour * 60 && nowMin <= endHour * 60 && (
                  <div className="pointer-events-none absolute left-0 right-0 z-10" style={{ top: y(nowMin) }}>
                    <div className="relative h-[2px] bg-accent">
                      <div className="absolute -left-1 -top-[4px] h-2.5 w-2.5 rounded-full bg-accent" />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function EventBlock({
  e,
  compact,
  style,
  onOpen,
  onToggleTask,
  onDragTask,
}: {
  e: PlanEvent;
  compact?: boolean;
  style: React.CSSProperties;
  onOpen: (e: PlanEvent) => void;
  onToggleTask?: (taskId: string) => void;
  onDragTask?: (ev: React.PointerEvent, e: PlanEvent, offsetY: number) => void;
}) {
  const cats = useCategories();
  const color = cats[e.category]?.color ?? '#8e8e93';
  // Pastille d'avancement : exercices cochés pour le sport, sinon sous-tâches.
  const subs = e.programId ? (e.exercises ?? []) : (e.subtasks ?? []);
  const done = e.programId ? exerciseProgress(e).done : (e.subtasks ?? []).filter((t) => t.done).length;
  const travel = e.category === 'trajet';
  const short = (style.height as number) < (compact ? 30 : 44);
  const isTask = e.source === 'task' && !!e.taskId;

  // Tâche en vue jour : case à cocher à gauche, poignée de glisser à droite (zones tactiles de 40 px).
  if (isTask && !compact) {
    return (
      <div
        className="absolute flex items-start gap-1 overflow-hidden rounded-xl pl-1 pr-0.5"
        style={{
          ...style,
          opacity: e.done ? 0.55 : 1,
          background: `linear-gradient(100deg, ${alpha(color, 0.24)} 0%, ${alpha(color, 0.1)} 100%), #15141c`,
          border: `1.5px solid ${alpha(color, 0.55)}`,
        }}
      >
        <button
          onClick={() => onToggleTask?.(e.taskId!)}
          className="grid h-10 w-10 shrink-0 place-items-center"
          aria-label={e.done ? 'Marquer non faite' : 'Marquer faite'}
          style={{ marginTop: short ? -9 : -4 }}
        >
          <span
            className="grid h-6 w-6 place-items-center rounded-full border-2 text-[13px] font-bold text-black"
            style={{ borderColor: color, background: e.done ? color : 'transparent' }}
          >
            {e.done ? '✓' : ''}
          </span>
        </button>
        <button onClick={() => onOpen(e)} className="min-w-0 flex-1 self-stretch py-1.5 text-left">
          <div className={`truncate text-[14px] font-semibold leading-tight ${e.done ? 'line-through' : ''}`}>{e.title}</div>
          {!short && (
            <div className="mt-0.5 text-[12px] tabular-nums text-white/65">
              {hm(e.start)} – {hm(e.end)}
            </div>
          )}
        </button>
        <div
          onPointerDown={(ev) => {
            const top = (ev.currentTarget.parentElement as HTMLElement).getBoundingClientRect().top;
            onDragTask?.(ev, e, ev.clientY - top);
          }}
          className="grid h-10 w-10 shrink-0 cursor-grab touch-none place-items-center text-[20px] text-white/50"
          style={{ marginTop: short ? -9 : -4 }}
          aria-label="Déplacer"
          role="button"
        >
          ⠿
        </div>
      </div>
    );
  }

  return (
    <button
      onClick={() => onOpen(e)}
      className={`absolute flex flex-col justify-start overflow-hidden text-left active:scale-[.98] transition ${
        compact ? 'rounded-md px-1 py-0.5' : 'rounded-xl px-2.5 py-1.5'
      }`}
      style={{
        ...style,
        opacity: e.done ? 0.55 : 1,
        background: travel
          ? alpha(color, 0.06)
          : `linear-gradient(100deg, ${alpha(color, 0.24)} 0%, ${alpha(color, 0.1)} 100%), #15141c`,
        ...(travel
          ? { border: `1px dashed ${alpha(color, 0.4)}` }
          : { borderLeft: `3px solid ${color}`, boxShadow: `inset 0 0 0 1px ${alpha(color, 0.12)}` }),
      }}
    >
      <div
        className={`flex items-baseline gap-1.5 leading-tight ${compact ? 'text-[10px]' : 'text-[14px]'} font-semibold`}
        style={{ color: travel ? '#c7c7cc' : '#fff' }}
      >
        <span className={compact ? 'line-clamp-3 [hyphens:auto] [overflow-wrap:anywhere]' : 'truncate'}>{e.title}</span>
        {!compact && short && <span className="shrink-0 text-[12px] font-normal text-white/60">{hm(e.start)}</span>}
      </div>
      {!compact && !short && (
        <div className="mt-0.5 flex items-center gap-2 text-[12px] text-white/65">
          <span className="tabular-nums">
            {hm(e.start)} – {hm(e.end)}
          </span>
          {e.location && <span className="truncate">· {e.location}</span>}
          {subs.length > 0 && (
            <span className="ml-auto shrink-0 rounded-full px-1.5 text-[11px]" style={{ background: alpha(color, 0.3) }}>
              {done === subs.length ? '✓' : `${done}/${subs.length}`}
            </span>
          )}
        </div>
      )}
    </button>
  );
}
