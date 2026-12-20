import { addDays, startOfWeek } from 'date-fns';
import { useState } from 'react';
import type { PlanEvent, Task } from '../types';
import { dayKey, fmt, hm } from '../lib/dates';
import { useStore } from '../lib/store';
import { alpha, useCategories } from '../lib/useCategories';
import { Btn, Sheet } from './Sheet';
import { fmtDuration } from './TaskSheet';

/** Tâches « en attente » : sans date, ou datées d'un jour passé et pas faites. */
export function pendingTasks(tasks: Task[], today: string) {
  return tasks.filter((t) => !t.done && (!t.date || t.date < today));
}

/** Nombre de tâches cochées depuis lundi. */
export function doneThisWeek(tasks: Task[]) {
  const monday = startOfWeek(new Date(), { weekStartsOn: 1 }).toISOString();
  return tasks.filter((t) => t.done && t.doneAt && t.doneAt >= monday).length;
}

function Check({ on, color }: { on: boolean; color: string }) {
  return (
    <span
      className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-[14px] font-bold text-black"
      style={{ borderColor: color, background: on ? color : 'transparent' }}
    >
      {on ? '✓' : ''}
    </span>
  );
}

/**
 * RITUEL DU MATIN : agenda du jour + tâches en attente.
 * On coche celles qu'on fait aujourd'hui, avec une heure facultative.
 */
