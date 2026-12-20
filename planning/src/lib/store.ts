import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import fileData from '../../data/planning.json';
import type { CategoryId, Override, PlanEvent, PlanningData, SportProgram, SubTask, Task } from '../types';
import type { EdtEvent } from '../../api/agenda';

const FILE = fileData as PlanningData;

/** Cache local d'une source de calendrier (affichage hors ligne). */
interface IcalState {
  raw: EdtEvent[];
  fetchedAt?: string;
  origin?: 'url' | 'file';
  error?: string;
  loading?: boolean;
}

export interface ExportFile {
  app: 'planning';
  exportedAt: string;
  base: PlanningData;
  localEvents: PlanEvent[];
  overrides: Record<string, Override>;
  travelOverrides: Record<string, { minutesTo: number; minutesBack: number }>;
  tasks?: Task[];
  programOverrides?: Record<string, SportProgram>;
  exerciseChecks?: Record<string, string[]>;
}

interface State {
  base: PlanningData;
  localEvents: PlanEvent[];
  overrides: Record<string, Override>;
  travelOverrides: Record<string, { minutesTo: number; minutesBack: number }>;
  /** Emploi du temps de la fac (FAC_ICS_URL ou fichier importé). */
  ical: IcalState;
  /** Google Agenda (GOOGLE_ICS_URL), lecture seule. */
  google: IcalState & { configured?: boolean };
  tasks: Task[];
  /** Programmes de sport modifiés dans l'app (remplacent ceux de planning.json). */
  programOverrides: Record<string, SportProgram>;
  /** Exercices cochés : id de la séance du jour ("seance-a@2026-12-14") → ids d'exercices. */
  exerciseChecks: Record<string, string[]>;
  /** Jour ("yyyy-MM-dd") du dernier rituel du matin fait et de la dernière clôture. */
  lastMorning?: string;
  lastClosed?: string;
  /** Clé d'accès à /api/agenda (variable ACCESS_KEY sur Vercel), gardée sur le téléphone. */
  accessKey: string;
  setAccessKey: (k: string) => void;
  notificationsOn: boolean;
  notified: Record<string, number>;

  refreshIcal: () => Promise<void>;
  addTask: (t: Omit<Task, 'id' | 'createdAt' | 'done'>) => string;
  updateTask: (id: string, patch: Partial<Task>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  setRitual: (kind: 'morning' | 'evening', day: string) => void;
  /** Enregistre un programme (undefined = revenir à celui de planning.json). */
  setProgram: (id: string, p: SportProgram | undefined) => void;
  toggleExercise: (sessionId: string, exerciseId: string) => void;
  /** Place une tâche : date (undefined = en attente) et heure (undefined = sans heure). */
  placeTask: (id: string, date: string | undefined, start: string | undefined) => void;
  importIcsFile: (text: string) => Promise<number>;
  toggleSubtask: (e: PlanEvent, subId: string) => void;
  addSubtask: (e: PlanEvent, label: string) => void;
  removeSubtask: (e: PlanEvent, subId: string) => void;
  saveEvent: (e: PlanEvent, original?: PlanEvent) => void;
  deleteEvent: (e: PlanEvent) => void;
  restoreHidden: () => void;
  setTravel: (id: string, minutesTo: number, minutesBack: number) => void;
  setNotifications: (on: boolean) => void;
  markNotified: (id: string) => void;
  exportData: () => ExportFile;
  importData: (json: unknown) => string;
  resetLocal: () => void;
}

const uid = () => Math.random().toString(36).slice(2, 10);

function icalCategory(title: string, base: PlanningData): CategoryId {
  for (const r of base.icalCategoryRules) if (new RegExp(r.pattern, 'i').test(title)) return r.category;
  return 'cours';
}

function cleanTitle(title: string, base: PlanningData): string {
  let t = title;
  for (const p of base.icalTitleCleanup ?? []) t = t.replace(new RegExp(p, 'i'), '');
  return t.trim() || title;
}

/** Événements Google Agenda → blocs de couleur « agenda », non modifiables. */
export function googleToPlanEvents(list: EdtEvent[]): PlanEvent[] {
  return list.map((e) => ({
    id: `google:${e.uid}`,
    title: e.title,
    start: e.start,
    end: e.end,
    location: e.location,
    details: e.details,
    allDay: e.allDay,
    category: 'agenda',
    source: 'google',
  }));
}

export function toPlanEvents(list: EdtEvent[], base: PlanningData): PlanEvent[] {
  return list.map((e) => ({
    allDay: e.allDay,
    id: `ical:${e.uid}`,
    title: cleanTitle(e.title, base),
    start: e.start,
    end: e.end,
    location: e.location,
    details: e.details,
    category: icalCategory(e.title, base),
    source: 'ical',
  }));
}

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const setOverride = (id: string, f: (o: Override) => Override) =>
        set((s) => ({ overrides: { ...s.overrides, [id]: f(s.overrides[id] ?? {}) } }));

