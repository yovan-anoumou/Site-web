import { useState } from 'react';
import type { PlanEvent } from '../types';
import { durationMin, fmt, hm, parse } from '../lib/dates';
import { useStore } from '../lib/store';
import { alpha, useCategories } from '../lib/useCategories';
import { Btn, Sheet } from './Sheet';

const SOURCE_LABEL: Record<string, string> = {
  ical: 'Emploi du temps de la fac',
  google: 'Google Agenda · modifiable seulement dans Google',
  recurring: 'Séance récurrente',
  base: 'planning.json',
  local: 'Ajouté dans l’app',
  auto: 'Trajet calculé automatiquement',
};

export function EventSheet({
  e,
  onClose,
  onEdit,
  onEditProgram,
}: {
  e: PlanEvent;
  onClose: () => void;
  onEdit: () => void;
  onEditProgram?: (programId: string) => void;
}) {
  const cats = useCategories();
  const cat = cats[e.category];
  const color = cat?.color ?? '#8e8e93';
  const { toggleSubtask, addSubtask, removeSubtask, deleteEvent, toggleExercise } = useStore();
  const [draft, setDraft] = useState('');
  const subs = e.subtasks ?? [];
  const dur = durationMin(e.start, e.end);

  return (
    <Sheet onClose={onClose}>
      <div className="flex items-center gap-2">
        <span className="rounded-full px-2.5 py-1 text-[12px] font-semibold" style={{ background: alpha(color, 0.2), color }}>
          {cat?.label ?? e.category}
        </span>
        <span className="text-[12px] text-muted">{SOURCE_LABEL[e.source ?? 'local']}</span>
      </div>
      <h2 className="mt-3 text-[24px] font-bold leading-tight tracking-tight">{e.title}</h2>
      <div className="mt-1.5 text-[15px] text-white/75 first-letter:uppercase">
        {fmt(parse(e.start), 'EEEE d MMMM')}
        {e.allDay ? (
          <span className="text-muted"> · journée entière</span>
        ) : (
          <>
            {' '}· <span className="tabular-nums">{hm(e.start)} – {hm(e.end)}</span>
            <span className="text-muted"> ({dur >= 60 ? `${Math.floor(dur / 60)} h${dur % 60 ? String(dur % 60).padStart(2, '0') : ''}` : `${dur} min`})</span>
          </>
        )}
      </div>
      {e.location && <div className="mt-1 text-[15px] text-white/75">📍 {e.location}</div>}

      {e.why && (
        <div className="mt-4 rounded-2xl p-4" style={{ background: alpha(color, 0.12) }}>
          <div className="text-[12px] font-semibold uppercase tracking-wide" style={{ color }}>
            Pourquoi ce repas maintenant
          </div>
          <p className="mt-1 text-[15px] leading-snug text-white/90">{e.why}</p>
        </div>
      )}

      {e.details && <p className="mt-4 whitespace-pre-line text-[15px] leading-snug text-white/80">{e.details}</p>}

      {e.exercises && e.exercises.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="label">
              Exercices
              {e.programId && ` · ${(e.exercisesDone ?? []).filter((id) => e.exercises!.some((x, i) => (x.id ?? String(i)) === id)).length}/${e.exercises.length}`}
            </h3>
            {e.programId && onEditProgram && (
              <button onClick={() => onEditProgram(e.programId!)} className="min-h-10 px-1 text-[15px] font-medium text-[#a78bfa]">
                Modifier le programme
              </button>
            )}
          </div>
          <div className="divide-y divide-line overflow-hidden rounded-2xl bg-surface-2/60">
            {e.exercises.map((x, i) => {
              const exId = x.id ?? String(i);
              const checked = !!e.programId && !!e.exercisesDone?.includes(exId);
              // Pour une séance, toute la ligne est un gros bouton à cocher.
              const Row = e.programId ? 'button' : 'div';
              return (
                <Row
                  key={exId}
                  onClick={e.programId ? () => toggleExercise(e.id, exId) : undefined}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
                  aria-pressed={e.programId ? checked : undefined}
                >
                  {e.programId && (
                    <span
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-[14px] font-bold text-black"
                      style={{ borderColor: color, background: checked ? color : 'transparent' }}
                    >
                      {checked ? '✓' : ''}
                    </span>
                  )}
                  <div className={`min-w-0 flex-1 ${checked ? 'opacity-50' : ''}`}>
                    <div className={`text-[15px] font-medium ${checked ? 'line-through' : ''}`}>{x.name}</div>
                    {(x.rest || x.note) && (
                      <div className="text-[12px] text-muted">
                        {x.rest && `Repos ${x.rest}`}
                        {x.rest && x.note && ' · '}
                        {x.note}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="text-[17px] font-semibold" style={{ color }}>
                      {x.sets}
                    </span>
                    <span className="text-muted"> × </span>
                    <span className="text-[15px]">{x.reps}</span>
                  </div>
                </Row>
              );
            })}
          </div>
        </div>
      )}

      {e.source !== 'auto' && e.source !== 'google' && !e.programId && (
        <div className="mt-5">
          <h3 className="label mb-2">
            Sous-tâches {subs.length > 0 && `· ${subs.filter((t) => t.done).length}/${subs.length}`}
          </h3>
          <div className="overflow-hidden rounded-2xl bg-surface-2/60">
            {subs.map((t) => (
              <div key={t.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
                <button
                  onClick={() => toggleSubtask(e, t.id)}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition"
                  style={{ borderColor: color, background: t.done ? color : 'transparent' }}
                  aria-label={t.done ? 'Décocher' : 'Cocher'}
                >
                  {t.done && <span className="text-[13px] font-bold text-black">✓</span>}
                </button>
                <span className={`flex-1 text-[15px] ${t.done ? 'text-muted line-through' : ''}`}>{t.label}</span>
                <button onClick={() => removeSubtask(e, t.id)} className="px-1 text-[18px] text-muted" aria-label="Supprimer">
                  ×
                </button>
              </div>
            ))}
            <form
              className="flex items-center gap-3 px-4 py-2.5"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (draft.trim()) addSubtask(e, draft.trim());
                setDraft('');
              }}
            >
              <span className="grid h-6 w-6 shrink-0 place-items-center text-[20px] text-muted">+</span>
              <input
                value={draft}
                onChange={(ev) => setDraft(ev.target.value)}
                placeholder="Ajouter une sous-tâche"
                className="flex-1 bg-transparent py-1 outline-none placeholder:text-muted"
              />
            </form>
          </div>
        </div>
      )}

      {e.source !== 'google' && (
      <div className="mt-6 grid grid-cols-2 gap-3">
        {e.source !== 'auto' && !e.programId ? <Btn onClick={onEdit}>Modifier</Btn> : <span />}
        <Btn
          tone="danger"
          onClick={() => {
            deleteEvent(e);
            onClose();
          }}
        >
          {e.source === 'local' ? 'Supprimer' : e.programId ? 'Pas de séance ce jour' : 'Masquer'}
        </Btn>
      </div>
      )}
    </Sheet>
  );
}
