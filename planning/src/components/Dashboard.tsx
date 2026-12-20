import { isToday } from 'date-fns';
import type { ReactNode } from 'react';
import type { PlanEvent, Task } from '../types';
import { hm, parse } from '../lib/dates';
import { dayProgress, dayStats } from '../lib/stats';
import { IconCheck, IconClock, IconDumbbell, IconPlus, IconTimer, IconTrend } from './Icons';

function Ring({ pct }: { pct: number }) {
  const r = 84;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto grid h-[200px] w-[200px] place-items-center">
      <div className="absolute inset-6 rounded-full bg-accent/10 blur-2xl" />
      <svg viewBox="0 0 200 200" className="absolute inset-0 -rotate-90">
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#6d3cf0" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="100" r={r} stroke="#1d1b29" strokeWidth="12" fill="none" />
        <circle
          cx="100"
          cy="100"
          r={r}
          stroke="url(#ring)"
          strokeWidth="12"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)', filter: 'drop-shadow(0 0 8px #7c5cff80)' }}
        />
      </svg>
      <div className="relative text-center">
        <div className="text-[52px] font-bold leading-none tabular-nums">
          {pct}
          <span className="text-[24px] text-white/50">%</span>
        </div>
        <div className="label mt-2">Progression</div>
      </div>
    </div>
  );
}

function Tile({ icon, color, value, label }: { icon: ReactNode; color: string; value: string; label: string }) {
  return (
    <div className="card flex flex-col items-center px-1 py-4">
      <div className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `${color}1f`, color }}>
        {icon}
      </div>
      <div className="mt-3 text-[19px] font-bold tabular-nums">{value}</div>
      <div className="label mt-1 text-[10px]">{label}</div>
    </div>
  );
}

const fmtDur = (min: number) => (min ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : '0h');

export function Dashboard({
  day,
  events,
  tasks,
  onOpen,
  onAdd,
}: {
  day: Date;
  events: PlanEvent[];
  tasks: Task[];
  onOpen: (e: PlanEvent) => void;
  onAdd: () => void;
}) {
  const now = new Date();
  const today = isToday(day);
  const { pct } = dayProgress(events, tasks, now);
  const st = dayStats(events);
  const sportLabel = st.sport ? st.sport.title.replace(/^Séance\s*/i, '') : 'Repos';

  const real = events.filter((e) => e.category !== 'trajet' && !e.allDay && !e.done);
  const current = today ? real.find((e) => parse(e.start) <= now && parse(e.end) > now) : undefined;
  const next = today ? real.find((e) => parse(e.start) > now) : real[0];
  const focus = current ?? next;
  let focusSub = '';
  if (current) focusSub = `En cours · fin à ${hm(current.end)}`;
  else if (next && today) {
    const m = Math.round((parse(next.start).getTime() - now.getTime()) / 60000);
    focusSub = m < 60 ? `Dans ${m} min` : `À ${hm(next.start)}`;
  } else if (next) focusSub = `Premier rendez-vous à ${hm(next.start)}`;
  if (focus?.location) focusSub += ` · ${focus.location}`;

  return (
    <div className="px-5 pt-2">
      <Ring pct={pct} />

      <div className="mt-6 grid grid-cols-4 gap-2.5">
        <Tile icon={<IconCheck />} color="#32d583" value={`${tasks.filter((t) => t.done).length}/${tasks.length}`} label="Tâches" />
        <Tile icon={<IconClock />} color="#5e9eff" value={fmtDur(st.coursMin)} label="Cours" />
        <Tile icon={<IconDumbbell />} color="#a78bfa" value={sportLabel} label="Sport" />
        <Tile icon={<IconTrend />} color="#ffb040" value={st.depart ? hm(st.depart.start) : '—'} label="Départ" />
      </div>

      <button
        onClick={() => focus && onOpen(focus)}
        className="mt-5 flex w-full items-center gap-4 rounded-[22px] border border-accent/25 bg-gradient-to-r from-[#1a1630] to-[#13121b] p-4 text-left shadow-[0_0_30px_-12px_#7c5cff]"
      >
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-[#a78bfa]">
          <IconTimer size={22} />
        </div>
        <div className="min-w-0">
          <div className="truncate text-[17px] font-semibold">
            {focus ? `${current ? '' : today ? 'Prochain : ' : ''}${focus.title}` : 'Rien de prévu'}
          </div>
          <div className="truncate text-[14px] text-muted">{focus ? focusSub : 'Journée libre'}</div>
        </div>
      </button>

      <div className="mb-1 mt-8 flex items-center justify-between">
        <span className="label text-[13px]">Planning du jour</span>
        <button onClick={onAdd} className="flex items-center gap-1.5 text-[16px] font-medium text-[#a78bfa]">
          <IconPlus size={18} /> Ajouter
        </button>
      </div>
    </div>
  );
}
