import { useState } from 'react';
import type { Exercise, SportProgram } from '../types';
import { useStore } from '../lib/store';
import { Btn, Sheet } from './Sheet';

const input = 'min-h-11 rounded-xl bg-bg px-3 text-[16px] outline-none placeholder:text-muted';
const newId = () => `x${Math.random().toString(36).slice(2, 8)}`;

/**
 * Modifier le programme d'un type de séance (A, B…).
 * S'applique à toutes les séances de ce type. Les jours restent ceux de planning.json.
 */
export function ProgramEditor({ programId, onClose }: { programId: string; onClose: () => void }) {
  const { base, programOverrides, setProgram } = useStore();
  const original = base.sportPrograms?.[programId];
  const current = programOverrides[programId] ?? original;
  const [p, setP] = useState<SportProgram>(() => ({
    title: current?.title ?? `Séance ${programId}`,
    start: current?.start ?? '19:00',
    duration: current?.duration ?? 20,
    notes: current?.notes ?? '',
    // Chaque exercice reçoit un id stable (les cases cochées y sont attachées).
    exercises: (current?.exercises ?? []).map((x) => ({ ...x, id: x.id ?? newId() })),
  }));

  const setEx = (i: number, patch: Partial<Exercise>) =>
    setP((q) => ({ ...q, exercises: q.exercises.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const moveEx = (i: number, dir: -1 | 1) =>
    setP((q) => {
      const ex = [...q.exercises];
      const j = i + dir;
      if (j < 0 || j >= ex.length) return q;
      [ex[i], ex[j]] = [ex[j], ex[i]];
      return { ...q, exercises: ex };
    });

  const save = () => {
    setProgram(programId, {
      ...p,
      title: p.title.trim() || `Séance ${programId}`,
      notes: p.notes?.trim() || undefined,
      exercises: p.exercises.filter((x) => x.name.trim()).map((x) => ({ ...x, name: x.name.trim() })),
    });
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
          <span className="text-[16px] font-semibold">Programme {programId}</span>
          <button onClick={save} className="min-h-11 px-1 text-[16px] font-semibold text-[#a78bfa]">
            OK
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <input
          className={`${input} w-full bg-surface-2 text-[18px] font-semibold`}
          value={p.title}
          onChange={(e) => setP({ ...p, title: e.target.value })}
          placeholder="Nom de la séance"
        />
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Heure</span>
            <input
              type="time"
              className={`${input} mt-1 w-full bg-surface-2`}
              value={p.start}
              onChange={(e) => setP({ ...p, start: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="label">Durée (min)</span>
            <input
              type="number"
              inputMode="numeric"
              min={5}
              className={`${input} mt-1 w-full bg-surface-2 tabular-nums`}
              value={p.duration}
              onChange={(e) => setP({ ...p, duration: Math.max(5, Number(e.target.value) || 0) })}
            />
          </label>
        </div>
        <textarea
          className={`${input} min-h-20 w-full bg-surface-2 py-3`}
          value={p.notes}
          onChange={(e) => setP({ ...p, notes: e.target.value })}
          placeholder="Notes (repos entre les blocs, consignes…)"
        />

        <div className="label">Exercices · {p.exercises.length}</div>
        {p.exercises.map((x, i) => (
          <div key={x.id} className="card space-y-2 p-3">
            <div className="flex items-center gap-2">
              <input
                className={`${input} min-w-0 flex-1 font-semibold`}
                value={x.name}
                placeholder="Nom de l'exercice"
                onChange={(e) => setEx(i, { name: e.target.value })}
              />
              <button onClick={() => moveEx(i, -1)} className="grid h-11 w-10 place-items-center rounded-xl bg-bg text-muted" aria-label="Monter">
                ↑
              </button>
              <button onClick={() => moveEx(i, 1)} className="grid h-11 w-10 place-items-center rounded-xl bg-bg text-muted" aria-label="Descendre">
                ↓
              </button>
            </div>
            <div className="grid grid-cols-[1fr_1.3fr_1.3fr] gap-2">
              <label className="min-w-0">
                <span className="label text-[10px]">Séries</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  className={`${input} mt-0.5 w-full min-w-0 tabular-nums`}
                  value={x.sets}
                  onChange={(e) => setEx(i, { sets: Math.max(1, Number(e.target.value) || 1) })}
                />
              </label>
              <label className="min-w-0">
                <span className="label text-[10px]">Reps</span>
                <input className={`${input} mt-0.5 w-full min-w-0`} value={x.reps} placeholder="8-12" onChange={(e) => setEx(i, { reps: e.target.value })} />
              </label>
              <label className="min-w-0">
                <span className="label text-[10px]">Repos</span>
                <input className={`${input} mt-0.5 w-full min-w-0`} value={x.rest ?? ''} placeholder="1 min" onChange={(e) => setEx(i, { rest: e.target.value || undefined })} />
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                className={`${input} min-w-0 flex-1 text-[14px]`}
                value={x.note ?? ''}
                placeholder="Note (supersérie…)"
                onChange={(e) => setEx(i, { note: e.target.value || undefined })}
              />
              <button
                onClick={() => setP((q) => ({ ...q, exercises: q.exercises.filter((_, j) => j !== i) }))}
                className="min-h-11 rounded-xl px-3 text-[14px] font-semibold text-[#ff6961]"
              >
                Supprimer
              </button>
            </div>
          </div>
        ))}
        <Btn
          className="min-h-12 w-full"
          onClick={() => setP((q) => ({ ...q, exercises: [...q.exercises, { id: newId(), name: '', sets: 3, reps: '10' }] }))}
        >
          + Ajouter un exercice
        </Btn>
        <Btn tone="primary" className="min-h-14 w-full text-[17px]" onClick={save}>
          Enregistrer le programme
        </Btn>
        {programOverrides[programId] && original && (
          <button
            onClick={() => {
              setProgram(programId, undefined);
              onClose();
            }}
            className="min-h-11 w-full text-[14px] text-muted"
          >
            Revenir au programme d’origine
          </button>
        )}
      </div>
    </Sheet>
  );
}
