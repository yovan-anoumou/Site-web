import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import fileData from '../../data/planning.json';
import type { CategoryId, Override, PlanEvent, PlanningData, SubTask, Task } from '../types';
import type { EdtEvent } from '../../shared/ics.js';

const FILE = fileData as PlanningData;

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
}

interface State {
  base: PlanningData;
  localEvents: PlanEvent[];
  overrides: Record<string, Override>;
  travelOverrides: Record<string, { minutesTo: number; minutesBack: number }>;
  ical: IcalState;
  tasks: Task[];
  /** Jour ("yyyy-MM-dd") du dernier rituel du matin fait et de la dernière clôture. */
  lastMorning?: string;
  lastClosed?: string;
  notificationsOn: boolean;
  notified: Record<string, number>;

  refreshIcal: () => Promise<void>;
  addTask: (t: Omit<Task, 'id' | 'createdAt' | 'done'>) => string;
  updateTask: (id: string, patch: Partial<Task>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  setRitual: (kind: 'morning' | 'evening', day: string) => void;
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

export function toPlanEvents(list: EdtEvent[], base: PlanningData): PlanEvent[] {
  return list.map((e) => ({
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
        tasks: [],
        notificationsOn: false,
        notified: {},

        refreshIcal: async () => {
          set((s) => ({ ical: { ...s.ical, loading: true } }));
          try {
            const r = await fetch('/api/edt');
            if (r.status === 404)
              throw new Error('Pas de synchro auto sur cette version (pas de serveur) : importe le fichier .ics.');
            const body = await r.json().catch(() => ({ error: `Réponse invalide (${r.status})` }));
            if (!r.ok) throw new Error(body.error ?? `Erreur ${r.status}`);
            set({ ical: { raw: body.events as EdtEvent[], fetchedAt: body.fetchedAt, origin: 'url' } });
          } catch (err) {
            // On garde les derniers cours connus (affichage hors ligne).
            set((s) => ({ ical: { ...s.ical, loading: false, error: (err as Error).message } }));
          }
        },

        importIcsFile: async (text) => {
          // Chargé à la demande : ical.js n'alourdit pas le démarrage de l'app.
          const { parseIcs } = await import('../../shared/ics.js');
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
            });
            return 'Sauvegarde complète restaurée.';
          }
          if (j && typeof j.version === 'number' && Array.isArray(j.categories)) {
            set({ base: j as PlanningData });
            return `planning.json v${j.version} chargé (tes ajouts locaux sont conservés).`;
          }
          throw new Error("Fichier non reconnu : ni export de l'app, ni planning.json.");
        },

        resetLocal: () => set({ base: FILE, localEvents: [], overrides: {}, travelOverrides: {}, tasks: [] }),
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
        lastMorning: s.lastMorning,
        lastClosed: s.lastClosed,
        ical: { raw: s.ical.raw, fetchedAt: s.ical.fetchedAt, origin: s.ical.origin },
        notificationsOn: s.notificationsOn,
        notified: s.notified,
      }),
      // Le fichier data/planning.json gagne seulement si sa version est plus récente
      // que celle déjà en mémoire : tes ajouts (coches, événements perso) restent.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        const base = p.base && p.base.version >= FILE.version ? p.base : FILE;
        return { ...current, ...p, base, ical: { ...current.ical, ...p.ical, raw: p.ical?.raw ?? [] } };
      },
    },
  ),
);
