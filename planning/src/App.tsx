import { addDays, addWeeks, isSameDay, isToday, startOfWeek } from 'date-fns';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dashboard } from './components/Dashboard';
import { EventForm } from './components/EventForm';
import { IconCheck, IconChevron, IconFlame, IconGear, IconPlus } from './components/Icons';
import { TaskSheet } from './components/TaskSheet';
import { ProgramEditor } from './components/ProgramEditor';
import { doneThisWeek, EveningRitual, MorningRitual } from './components/Rituals';
import { UnscheduledList } from './components/UnscheduledList';
import { DragGhost, useTaskDrag } from './lib/useTaskDrag';
import { EventSheet } from './components/EventSheet';
import { Settings } from './components/Settings';
import { Timeline } from './components/Timeline';
import { dayKey, fmt, minutesOfDay } from './lib/dates';
import { eventsForDay } from './lib/expand';
import { checkReminders } from './lib/notify';
import { sportStreak } from './lib/stats';
import { googleToPlanEvents, toPlanEvents, useStore } from './lib/store';
import { useCategories } from './lib/useCategories';
import type { PlanEvent, Task } from './types';

type View = 'day' | 'week';
const REFRESH_MS = 5 * 60 * 1000;

export default function App() {
  const s = useStore();
  const cats = useCategories();
  const [view, setView] = useState<View>('day');
  const [selected, setSelected] = useState(() => new Date());
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<PlanEvent | 'new' | null>(null);
  const [settings, setSettings] = useState(false);
  const [taskEditing, setTaskEditing] = useState<Task | 'new' | null>(null);
  const [programEditing, setProgramEditing] = useState<string | null>(null);
  // Rituel du matin : ouvert automatiquement au premier lancement de la journée.
  const [ritual, setRitual] = useState<'morning' | 'evening' | null>(() =>
    useStore.getState().lastMorning !== dayKey(new Date()) ? 'morning' : null,
  );
  const columnRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // Rafraîchissement fac + Google : à l'ouverture, au retour sur l'app (au plus 1 fois / 30 s)
  // et toutes les 5 minutes tant que l'app est affichée.
  useEffect(() => {
    let last = 0;
    const refresh = () => {
      const st = useStore.getState();
      if (st.ical.loading || st.google.loading || Date.now() - last < 30_000) return;
      last = Date.now();
      st.refreshIcal();
    };
    refresh();
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      refresh();
      // Nouveau jour depuis la dernière ouverture : on repropose le rituel du matin.
      if (useStore.getState().lastMorning !== dayKey(new Date())) setRitual('morning');
    };
    const timer = setInterval(() => document.visibilityState === 'visible' && refresh(), REFRESH_MS);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const icalEvents = useMemo(() => toPlanEvents(s.ical.raw, s.base), [s.ical.raw, s.base]);
  const googleEvents = useMemo(() => googleToPlanEvents(s.google.raw), [s.google.raw]);
  const input = {
    base: s.base,
    localEvents: s.localEvents,
    icalEvents,
    googleEvents,
    tasks: s.tasks,
    programOverrides: s.programOverrides,
    exerciseChecks: s.exerciseChecks,
    overrides: s.overrides,
    travelOverrides: s.travelOverrides,
  };
  const weekStart = startOfWeek(selected, { weekStartsOn: 1 });
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart.getTime()]);
  const weekEvents = useMemo(
    () => weekDays.map((d) => eventsForDay(d, input)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weekDays, s.base, s.localEvents, icalEvents, googleEvents, s.tasks, s.programOverrides, s.exerciseChecks, s.overrides, s.travelOverrides],
  );
  const dayIndex = weekDays.findIndex((d) => isSameDay(d, selected));
  const dayEvents = weekEvents[dayIndex] ?? [];

  // Rappels locaux (app ouverte).
  useEffect(() => {
    if (!s.notificationsOn) return;
    const run = () => {
      const st = useStore.getState();
      checkReminders(eventsForDay(new Date(), input), st.base.settings.reminderMinutes, st.notified, st.markNotified);
    };
    run();
    const t = setInterval(run, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.notificationsOn, weekEvents]);

  // En vue semaine, les repas sont masqués : ils écrasent les colonnes des cours sur 7 jours étroits.
  const shown = useMemo(
    () => (view === 'day' ? [dayEvents] : weekEvents.map((l) => l.filter((e) => e.category !== 'repas'))),
    [view, dayEvents, weekEvents],
  );
  const { startHour, endHour } = useMemo(() => {
    let a = s.base.settings.dayStartHour;
    let b = s.base.settings.dayEndHour;
    for (const evs of shown)
      for (const e of evs) {
        a = Math.min(a, Math.floor(minutesOfDay(e.start) / 60));
        b = Math.max(b, Math.ceil(minutesOfDay(e.end) / 60));
      }
    return { startHour: a, endHour: Math.min(24, b) };
  }, [shown, s.base.settings]);
  const hourHeight = view === 'day' ? 68 : 46;

  // Défile jusqu'à l'heure actuelle (aujourd'hui) ou au premier événement.
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    if (view === 'day') {
      el.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const first = shown.flat().reduce<number | null>((m, e) => {
      const v = minutesOfDay(e.start);
      return m === null || v < m ? v : m;
    }, null);
    const target = (first ?? 8 * 60) - 30;
    el.scrollTo({
      top: (headerRef.current?.offsetHeight ?? 0) + Math.max(0, ((target - startHour * 60) / 60) * hourHeight),
      behavior: 'smooth',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selected.toDateString(), startHour]);

  // Glisser-déposer des tâches sur la timeline du jour affiché.
  const drag = useTaskDrag({
    column: () => columnRef.current,
    scroller: () => mainRef.current,
    startHour,
    endHour,
    hourHeight,
    onDrop: (taskId, m) =>
      s.placeTask(taskId, dayKey(selected), `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`),
  });
  const dayKeySel = dayKey(selected);
  const dayTasks = s.tasks.filter((t) => t.date === dayKeySel);
  const unscheduled = dayTasks.filter((t) => !t.start);
  const openItem = (e: PlanEvent) => {
    const t = e.taskId ? s.tasks.find((x) => x.id === e.taskId) : undefined;
    if (t) setTaskEditing(t);
    else setOpenId(e.id);
  };

  const move = (dir: 1 | -1) => setSelected((d) => (view === 'day' ? addDays(d, dir) : addWeeks(d, dir)));

  const openEvent = openId ? shown.flat().find((e) => e.id === openId) : undefined;
  const ical = s.ical;

  const greeting = (() => {
    const h = new Date().getHours();
    return h < 5 ? 'Bonne nuit,' : h < 12 ? 'Bonjour,' : h < 18 ? 'Bon après-midi,' : 'Bonsoir,';
  })();
  const streak = useMemo(
    () => sportStreak(input),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.base, s.overrides, s.localEvents, s.programOverrides, s.exerciseChecks],
  );
  // Compteur : tâches cochées depuis lundi (semaine en cours).
  const weekDone = doneThisWeek(s.tasks);
  const todayEvents = useMemo(
    () => eventsForDay(new Date(), input),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weekEvents],
  );

  return (
    <div className="flex h-dvh flex-col">

      <main
        ref={mainRef}
        className="no-scrollbar flex-1 overflow-y-auto pb-28"
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          const t = touch.current;
          if (!t) return;
          const dx = e.changedTouches[0].clientX - t.x;
          const dy = e.changedTouches[0].clientY - t.y;
          if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) move(dx < 0 ? 1 : -1);
          touch.current = null;
        }}
      >
      <header ref={headerRef} className="pt-safe">
        <div className="px-5 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[16px] text-muted">{isToday(selected) ? greeting : fmt(selected, 'EEEE').replace(/^./, (c) => c.toUpperCase())}</div>
            <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl bg-accent px-2.5 py-1.5 text-[14px] font-bold shadow-[0_6px_24px_-6px_#7c5cff]" title="Tâches faites cette semaine" aria-label={`${weekDone} tâches faites cette semaine`}>
              <IconCheck size={17} />
              {weekDone}
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-[#ffb040]/20 bg-[#ffb040]/[.06] px-2.5 py-1.5" title="Séances de sport d’affilée">
              <IconFlame size={17} className="text-[#ff9f2e]" />
              <span className="text-[15px] font-bold text-[#ffb040]">{streak}</span>
              <span className="text-[11px] font-medium uppercase tracking-[.12em] text-[#ffb040]/70">{streak > 1 ? 'séances' : 'séance'}</span>
            </div>
          </div>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <h1 className="whitespace-nowrap text-[32px] font-bold leading-tight tracking-tight">
              {isToday(selected) ? 'Aujourd’hui' : fmt(selected, 'd MMMM')}
            </h1>
            <div className="flex gap-2">
              <button onClick={() => move(-1)} className="grid h-11 w-11 place-items-center rounded-2xl border border-white/5 bg-surface" aria-label={view === 'day' ? 'Jour précédent' : 'Semaine précédente'}>
                <IconChevron dir="left" size={22} />
              </button>
              <button onClick={() => move(1)} className="grid h-11 w-11 place-items-center rounded-2xl border border-white/5 bg-surface" aria-label={view === 'day' ? 'Jour suivant' : 'Semaine suivante'}>
                <IconChevron size={22} />
              </button>
            </div>
          </div>
            <SyncStatus loading={ical.loading} error={ical.error ?? s.google.error} fetchedAt={ical.fetchedAt ?? s.google.fetchedAt} origin={ical.origin} date={selected} />
        </div>

        <div className="mx-5 mt-4 flex items-center gap-2">
          <div className="grid flex-1 grid-cols-2 rounded-2xl border border-white/5 bg-surface p-1">
            {(['day', 'week'] as View[]).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`rounded-xl py-2 text-[14px] font-semibold transition ${
                  view === v ? 'bg-accent/20 text-[#c4b5fd] shadow-[inset_0_0_0_1px_#7c5cff55]' : 'text-muted'
                }`}
              >
                {v === 'day' ? 'Jour' : 'Semaine'}
              </button>
            ))}
          </div>
          {!isToday(selected) && (
            <button
              onClick={() => setSelected(new Date())}
              className="h-11 rounded-2xl border border-white/5 bg-surface px-3.5 text-[14px] font-semibold text-[#a78bfa]"
            >
              Auj.
            </button>
          )}
          <button
            onClick={() => setSettings(true)}
            className="grid h-11 w-11 place-items-center rounded-2xl border border-white/5 bg-surface text-muted"
            aria-label="Réglages"
          >
            <IconGear size={19} />
          </button>
        </div>

        {view === 'day' && (
          <div className="mt-3 flex gap-1 px-3 pb-2">
            {weekDays.map((d, i) => {
              const sel = isSameDay(d, selected);
              const dots = [...new Set(weekEvents[i].filter((e) => e.category !== 'trajet' && e.category !== 'repas').map((e) => e.category))];
              return (
                <button
                  key={d.toISOString()}
                  onClick={() => setSelected(d)}
                  className={`flex flex-1 flex-col items-center rounded-2xl py-2 transition ${
                    sel ? 'border border-accent/30 bg-accent/10' : 'border border-transparent'
                  }`}
                >
                  <span className="text-[10px] font-medium uppercase tracking-[.1em] text-muted">{fmt(d, 'EEEEEE')}</span>
                  <span
                    className={`mt-1 grid h-8 w-8 place-items-center rounded-full text-[16px] font-semibold ${
                      isToday(d) ? 'bg-accent text-white shadow-[0_0_16px_-2px_#7c5cff]' : sel ? 'text-white' : 'text-white/80'
                    }`}
                  >
                    {fmt(d, 'd')}
                  </span>
                  <span className="mt-1.5 flex h-1.5 gap-0.5">
                    {dots.slice(0, 4).map((c) => (
                      <span key={c} className="h-1.5 w-1.5 rounded-full" style={{ background: cats[c]?.color }} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {view === 'week' && (
          <div className="label px-5 pb-1 pt-4">
            Semaine du {fmt(weekDays[0], 'd MMM')} au {fmt(weekDays[6], 'd MMM')}
          </div>
        )}
      </header>
        {view === 'day' && (
          <>
            <Dashboard day={selected} events={dayEvents} tasks={dayTasks} onOpen={openItem} onAdd={() => setTaskEditing('new')} />
            {isToday(selected) && (
              <div className="mx-5 mb-4 grid grid-cols-2 gap-2.5">
                <button onClick={() => setRitual('morning')} className="card min-h-12 text-[15px] font-semibold">
                  ☀️ Rituel du matin
                </button>
                <button
                  onClick={() => setRitual('evening')}
                  className={`min-h-12 rounded-[20px] text-[15px] font-semibold ${
                    s.lastClosed === dayKeySel ? 'card text-muted' : 'bg-accent/20 text-[#c4b5fd] shadow-[inset_0_0_0_1px_#7c5cff55]'
                  }`}
                >
                  🌙 {s.lastClosed === dayKeySel ? 'Journée clôturée' : 'Clôturer la journée'}
                </button>
              </div>
            )}
            <UnscheduledList
              tasks={unscheduled}
              allDay={dayEvents.filter((e) => e.allDay)}
              onToggle={s.toggleTask}
              onOpen={(t) => setTaskEditing(t)}
              onOpenEvent={(e) => setOpenId(e.id)}
              onDragStart={(ev, t) =>
                drag.start(ev, { taskId: t.id, title: t.title, color: cats[t.category]?.color ?? '#7c5cff', duration: t.duration, offsetY: 0 })
              }
            />
          </>
        )}
        <div className={view === 'day' ? 'pr-3' : 'pr-1'}>
          <Timeline
            days={view === 'day' ? [selected] : weekDays}
            eventsByDay={shown}
            startHour={startHour}
            endHour={endHour}
            hourHeight={hourHeight}
            compact={view === 'week'}
            onOpen={openItem}
            columnRef={columnRef}
            onToggleTask={s.toggleTask}
            onDragTask={(ev, e, offsetY) =>
              drag.start(ev, {
                taskId: e.taskId!,
                title: e.title,
                color: cats[e.category]?.color ?? '#7c5cff',
                duration: s.tasks.find((t) => t.id === e.taskId)?.duration ?? 30,
                offsetY,
              })
            }
            onDayClick={(d) => {
              setSelected(d);
              setView('day');
            }}
          />
        </div>
      </main>

      {view === 'week' && (
        <button
          onClick={() => setTaskEditing('new')}
          className="fixed bottom-[max(env(safe-area-inset-bottom),20px)] right-5 z-30 grid h-14 w-14 place-items-center rounded-2xl bg-accent text-white shadow-[0_8px_30px_-4px_#7c5cff] active:scale-95 transition"
          aria-label="Ajouter un événement"
        >
          <IconPlus size={26} />
        </button>
      )}

      {openEvent && !editing && (
        <EventSheet
          e={openEvent}
          onClose={() => setOpenId(null)}
          onEdit={() => setEditing(openEvent)}
          onEditProgram={(id) => {
            setOpenId(null);
            setProgramEditing(id);
          }}
        />
      )}
      {editing && (
        <EventForm
          original={editing === 'new' ? undefined : editing}
          day={selected}
          onClose={() => {
            setEditing(null);
            setOpenId(null);
          }}
        />
      )}
      {settings && (
        <Settings
          onClose={() => setSettings(false)}
          onEditProgram={(id) => {
            setSettings(false);
            setProgramEditing(id);
          }}
        />
      )}
      {programEditing && <ProgramEditor programId={programEditing} onClose={() => setProgramEditing(null)} />}
      {taskEditing && (
        <TaskSheet task={taskEditing === 'new' ? undefined : taskEditing} day={selected} onClose={() => setTaskEditing(null)} />
      )}
      {ritual === 'morning' && <MorningRitual events={todayEvents} onClose={() => setRitual(null)} />}
      {ritual === 'evening' && <EveningRitual onClose={() => setRitual(null)} />}
      <DragGhost drag={drag.drag} target={drag.target} hourHeight={hourHeight} />
    </div>
  );
}

function SyncStatus({
  loading,
  error,
  fetchedAt,
  origin,
  date,
}: {
  date: Date;
  loading?: boolean;
  error?: string;
  fetchedAt?: string;
  origin?: 'url' | 'file';
}) {
  let text = 'EDT jamais synchronisé';
  let color = '#8e8e93';
  if (loading) {
    text = 'Synchronisation de l’EDT…';
  } else if (origin === 'file' && fetchedAt) {
    text = `EDT : fichier du ${new Date(fetchedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' })}`;
    color = '#ff9f0a';
  } else if (error) {
    text = fetchedAt ? 'EDT hors ligne · dernière version gardée' : 'EDT non disponible';
    color = '#ff9f0a';
  } else if (fetchedAt) {
    const min = Math.round((Date.now() - new Date(fetchedAt).getTime()) / 60000);
    text = `EDT à jour ${min < 1 ? 'à l’instant' : `il y a ${min} min`}`;
    color = '#32d583';
  }
  return (
    <div className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
      <span className="first-letter:uppercase">{fmt(date, isToday(date) ? 'EEEE d MMMM' : 'yyyy')}</span>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} title={text} />
    </div>
  );
}
