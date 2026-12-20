import type { PlanEvent, Task } from '../types';
import { alpha, useCategories } from '../lib/useCategories';
import { fmtDuration } from './TaskSheet';

/**
 * Tâches du jour sans heure, au-dessus de la timeline.
 * Chaque ligne : case à cocher, titre, durée, poignée ⠿ pour la glisser sur un créneau.
 * Les événements « journée entière » (Google Agenda) s'affichent aussi ici, en lecture seule.
 */
export function UnscheduledList({
  tasks,
  allDay,
  onToggle,
  onOpen,
  onOpenEvent,
  onDragStart,
}: {
  tasks: Task[];
  allDay: PlanEvent[];
  onToggle: (id: string) => void;
  onOpen: (t: Task) => void;
  onOpenEvent: (e: PlanEvent) => void;
  onDragStart: (ev: React.PointerEvent, t: Task) => void;
}) {
  const cats = useCategories();
  if (!tasks.length && !allDay.length) return null;

  return (
    <div className="mx-5 mb-3 space-y-2">
      {allDay.map((e) => {
        const color = cats[e.category]?.color ?? '#8e8e93';
        return (
          <button
            key={e.id}
            onClick={() => onOpenEvent(e)}
            className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-4 text-left"
            style={{ background: alpha(color, 0.14), borderLeft: `3px solid ${color}` }}
          >
            <span className="label shrink-0 text-[10px]" style={{ color }}>
              Journée
            </span>
            <span className="truncate text-[15px] font-medium">{e.title}</span>
          </button>
        );
      })}

      {tasks.length > 0 && <div className="label pt-1">Sans heure · {tasks.filter((t) => !t.done).length} à faire</div>}
      {tasks.map((t) => {
        const color = cats[t.category]?.color ?? '#8e8e93';
        return (
          <div key={t.id} className="card flex min-h-14 items-center gap-1 pl-1" style={{ opacity: t.done ? 0.55 : 1 }}>
            <button
              onClick={() => onToggle(t.id)}
              className="grid h-12 w-12 shrink-0 place-items-center"
              aria-label={t.done ? 'Marquer non faite' : 'Marquer faite'}
            >
              <span
                className="grid h-6 w-6 place-items-center rounded-full border-2 text-[13px] font-bold text-black"
                style={{ borderColor: color, background: t.done ? color : 'transparent' }}
              >
                {t.done ? '✓' : ''}
              </span>
            </button>
            <button onClick={() => onOpen(t)} className="min-w-0 flex-1 py-2 text-left">
              <div className={`truncate text-[15px] font-semibold ${t.done ? 'line-through' : ''}`}>{t.title}</div>
              <div className="text-[12px] text-muted">
                <span style={{ color }}>●</span> {cats[t.category]?.label} · {fmtDuration(t.duration)}
              </div>
            </button>
            {!t.done && (
              <div
                onPointerDown={(ev) => onDragStart(ev, t)}
                className="grid h-14 w-12 shrink-0 cursor-grab touch-none place-items-center text-[22px] text-white/45"
                role="button"
                aria-label="Glisser sur la timeline"
              >
                ⠿
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
