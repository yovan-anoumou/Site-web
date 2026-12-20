// 'repas' n'est plus utilisé (conservé pour lire d'anciennes sauvegardes) ; 'agenda' = Google Agenda.
export type CategoryId = 'cours' | 'sport' | 'repas' | 'devoirs' | 'trajet' | 'perso' | 'agenda';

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
  /** Identifiant stable : la case cochée reste attachée à l'exercice même si on réordonne. */
  id?: string;
  name: string;
  sets: number;
  reps: string; // "8-10", "30 s", "max"…
  rest?: string;
  note?: string;
}

// ical = fac, google = Google Agenda (lecture seule), task = tâche placée sur un créneau.
export type EventSource = 'base' | 'local' | 'recurring' | 'ical' | 'google' | 'auto' | 'task';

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
  /** Pour les blocs issus d'une tâche. */
  taskId?: string;
  /** Pour une séance de sport : type de programme et exercices cochés (ids). */
  programId?: string;
  exercisesDone?: string[];
  done?: boolean;
  allDay?: boolean;
}

/**
 * Tâche personnelle (modifiable). Trois états de placement :
 * - date absente : « en attente » (proposée au rituel du matin) ;
 * - date sans heure : liste « Sans heure » au-dessus de la timeline ;
 * - date + heure : bloc dans la timeline.
 */
export interface Task {
  id: string;
  title: string;
  category: CategoryId;
  duration: number; // minutes
  notes?: string;
  done: boolean;
  doneAt?: string; // ISO, pour le compteur de la semaine
  date?: string; // "yyyy-MM-dd"
  start?: string; // "HH:mm"
  createdAt: string;
}

/** Programme d'un type de séance (A, B…), saisi une fois et modifiable dans l'app. */
export interface SportProgram {
  title: string;
  start: string; // "HH:mm"
  duration: number; // minutes
  notes?: string;
  exercises: Exercise[];
}

/**
 * Modèle récurrent : 1 = lundi … 7 = dimanche.
 * Avec `program`, titre / heure / durée / exercices viennent du programme de sport.
 */
export interface Recurring {
  id: string;
  title?: string;
  program?: string;
  category: CategoryId;
  days: number[];
  start?: string; // "HH:mm"
  end?: string;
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
  sportPrograms?: Record<string, SportProgram>;
  events: PlanEvent[];
}

export interface Override {
  hidden?: boolean;
  subtasks?: SubTask[];
  patch?: Partial<Pick<PlanEvent, 'title' | 'start' | 'end' | 'category' | 'location' | 'details'>>;
}
