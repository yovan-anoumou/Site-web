import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import fileData from '../../data/planning.json';
import type { CategoryId, Override, PlanEvent, PlanningData, SubTask } from '../types';
import type { EdtEvent } from '../../api/edt';

const FILE = fileData as PlanningData;

interface IcalState {
  events: PlanEvent[];
  fetchedAt?: string;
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
}

interface State {
  base: PlanningData;
  localEvents: PlanEvent[];
  overrides: Record<string, Override>;
  travelOverrides: Record<string, { minutesTo: number; minutesBack: number }>;
  ical: IcalState;
  notificationsOn: boolean;
  notified: Record<string, number>;

  refreshIcal: () => Promise<void>;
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
        ical: { events: [] },
        notificationsOn: false,
        notified: {},

        refreshIcal: async () => {
          set((s) => ({ ical: { ...s.ical, loading: true } }));
          try {
            const r = await fetch('/api/edt');
            const body = await r.json().catch(() => ({ error: `Réponse invalide (${r.status})` }));
            if (!r.ok) throw new Error(body.error ?? `Erreur ${r.status}`);
            const base = get().base;
            const events: PlanEvent[] = (body.events as EdtEvent[]).map((e) => ({
              id: `ical:${e.uid}`,
              title: e.title,
              start: e.start,
              end: e.end,
              location: e.location,
              details: e.details,
              category: icalCategory(e.title, base),
              source: 'ical',
            }));
            set({ ical: { events, fetchedAt: body.fetchedAt } });
          } catch (err) {
            // On garde les derniers cours connus (affichage hors ligne).
            set((s) => ({ ical: { ...s.ical, loading: false, error: (err as Error).message } }));
          }
        },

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
            });
            return 'Sauvegarde complète restaurée.';
          }
          if (j && typeof j.version === 'number' && Array.isArray(j.categories)) {
            set({ base: j as PlanningData });
            return `planning.json v${j.version} chargé (tes ajouts locaux sont conservés).`;
          }
          throw new Error("Fichier non reconnu : ni export de l'app, ni planning.json.");
        },

        resetLocal: () => set({ base: FILE, localEvents: [], overrides: {}, travelOverrides: {} }),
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
        ical: { events: s.ical.events, fetchedAt: s.ical.fetchedAt },
        notificationsOn: s.notificationsOn,
        notified: s.notified,
      }),
      // Le fichier data/planning.json gagne seulement si sa version est plus récente
      // que celle déjà en mémoire : tes ajouts (coches, événements perso) restent.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>;
        const base = p.base && p.base.version >= FILE.version ? p.base : FILE;
        return { ...current, ...p, base, ical: { ...current.ical, ...p.ical } };
      },
    },
  ),
);
