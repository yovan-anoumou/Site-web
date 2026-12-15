export type CategoryId = 'cours' | 'sport' | 'repas' | 'devoirs' | 'trajet' | 'perso';

export interface Category {
  id: CategoryId;
  label: string;
  color: string;
}

export interface SubTask {
  id: string;
  label: string;
  done: boolean;
}

export interface Exercise {
  name: string;
  sets: number;
  reps: string; // "8-10", "30 s", "max"…
  rest?: string;
  note?: string;
}

export type EventSource = 'base' | 'local' | 'recurring' | 'ical' | 'auto';

/** Événement concret, daté (instance affichée). */
export interface PlanEvent {
  id: string;
  title: string;
  start: string; // "yyyy-MM-ddTHH:mm" heure locale
  end: string;
  category: CategoryId;
  location?: string;
  details?: string;
  subtasks?: SubTask[];
  exercises?: Exercise[];
  why?: string;
  source?: EventSource;
}

/** Modèle récurrent (sport, repas…) : 1 = lundi … 7 = dimanche. */
export interface Recurring {
  id: string;
  title: string;
  category: CategoryId;
  days: number[];
  start: string; // "HH:mm"
  end: string;
  location?: string;
  details?: string;
  subtasks?: string[];
  exercises?: Exercise[];
  why?: string;
  from?: string; // "yyyy-MM-dd"
  until?: string;
  /** Une semaine sur deux : 'paire' ou 'impaire' (numéro de semaine ISO). */
  weeks?: 'paire' | 'impaire';
}

export interface TravelRule {
  id: string;
  label: string; // lieu de destination, ex. "IUT"
  minutesTo: number; // maison → lieu
  minutesBack: number; // lieu → maison
  match: {
    ical?: boolean; // tous les événements importés de la fac
    categories?: CategoryId[];
    keywords?: string[]; // cherchés dans titre + lieu (insensible à la casse)
  };
}

export interface PlanningData {
  version: number;
  updatedAt?: string;
  settings: {
    reminderMinutes: number;
    dayStartHour: number;
    dayEndHour: number;
  };
  categories: Category[];
  icalCategoryRules: { pattern: string; category: CategoryId }[];
  /** Regex retirées des titres ADE (ex. préfixe « S4 », suffixe « BDMRC1 »). */
  icalTitleCleanup?: string[];
  travel: TravelRule[];
  recurring: Recurring[];
  events: PlanEvent[];
}

export interface Override {
  hidden?: boolean;
  subtasks?: SubTask[];
  patch?: Partial<Pick<PlanEvent, 'title' | 'start' | 'end' | 'category' | 'location' | 'details'>>;
}
