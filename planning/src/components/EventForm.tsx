import { useState } from 'react';
import type { CategoryId, PlanEvent } from '../types';
import { dayKey } from '../lib/dates';
import { useStore } from '../lib/store';
import { alpha } from '../lib/useCategories';
import { Btn, Sheet } from './Sheet';

const field = 'w-full rounded-xl bg-surface-2 px-3.5 py-3 text-[16px] outline-none placeholder:text-muted disabled:opacity-50';

export function EventForm({ original, day, onClose }: { original?: PlanEvent; day: Date; onClose: () => void }) {
  const categories = useStore((s) => s.base.categories).filter((c) => c.id !== 'trajet');
  const saveEvent = useStore((s) => s.saveEvent);
  const locked = original?.source === 'ical';

  const [title, setTitle] = useState(original?.title ?? '');
  const [date, setDate] = useState(original?.start.slice(0, 10) ?? dayKey(day));
  const [start, setStart] = useState(original?.start.slice(11, 16) ?? '18:00');
  const [end, setEnd] = useState(original?.end.slice(11, 16) ?? '19:00');
  const [category, setCategory] = useState<CategoryId>(original?.category ?? 'perso');
  const [location, setLocation] = useState(original?.location ?? '');
  const [details, setDetails] = useState(original?.details ?? '');
  const [subtasksText, setSubtasksText] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    if (!title.trim()) return setError('Il faut un titre.');
    if (end <= start) return setError('La fin doit être après le début.');
    const extra = subtasksText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((label, i) => ({ id: `n${Date.now()}${i}`, label, done: false }));
    saveEvent(
      {
        id: original?.id ?? '',
        title: title.trim(),
        start: `${date}T${start}`,
        end: `${date}T${end}`,
        category,
        location: location.trim() || undefined,
        details: details.trim() || undefined,
        subtasks: [...(original?.subtasks ?? []), ...extra],
        exercises: original?.exercises,
        why: original?.why,
      },
      original,
    );
    onClose();
  };

  return (
    <Sheet
      onClose={onClose}
      title={
        <>
          <button onClick={onClose} className="text-[16px] text-muted">
            Annuler
          </button>
          <span className="text-[16px] font-semibold">{original ? 'Modifier' : 'Nouvel événement'}</span>
          <button onClick={submit} className="text-[16px] font-semibold text-[#a78bfa]">
            OK
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {locked && (
          <p className="rounded-xl bg-surface-2/60 p-3 text-[13px] text-muted">
            Cours importé de la fac : seuls les détails et sous-tâches sont modifiables (le reste est écrasé à chaque
            rafraîchissement).
          </p>
        )}
        <input className={field} placeholder="Titre" value={title} onChange={(e) => setTitle(e.target.value)} disabled={locked} />
        <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-2">
          <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} disabled={locked} />
          <input type="time" className={field} value={start} onChange={(e) => setStart(e.target.value)} disabled={locked} />
          <input type="time" className={field} value={end} onChange={(e) => setEnd(e.target.value)} disabled={locked} />
        </div>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c.id}
              disabled={locked}
              onClick={() => setCategory(c.id)}
              className="rounded-full px-3.5 py-2 text-[14px] font-semibold transition disabled:opacity-50"
              style={{
                background: category === c.id ? c.color : alpha(c.color, 0.15),
                color: category === c.id ? '#000' : c.color,
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
        <input className={field} placeholder="Lieu" value={location} onChange={(e) => setLocation(e.target.value)} disabled={locked} />
        <textarea className={`${field} min-h-24`} placeholder="Détails" value={details} onChange={(e) => setDetails(e.target.value)} />
        <textarea
          className={`${field} min-h-20`}
          placeholder={'Sous-tâches à ajouter (une par ligne)'}
          value={subtasksText}
          onChange={(e) => setSubtasksText(e.target.value)}
        />
        {error && <p className="text-[14px] text-[#ff6961]">{error}</p>}
        <Btn tone="primary" className="w-full" onClick={submit}>
          Enregistrer
        </Btn>
      </div>
    </Sheet>
  );
}
