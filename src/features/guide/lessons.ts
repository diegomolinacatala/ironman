/**
 * What the app teaches, from the basics to the fine tuning (pure). One lesson = one function, one sentence and one
 * button that opens it. A lesson is learnt by doing: whoever finds the function alone is never told about it.
 */
import type { AppPurpose } from '@/domain/types';

export const PHASES = ['basics', 'fit', 'others', 'more'] as const;
export type Phase = (typeof PHASES)[number];

export const PHASE_TITLE: Readonly<Record<Phase, string>> = {
  basics: 'Lo básico',
  fit: 'A tu medida',
  others: 'Con amigos',
  more: 'Para afinar',
};

/** What is already true about the athlete and the moment. */
export interface GuideFacts {
  purpose: AppPurpose | null;
  /** Id of the next session still to do this week. */
  nextWorkoutId: string | null;
  /** There is a session to do today. */
  trainsToday: boolean;
  hasCompleted: boolean;
  watchOn: boolean;
  calendarOn: boolean;
  alertsOn: boolean;
  /** Calendar and alerts exist only on the iPhone. */
  native: boolean;
  friends: number;
}

export interface Lesson {
  id: string;
  phase: Phase;
  /** In the list: what to do. */
  title: string;
  /** What the coach says: one sentence, for what it is worth. */
  tip: string;
  action: string;
  href: (facts: GuideFacts) => string;
  /** Opening this screen by any way is having learnt it. Absent: a hidden gesture, which visiting the screen does not teach. */
  screen?: RegExp;
  /** Already true: nothing to teach. */
  done?: (facts: GuideFacts) => boolean;
  /** It only makes sense now if… */
  when?: (facts: GuideFacts) => boolean;
}

const nextWorkout = (f: GuideFacts): string => (f.nextWorkoutId ? `/workout/${f.nextWorkoutId}` : '/week');

/** In the order they are taught: each part of the app once, then the detail. */
export const LESSONS: readonly Lesson[] = [
  {
    id: 'workout',
    phase: 'basics',
    title: 'Abre un entreno',
    tip: 'Cada entreno trae sus pasos y sus ritmos.',
    action: 'Ver',
    href: nextWorkout,
    screen: /^\/workout\/(?!edit)/,
    when: (f) => f.nextWorkoutId !== null,
  },
  {
    id: 'talk',
    phase: 'basics',
    title: 'Habla con tu coach',
    tip: 'Si un día no puedes entrenar, dímelo y lo cambiamos.',
    action: 'Hablar',
    href: () => '/talk',
    screen: /^\/talk/,
  },
  {
    id: 'season',
    phase: 'fit',
    title: 'Mira tu temporada',
    tip: 'En Temporada ves las semanas de apretar y las de descansar.',
    action: 'Ver',
    href: () => '/week?view=general',
    screen: /^\/week\?view=general/,
  },
  {
    id: 'friend',
    phase: 'others',
    title: 'Añade a un amigo',
    tip: 'Con un amigo comparas semanas y ves cuándo quedar.',
    action: 'Añadir',
    href: () => '/friends/add',
    screen: /^\/friends\/add/,
    done: (f) => f.friends > 0,
  },
  {
    id: 'done',
    phase: 'basics',
    title: 'Marca «Hecho» al terminar',
    tip: 'Sin reloj, marca «Hecho» al terminar cada entreno.',
    action: 'Ver',
    href: nextWorkout,
    // With a watch the session is marked by itself.
    done: (f) => f.hasCompleted || f.watchOn,
    when: (f) => f.trainsToday,
  },
  {
    id: 'watch',
    phase: 'fit',
    title: 'Conecta tu reloj',
    tip: 'Con tu reloj conectado, los entrenos se marcan solos.',
    action: 'Conectar',
    href: () => '/settings/integrations',
    screen: /^\/settings\/integrations/,
    done: (f) => f.watchOn,
  },
  {
    id: 'move',
    phase: 'basics',
    title: 'Cambia un entreno de día',
    tip: 'En Plan, mantén pulsado un entreno para moverlo de día.',
    action: 'Ver plan',
    href: () => '/week',
    when: (f) => f.nextWorkoutId !== null,
  },
  {
    id: 'alerts',
    phase: 'fit',
    title: 'Activa los avisos',
    tip: 'Puedo avisarte 30 min antes de cada entreno.',
    action: 'Activar',
    href: () => '/settings/notifications',
    screen: /^\/settings\/notifications/,
    done: (f) => f.alertsOn,
    when: (f) => f.native,
  },
  {
    id: 'calendar',
    phase: 'fit',
    title: 'Conecta tu calendario',
    tip: 'Con tu calendario, pongo los entrenos en tus huecos.',
    action: 'Conectar',
    href: () => '/settings/calendar',
    screen: /^\/settings\/calendar$/,
    done: (f) => f.calendarOn,
    when: (f) => f.native,
  },
  {
    id: 'progress',
    phase: 'fit',
    title: 'Mira tu progreso',
    tip: 'Ya tienes entrenos hechos: en Progreso ves cómo vas.',
    action: 'Ver',
    href: () => '/progress',
    screen: /^\/progress/,
    when: (f) => f.hasCompleted,
  },
  {
    id: 'meal',
    phase: 'more',
    title: 'Haz una foto a tu comida',
    tip: 'Con una foto de tu plato estimo lo que comes.',
    action: 'Probar',
    href: () => '/meal',
    screen: /^\/meal/,
  },
  {
    id: 'report',
    phase: 'more',
    title: 'Recibe tu informe al despertar',
    tip: 'Tu informe del día, listo a la hora que digas.',
    action: 'Elegir hora',
    href: () => '/settings/morning',
    screen: /^\/settings\/morning/,
    when: (f) => f.native,
  },
  {
    id: 'meetup',
    phase: 'others',
    title: 'Propón una quedada',
    tip: 'Propón una quedada y busco un hueco para los dos.',
    action: 'Proponer',
    href: () => '/joint/new',
    screen: /^\/joint\/new/,
    when: (f) => f.friends > 0,
  },
  {
    id: 'claude',
    phase: 'more',
    title: 'Habla de tu plan desde Claude',
    tip: 'Si usas Claude, también puede leer y cambiar tu plan.',
    action: 'Conectar',
    href: () => '/settings/claude',
    screen: /^\/settings\/claude/,
  },
];

/** Who came to train with friends meets that part first of all. */
export function lessonsFor(purpose: AppPurpose | null): Lesson[] {
  if (purpose !== 'friends') return [...LESSONS];
  return [...LESSONS.filter((l) => l.phase === 'others'), ...LESSONS.filter((l) => l.phase !== 'others')];
}

export function lessonById(id: string): Lesson | null {
  return LESSONS.find((l) => l.id === id) ?? null;
}

/** Learnt, closed or already true. */
export function isPast(lesson: Lesson, facts: GuideFacts, past: readonly string[]): boolean {
  return past.includes(lesson.id) || lesson.done?.(facts) === true;
}

/** The lessons that can be offered now, in order. */
export function openLessons(facts: GuideFacts, past: readonly string[]): Lesson[] {
  return lessonsFor(facts.purpose).filter((l) => !isPast(l, facts, past) && (l.when?.(facts) ?? true));
}

/** Nothing left to teach. */
export function allPast(facts: GuideFacts, past: readonly string[]): boolean {
  return LESSONS.every((l) => isPast(l, facts, past));
}

/** The lesson taught by opening `path` (with its `?view=`), if any. */
export function lessonAt(path: string): Lesson | null {
  return LESSONS.find((l) => l.screen?.test(path)) ?? null;
}