      const updateSubtasks = (e: PlanEvent, f: (l: SubTask[]) => SubTask[]) => {
        if (e.source === 'local') {
          set((s) => ({
            localEvents: s.localEvents.map((x) => (x.id === e.id ? { ...x, subtasks: f(x.subtasks ?? []) } : x)),
          }));
        } else {
          setOverride(e.id, (o) => ({ ...o, subtasks: f(e.subtasks ?? []) }));
        }
      };

      return {
        base: FILE,
        localEvents: [],
        overrides: {},
        travelOverrides: {},
        ical: { raw: [] },
        google: { raw: [] },
        tasks: [],
        accessKey: '',
        setAccessKey: (k) => set({ accessKey: k.trim() }),
        programOverrides: {},
        exerciseChecks: {},
        notificationsOn: false,
        notified: {},

        // Rafraîchit la fac et Google Agenda via la fonction serveur /api/agenda.
        refreshIcal: async () => {
          set((s) => ({ ical: { ...s.ical, loading: true }, google: { ...s.google, loading: true } }));
          try {
            // no-store : on ne veut jamais la copie du cache du navigateur (données en retard).
            const r = await fetch('/api/agenda', {
              cache: 'no-store',
              headers: get().accessKey ? { 'x-access-key': get().accessKey } : undefined,
            });
            if (r.status === 404)
              throw new Error('Pas de synchro auto sur cette version (pas de serveur) : importe le fichier .ics.');
            const body = await r.json().catch(() => ({ error: `Réponse invalide (${r.status})` }));
            if (!r.ok || !body.fac) throw new Error(body.error ?? `Erreur ${r.status}`);
            const at = body.fetchedAt as string;
            set((s) => ({
              // Fac : si rien n'est configuré côté serveur, on garde un éventuel fichier importé.
              ical: body.fac.configured
                ? body.fac.error
                  ? { ...s.ical, loading: false, error: body.fac.error }
                  : { raw: body.fac.events, fetchedAt: at, origin: 'url' }
                : { ...s.ical, loading: false, error: s.ical.origin === 'file' ? undefined : 'FAC_ICS_URL non configurée.' },
              google: body.google.configured
                ? body.google.error
                  ? { ...s.google, configured: true, loading: false, error: body.google.error }
                  : { raw: body.google.events, fetchedAt: at, configured: true }
                : { raw: [], configured: false, loading: false },
            }));
          } catch (err) {
            // On garde les dernières données connues (affichage hors ligne).
            const msg = (err as Error).message;
            set((s) => ({
              ical: { ...s.ical, loading: false, error: msg },
              google: { ...s.google, loading: false, error: msg },
            }));
          }
        },

        importIcsFile: async (text) => {
          // Chargé à la demande : ical.js n'alourdit pas le démarrage de l'app.
          const { parseIcs } = await import('../../api/agenda');
          const raw = parseIcs(text);
          if (!raw.length) throw new Error('Aucun cours trouvé dans ce fichier.');
          set({ ical: { raw, fetchedAt: new Date().toISOString(), origin: 'file' } });
          return raw.length;
        },

        addTask: (t) => {
          const id = `t-${uid()}`;
          set((s) => ({ tasks: [...s.tasks, { ...t, id, done: false, createdAt: new Date().toISOString() }] }));
          return id;
        },
        updateTask: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
        toggleTask: (id) =>
          set((s) => ({
            tasks: s.tasks.map((t) =>
              t.id === id ? { ...t, done: !t.done, doneAt: t.done ? undefined : new Date().toISOString() } : t,
            ),
          })),
        setProgram: (id, prog) =>
          set((s) => {
            const next = { ...s.programOverrides };
            if (prog) next[id] = prog;
            else delete next[id];
            return { programOverrides: next };
          }),
        toggleExercise: (sessionId, exId) =>
          set((s) => {
            const cur = s.exerciseChecks[sessionId] ?? [];
            const next = cur.includes(exId) ? cur.filter((x) => x !== exId) : [...cur, exId];
            return { exerciseChecks: { ...s.exerciseChecks, [sessionId]: next } };
          }),
        setRitual: (kind, day) => set(kind === 'morning' ? { lastMorning: day } : { lastClosed: day }),
        deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
        placeTask: (id, date, start) =>
          set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, date, start } : t)) })),

        toggleSubtask: (e, subId) =>
          updateSubtasks(e, (l) => l.map((t) => (t.id === subId ? { ...t, done: !t.done } : t))),
        addSubtask: (e, label) => updateSubtasks(e, (l) => [...l, { id: uid(), label, done: false }]),
        removeSubtask: (e, subId) => updateSubtasks(e, (l) => l.filter((t) => t.id !== subId)),

        saveEvent: (e, original) => {
          if (!original || original.source === 'local') {
            const ev: PlanEvent = { ...e, id: original?.id ?? `local-${uid()}`, source: 'local' };
            set((s) => ({
              localEvents: original
                ? s.localEvents.map((x) => (x.id === ev.id ? ev : x))
                : [...s.localEvents, ev],
            }));
            return;
          }
          // Événement du fichier, récurrent ou importé : on stocke une surcouche.
          const editable =
            original.source === 'ical'
              ? { details: e.details }
              : { title: e.title, start: e.start, end: e.end, category: e.category, location: e.location, details: e.details };
          setOverride(original.id, (o) => ({ ...o, patch: { ...o.patch, ...editable }, subtasks: e.subtasks }));
        },

        deleteEvent: (e) => {
          if (e.source === 'local') set((s) => ({ localEvents: s.localEvents.filter((x) => x.id !== e.id) }));
          else setOverride(e.id, (o) => ({ ...o, hidden: true }));
        },

        restoreHidden: () =>
          set((s) => ({
            overrides: Object.fromEntries(
              Object.entries(s.overrides).map(([k, v]) => [k, { ...v, hidden: false }]),
            ),
          })),

        setTravel: (id, minutesTo, minutesBack) =>
          set((s) => ({ travelOverrides: { ...s.travelOverrides, [id]: { minutesTo, minutesBack } } })),

        setNotifications: (on) => set({ notificationsOn: on }),
        markNotified: (id) =>
          set((s) => {
            const cutoff = Date.now() - 2 * 86400000;
            const kept = Object.fromEntries(Object.entries(s.notified).filter(([, t]) => t > cutoff));
            return { notified: { ...kept, [id]: Date.now() } };
          }),

        exportData: () => {
          const s = get();
          return {
            app: 'planning',
            exportedAt: new Date().toISOString(),
            base: s.base,
            localEvents: s.localEvents,
            overrides: s.overrides,
            travelOverrides: s.travelOverrides,
            tasks: s.tasks,
            programOverrides: s.programOverrides,
            exerciseChecks: s.exerciseChecks,
          };
        },

        importData: (json) => {
          const j = json as Partial<ExportFile> & Partial<PlanningData>;
          if (j && j.app === 'planning' && j.base) {
            set({
              base: j.base,
              localEvents: j.localEvents ?? [],
              overrides: j.overrides ?? {},
              travelOverrides: j.travelOverrides ?? {},
              tasks: j.tasks ?? [],
              programOverrides: j.programOverrides ?? {},
              exerciseChecks: j.exerciseChecks ?? {},
            });
            return 'Sauvegarde complète restaurée.';
          }
          if (j && typeof j.version === 'number' && Array.isArray(j.categories)) {
            set({ base: j as PlanningData });
            return `planning.json v${j.version} chargé (tes ajouts locaux sont conservés).`;
          }
          throw new Error("Fichier non reconnu : ni export de l'app, ni planning.json.");
        },

        resetLocal: () => set({ base: FILE, localEvents: [], overrides: {}, travelOverrides: {}, tasks: [], programOverrides: {}, exerciseChecks: {} }),
      };
    },
    {
      name: 'planning-state',
      version: 1,
      partialize: (s) => ({
        base: s.base,
        localEvents: s.localEvents,
        overrides: s.overrides,
        travelOverrides: s.travelOverrides,
        tasks: s.tasks,
        programOverrides: s.programOverrides,
        exerciseChecks: s.exerciseChecks,
        accessKey: s.accessKey,
        lastMorning: s.lastMorning,
        lastClosed: s.lastClosed,
        ical: { raw: s.ical.raw, fetchedAt: s.ical.fetchedAt, origin: s.ical.origin },
        google: { raw: s.google.raw, fetchedAt: s.google.fetchedAt, configured: s.google.configured },
        notificationsOn: s.notificationsOn,
        notified: s.notified,
      }),
      // Le fichier data/planning.json gagne seulement si sa version est plus récente
      // que celle déjà en mémoire : tes ajouts (coches, événements perso) restent.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        const base = p.base && p.base.version >= FILE.version ? p.base : FILE;
        return {
          ...current,
          ...p,
          base,
          ical: { ...current.ical, ...p.ical, raw: p.ical?.raw ?? [] },
          google: { ...current.google, ...p.google, raw: p.google?.raw ?? [] },
        };
      },
    },
  ),
);
