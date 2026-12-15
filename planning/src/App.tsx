import { addDays, addWeeks, isSameDay, isToday, startOfWeek } from 'date-fns';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EventForm } from './components/EventForm';
import { EventSheet } from './components/EventSheet';
import { Settings } from './components/Settings';
import { Timeline } from './components/Timeline';
import { fmt, minutesOfDay } from './lib/dates';
import { eventsForDay } from './lib/expand';
import { checkReminders } from './lib/notify';
import { toPlanEvents, useStore } from './lib/store';
import { useCategories } from './lib/useCategories';
import type { PlanEvent } from './types';

type View = 'day' | 'week';
const STALE_MS = 5 * 60 * 1000;

export default function App() {
  const s = useStore();
  const cats = useCategories();
  const [view, setView] = useState<View>('day');
  const [selected, setSelected] = useState(() => new Date());
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<PlanEvent | 'new' | null>(null);
  const [settings, setSettings] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // Rafraîchissement de l'emploi du temps : à l'ouverture et au retour sur l'app.
  useEffect(() => {
    s.refreshIcal();
    const onVis = () => {
      const st = useStore.getState();
      const age = st.ical.fetchedAt ? Date.now() - new Date(st.ical.fetchedAt).getTime() : Infinity;
      if (document.visibilityState === 'visible' && age > STALE_MS && !st.ical.loading) st.refreshIcal();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const icalEvents = useMemo(() => toPlanEvents(s.ical.raw, s.base), [s.ical.raw, s.base]);
  const input = { base: s.base, localEvents: s.localEvents, icalEvents, overrides: s.overrides, travelOverrides: s.travelOverrides };
  const weekStart = startOfWeek(selected, { weekStartsOn: 1 });
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart.getTime()]);
  const weekEvents = useMemo(
    () => weekDays.map((d) => eventsForDay(d, input)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weekDays, s.base, s.localEvents, icalEvents, s.overrides, s.travelOverrides],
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
    const first = shown.flat().reduce<number | null>((m, e) => {
      const v = minutesOfDay(e.start);
      return m === null || v < m ? v : m;
    }, null);
    const now = new Date();
    const target = view === 'day' && isToday(selected) ? now.getHours() * 60 + now.getMinutes() - 60 : (first ?? 8 * 60) - 30;
    el.scrollTo({ top: Math.max(0, ((target - startHour * 60) / 60) * hourHeight), behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selected.toDateString(), startHour]);

  const move = (dir: 1 | -1) => setSelected((d) => (view === 'day' ? addDays(d, dir) : addWeeks(d, dir)));

  const openEvent = openId ? shown.flat().find((e) => e.id === openId) : undefined;
  const ical = s.ical;

  return (
    <div className="flex h-dvh flex-col">
      <header className="pt-safe shrink-0 bg-bg">
        <div className="flex items-end justify-between px-5 pt-3">
          <div>
            <h1 className="whitespace-nowrap text-[26px] font-bold leading-none tracking-tight first-letter:uppercase">
              {fmt(selected, 'MMMM')}
              <span className="text-muted"> {fmt(selected, 'yyyy')}</span>
            </h1>
            <SyncStatus loading={ical.loading} error={ical.error} fetchedAt={ical.fetchedAt} origin={ical.origin} />
          </div>
          <div className="flex items-center gap-2">
            {!isToday(selected) && (
              <button
                onClick={() => setSelected(new Date())}
                className="rounded-full bg-surface px-3.5 py-2 text-[14px] font-semibold text-accent"
              >
                Aujourd’hui
              </button>
            )}
            <button
              onClick={() => setSettings(true)}
              className="grid h-9 w-9 place-items-center rounded-full bg-surface text-[17px]"
              aria-label="Réglages"
            >
              ⚙︎
            </button>
          </div>
        </div>

        <div className="mx-5 mt-3 grid grid-cols-2 rounded-xl bg-surface p-1">
          {(['day', 'week'] as View[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`rounded-lg py-1.5 text-[14px] font-semibold transition ${
                view === v ? 'bg-surface-2 text-white shadow' : 'text-muted'
              }`}
            >
              {v === 'day' ? 'Jour' : 'Semaine'}
            </button>
          ))}
        </div>

        {view === 'day' && (
          <>
            <div className="mt-3 flex gap-1 px-3">
              {weekDays.map((d, i) => {
                const sel = isSameDay(d, selected);
                const dots = [...new Set(weekEvents[i].filter((e) => e.category !== 'trajet' && e.category !== 'repas').map((e) => e.category))];
                return (
                  <button
                    key={d.toISOString()}
                    onClick={() => setSelected(d)}
                    className={`flex flex-1 flex-col items-center rounded-2xl py-2 transition ${sel ? 'bg-surface' : ''}`}
                  >
                    <span className="text-[11px] uppercase text-muted">{fmt(d, 'EEEEEE')}</span>
                    <span
                      className={`mt-0.5 grid h-8 w-8 place-items-center rounded-full text-[16px] font-semibold ${
                        isToday(d) ? 'bg-accent text-white' : sel ? 'text-white' : 'text-white/85'
                      }`}
                    >
                      {fmt(d, 'd')}
                    </span>
                    <span className="mt-1 flex h-1.5 gap-0.5">
                      {dots.slice(0, 4).map((c) => (
                        <span key={c} className="h-1.5 w-1.5 rounded-full" style={{ background: cats[c]?.color }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="px-5 pb-2 pt-3 text-[15px] font-semibold text-white/80 first-letter:uppercase">
              {fmt(selected, 'EEEE d MMMM')}
              <span className="font-normal text-muted">
                {' '}
                · {dayEvents.filter((e) => e.category !== 'trajet').length} événement(s)
              </span>
            </div>
          </>
        )}
        {view === 'week' && (
          <div className="px-5 pb-1 pt-3 text-[14px] text-muted">
            Semaine du {fmt(weekDays[0], 'd MMM')} au {fmt(weekDays[6], 'd MMM')} · repas en vue Jour
          </div>
        )}
      </header>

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
        <div className={view === 'day' ? 'pr-3' : 'pr-1'}>
          <Timeline
            days={view === 'day' ? [selected] : weekDays}
            eventsByDay={shown}
            startHour={startHour}
            endHour={endHour}
            hourHeight={hourHeight}
            compact={view === 'week'}
            onOpen={(e) => setOpenId(e.id)}
            onDayClick={(d) => {
              setSelected(d);
              setView('day');
            }}
          />
        </div>
      </main>

      <button
        onClick={() => setEditing('new')}
        className="fixed bottom-[max(env(safe-area-inset-bottom),20px)] right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-white text-[30px] font-light text-black shadow-[0_8px_30px_rgba(0,0,0,.5)] active:scale-95 transition"
        aria-label="Ajouter un événement"
      >
        +
      </button>

      {openEvent && !editing && (
        <EventSheet e={openEvent} onClose={() => setOpenId(null)} onEdit={() => setEditing(openEvent)} />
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
      {settings && <Settings onClose={() => setSettings(false)} />}
    </div>
  );
}

function SyncStatus({
  loading,
  error,
  fetchedAt,
  origin,
}: {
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
    <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {text}
    </div>
  );
}