export function MorningRitual({ events, onClose }: { events: PlanEvent[]; onClose: () => void }) {
  const cats = useCategories();
  const { tasks, placeTask, setRitual } = useStore();
  const today = dayKey(new Date());
  const pending = pendingTasks(tasks, today);
  const todayTasks = tasks.filter((t) => t.date === today && !t.done);
  // Choix en cours : id -> heure ("" = sans heure)
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const agenda = events.filter((e) => e.source !== 'task' && !e.allDay);
  const allDay = events.filter((e) => e.allDay);

  const finish = () => {
    for (const [id, start] of Object.entries(chosen)) placeTask(id, today, start || undefined);
    setRitual('morning', today);
    onClose();
  };

  return (
    <Sheet onClose={finish} title={<span className="text-[22px] font-bold">☀️ Bonjour</span>}>
      <p className="-mt-1 text-[15px] text-muted first-letter:uppercase">{fmt(new Date(), 'EEEE d MMMM')}</p>

      <div className="label mb-2 mt-5">Agenda du jour</div>
      <div className="card divide-y divide-line">
        {allDay.map((e) => (
          <div key={e.id} className="flex items-center gap-3 px-4 py-3 text-[15px]">
            <span className="label w-12 shrink-0 text-[10px]">Journée</span>
            <span className="truncate">{e.title}</span>
          </div>
        ))}
        {agenda.length === 0 && allDay.length === 0 && <p className="px-4 py-3 text-[15px] text-muted">Rien à l’agenda aujourd’hui.</p>}
        {agenda.map((e) => (
          <div key={e.id} className="flex items-center gap-3 px-4 py-3">
            <span className="w-12 shrink-0 text-[14px] font-semibold tabular-nums">{hm(e.start)}</span>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: cats[e.category]?.color }} />
            <span className="truncate text-[15px]">{e.title}</span>
          </div>
        ))}
      </div>

      {todayTasks.length > 0 && (
        <p className="mt-4 text-[14px] text-muted">Déjà prévu aujourd’hui : {todayTasks.map((t) => t.title).join(', ')}.</p>
      )}

      <div className="label mb-2 mt-5">Tâches en attente · {pending.length}</div>
      {pending.length === 0 && <p className="text-[15px] text-muted">Aucune tâche en attente. 👌</p>}
      <div className="space-y-2">
        {pending.map((t) => {
          const color = cats[t.category]?.color ?? '#8e8e93';
          const on = t.id in chosen;
          return (
            <div key={t.id} className="card p-1" style={{ boxShadow: on ? `inset 0 0 0 1.5px ${alpha(color, 0.7)}` : undefined }}>
              <button
                onClick={() =>
                  setChosen((c) => {
                    const n = { ...c };
                    if (on) delete n[t.id];
                    else n[t.id] = '';
                    return n;
                  })
                }
                className="flex min-h-14 w-full items-center gap-3 px-3 text-left"
              >
                <Check on={on} color={color} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{t.title}</span>
                  <span className="text-[12px] text-muted">
                    {fmtDuration(t.duration)}
                    {t.date ? ` · prévue le ${fmt(new Date(t.date + 'T12:00'), 'd MMM')}` : ''}
                  </span>
                </span>
              </button>
              {on && (
                <div className="flex items-center gap-2 px-3 pb-3 pl-[52px]">
                  <span className="text-[14px] text-muted">Heure :</span>
                  <input
                    type="time"
                    step={900}
                    value={chosen[t.id]}
                    onChange={(e) => setChosen((c) => ({ ...c, [t.id]: e.target.value }))}
                    className="min-h-11 rounded-xl bg-surface-2 px-3 outline-none"
                    aria-label={`Heure pour ${t.title}`}
                  />
                  <span className="text-[13px] text-muted">{chosen[t.id] ? '' : 'sans heure'}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Btn tone="primary" className="mt-6 min-h-14 w-full text-[17px]" onClick={finish}>
        {Object.keys(chosen).length ? `C’est parti (${Object.keys(chosen).length})` : 'C’est parti'}
      </Btn>
    </Sheet>
  );
}

/**
 * RITUEL DU SOIR (« Clôturer la journée ») : fait / pas fait.
 * Les tâches non faites passent au lendemain (sans heure) ou sont supprimées.
 */
export function EveningRitual({ onClose }: { onClose: () => void }) {
  const cats = useCategories();
  const { tasks, placeTask, deleteTask, setRitual } = useStore();
  const today = dayKey(new Date());
  const tomorrow = dayKey(addDays(new Date(), 1));
  const ofToday = tasks.filter((t) => t.date === today);
  const done = ofToday.filter((t) => t.done);
  const notDone = ofToday.filter((t) => !t.done);

  const close = () => {
    setRitual('evening', today);
    onClose();
  };

  return (
    <Sheet onClose={onClose} title={<span className="text-[22px] font-bold">🌙 Clôturer la journée</span>}>
      <div className="card mt-1 flex items-center justify-between px-4 py-4">
        <span className="text-[15px] text-muted">Tâches faites cette semaine</span>
        <span className="text-[28px] font-bold tabular-nums text-[#a78bfa]">{doneThisWeek(tasks)}</span>
      </div>

      <div className="label mb-2 mt-5">Fait · {done.length}</div>
      {done.length === 0 && <p className="text-[15px] text-muted">Rien de coché aujourd’hui.</p>}
      <div className="space-y-1.5">
        {done.map((t) => (
          <div key={t.id} className="flex items-center gap-3 rounded-2xl bg-surface-2/50 px-4 py-3">
            <Check on color={cats[t.category]?.color ?? '#32d583'} />
            <span className="truncate text-[15px] text-white/70 line-through">{t.title}</span>
          </div>
        ))}
      </div>

      <div className="label mb-2 mt-5">Pas fait · {notDone.length}</div>
      {notDone.length === 0 && <p className="text-[15px] text-muted">Tout est fait. Bravo 🎉</p>}
      <div className="space-y-2">
        {notDone.map((t) => (
          <div key={t.id} className="card px-4 py-3">
            <div className="truncate text-[16px] font-semibold">{t.title}</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Btn className="min-h-11" onClick={() => placeTask(t.id, tomorrow, undefined)}>
                → Demain
              </Btn>
              <Btn tone="danger" className="min-h-11" onClick={() => deleteTask(t.id)}>
                Supprimer
              </Btn>
            </div>
          </div>
        ))}
      </div>

      {notDone.length > 1 && (
        <Btn className="mt-4 min-h-12 w-full" onClick={() => notDone.forEach((t) => placeTask(t.id, tomorrow, undefined))}>
          Tout reporter à demain ({notDone.length})
        </Btn>
      )}
      <Btn tone="primary" className="mt-3 min-h-14 w-full text-[17px]" onClick={close}>
        Terminer la journée
      </Btn>
    </Sheet>
  );
}
