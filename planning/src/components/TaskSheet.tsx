import { addDays } from 'date-fns';
import { useState } from 'react';
import type { CategoryId, Task } from '../types';
import { dayKey } from '../lib/dates';
import { useStore } from '../lib/store';
import { alpha } from '../lib/useCategories';
import { Btn, Sheet } from './Sheet';

const field = 'w-full rounded-2xl bg-surface-2 px-4 py-3.5 text-[16px] outline-none placeholder:text-muted';
const DURATIONS = [15, 30, 45, 60, 90, 120];

/** 15 → « 15 min », 60 → « 1 h », 90 → « 1 h 30 ». */
export const fmtDuration = (m: number) =>
  m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;

/** Gros bouton de choix (« chip ») utilisé pour le type, la durée, le jour. */
function Chip({ on, children, onClick, color }: { on: boolean; children: React.ReactNode; onClick: () => void; color?: string }) {
  const c = color ?? '#7c5cff';
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 rounded-2xl px-4 text-[15px] font-semibold transition active:scale-95"
      style={{ background: on ? c : alpha(c, 0.14), color: on ? (color ? '#000' : '#fff') : c }}
    >
      {children}
    </button>
  );
}

/**
 * Création / modification d'une tâche.
 * `task` absent = nouvelle tâche, pré-réglée sur `day` (sans heure).
 */
export function TaskSheet({ task, day, onClose }: { task?: Task; day: Date; onClose: () => void }) {
  const categories = useStore((s) => s.base.categories).filter((c) => c.id !== 'trajet' && c.id !== 'agenda');
  const { addTask, updateTask, deleteTask, toggleTask } = useStore();

  const today = dayKey(new Date());
  const tomorrow = dayKey(addDays(new Date(), 1));
  const [title, setTitle] = useState(task?.title ?? '');
  const [category, setCategory] = useState<CategoryId>(task?.category ?? 'perso');
  const [duration, setDuration] = useState(task?.duration ?? 30);
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [date, setDate] = useState<string | undefined>(task ? task.date : dayKey(day));
  const [start, setStart] = useState<string | undefined>(task?.start);
  const [error, setError] = useState('');

  const save = () => {
    if (!title.trim()) return setError('Il faut un titre.');
    const data = {
      title: title.trim(),
      category,
      duration: Math.max(5, duration),
      notes: notes.trim() || undefined,
      date,
      start: date ? start : undefined, // une tâche « en attente » n'a pas d'heure
    };
    if (task) updateTask(task.id, data);
    else addTask(data);
    onClose();
  };

  return (
    <Sheet
      onClose={onClose}
      title={
        <>
          <button onClick={onClose} className="min-h-11 px-1 text-[16px] text-muted">
            Annuler
          </button>
          <span className="text-[16px] font-semibold">{task ? 'Tâche' : 'Nouvelle tâche'}</span>
          <button onClick={save} className="min-h-11 px-1 text-[16px] font-semibold text-[#a78bfa]">
            OK
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <input
          className={`${field} text-[18px] font-semibold`}
          placeholder="Titre de la tâche"
          value={title}
          autoFocus={!task}
          onChange={(e) => setTitle(e.target.value)}
        />

        <section>
          <div className="label mb-2">Type</div>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Chip key={c.id} on={category === c.id} color={c.color} onClick={() => setCategory(c.id)}>
                {c.label}
              </Chip>
            ))}
          </div>
        </section>

        <section>
          <div className="label mb-2">Durée</div>
          <div className="flex flex-wrap gap-2">
            {DURATIONS.map((d) => (
              <Chip key={d} on={duration === d} onClick={() => setDuration(d)}>
                {fmtDuration(d)}
              </Chip>
            ))}
            <input
              type="number"
              inputMode="numeric"
              min={5}
              step={5}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 0)}
              className="min-h-11 w-20 rounded-2xl bg-surface-2 px-3 text-center tabular-nums outline-none"
              aria-label="Durée en minutes"
            />
          </div>
        </section>

        <section>
          <div className="label mb-2">Jour</div>
          <div className="flex flex-wrap gap-2">
            <Chip on={date === today} onClick={() => setDate(today)}>Aujourd’hui</Chip>
            <Chip on={date === tomorrow} onClick={() => setDate(tomorrow)}>Demain</Chip>
            <Chip on={!date} onClick={() => setDate(undefined)}>En attente</Chip>
            <input
              type="date"
              value={date ?? ''}
              onChange={(e) => setDate(e.target.value || undefined)}
              className="min-h-11 rounded-2xl bg-surface-2 px-3 outline-none"
              aria-label="Autre date"
            />
          </div>
        </section>

        {date && (
          <section>
            <div className="label mb-2">Heure</div>
            <div className="flex flex-wrap items-center gap-2">
              <Chip on={!start} onClick={() => setStart(undefined)}>Sans heure</Chip>
              <input
                type="time"
                step={900}
                value={start ?? ''}
                onChange={(e) => setStart(e.target.value || undefined)}
                className="min-h-11 rounded-2xl bg-surface-2 px-3 text-[16px] outline-none"
                aria-label="Heure de début"
              />
            </div>
            <p className="mt-2 text-[13px] text-muted">Astuce : tu peux aussi glisser la tâche sur la timeline avec la poignée ⠿.</p>
          </section>
        )}

        <textarea
          className={`${field} min-h-24`}
          placeholder="Notes, détails…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {error && <p className="text-[14px] text-[#ff6961]">{error}</p>}

        <Btn tone="primary" className="min-h-14 w-full text-[17px]" onClick={save}>
          Enregistrer
        </Btn>
        {task && (
          <div className="grid grid-cols-2 gap-3">
            <Btn
              className="min-h-12"
              onClick={() => {
                toggleTask(task.id);
                onClose();
              }}
            >
              {task.done ? 'Pas faite' : 'Faite ✓'}
            </Btn>
            <Btn
              tone="danger"
              className="min-h-12"
              onClick={() => {
                deleteTask(task.id);
                onClose();
              }}
            >
              Supprimer
            </Btn>
          </div>
        )}
      </div>
    </Sheet>
  );
}
