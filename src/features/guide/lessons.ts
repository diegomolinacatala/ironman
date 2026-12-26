/**
 * What the app can do, by phases (pure): the index of Tú › Guía. What each tab is for is told by the quick tour
 * (`tour.ts`); the coach teaches, day by day, only what nobody finds by looking: gestures, menus and hidden views
 * (the rest is `indexOnly`). One lesson = one function, one sentence and one button that opens it. A lesson is learnt by doing: whoever finds the function alone is never told about it.
 */
import type { AppPurpose } from '@/domain/types';

import { LAST_STEP, isDone, isPast, type GuideState } from './guideModel';

export const PHASES = ['basics', 'fit', 'others', 'more'] as const;
export type Phase = (typeof PHASES)[number];

export const PHASE_TITLE: Readonly<Record<Phase, string>> = {
  basics: 'Lo básico',
  fit: 'A tu medida',
  others: 'Con amigos',
  more: 'Para afinar',
};

/** What is already true about the athlete. */
export interface GuideFacts {
  purpose: AppPurpose | null;
  /** Id of the next session still to do this week. */
  nextWorkoutId: string | null;
  /** One of them is today's. */
  trainsToday: boolean;
  /** The last session of this week, today's included, that nobody has marked. */
  dueWorkoutId: string | null;
  /** A session trained since the sign-up. */
  hasCompleted: boolean;
  hasRace: boolean;
  /** Sessions are marked by themselves. */
  watchOn: boolean;
  friends: number;
  /** The athlete let the AI in: without it a photo of a meal comes back blank. */
  aiReady: boolean;
}

/** Before knowing anything (or without connection): the index works the same. */
export const NO_FACTS: GuideFacts = {
  purpose: null,
  nextWorkoutId: null,
  trainsToday: false,
  dueWorkoutId: null,
  hasCompleted: false,
  hasRace: false,
  watchOn: false,
  friends: 0,
  aiReady: false,
};

export interface Lesson {
  id: string;
  phase: Phase;
  title: string;
  /** What the coach says: one sentence, in its own voice. */
  tip: string;
  action: string;
  /** Absent: a gesture, on this very screen or outside the app. */
  href?: (facts: GuideFacts) => string;
  /** Opening this screen by any way is having learnt it. Absent: a gesture, which visiting the screen does not teach. */
  screen?: RegExp;
  /** Already true: nothing to teach. */
  done?: (facts: GuideFacts) => boolean;
  /** It makes no sense for this athlete unless… */
  needs?: (facts: GuideFacts) => boolean;
  /** Not the moment unless… */
  when?: (facts: GuideFacts) => boolean;
  /** Only in Tú › Guía: the quick tour tells it, the sign-up already offered it, or it asks for a permission. */
  indexOnly?: true;
}

const workoutHref = (id: string | null): string => (id ? `/workout/${id}` : '/week');

/** In the order they are taught. */
export const LESSONS: readonly Lesson[] = [
  {
    id: 'workout',
    phase: 'basics',
    title: 'Abre un entreno',
    tip: 'En cada paso te digo cuánto apretar.',
    action: 'Ver',
    href: (f) => workoutHref(f.nextWorkoutId),
    screen: /^\/workout\/(?!edit)/,
    indexOnly: true,
  },
  {
    id: 'done',
    phase: 'basics',
    title: 'Marca un entreno',
    tip: 'Cuando termines un entreno, ábrelo y pulsa «Hecho».',
    action: 'Abrir',
    href: (f) => workoutHref(f.dueWorkoutId ?? f.nextWorkoutId),
    done: (f) => f.hasCompleted || f.watchOn,
    indexOnly: true,
  },
  {
    id: 'talk',
    phase: 'basics',
    title: 'Prueba a tu coach',
    tip: 'Si un día no puedes entrenar, dímelo y lo cambiamos.',
    action: 'Hablar',
    href: () => '/talk',
    screen: /^\/talk/,
    indexOnly: true,
  },
  {
    id: 'zones',
    phase: 'basics',
    title: 'Entiende las zonas',
    tip: 'La Z dice cuánto apretar: Z1 es muy suave, Z2 suave y Z5, a tope.',
    action: 'Ver',
    href: (f) => workoutHref(f.nextWorkoutId),
    when: (f) => f.nextWorkoutId !== null,
  },
  {
    id: 'move',
    phase: 'basics',
    title: 'Cambia un entreno de día',
    tip: '¿Otro día te va mejor? En Plan, mantén pulsado el entreno y muévelo.',
    action: 'Ver plan',
    href: () => '/week',
    when: (f) => f.nextWorkoutId !== null,
  },
  {
    id: 'today',
    phase: 'basics',
    title: 'Cambia el entreno de hoy',
    tip: '¿Vas justo? En los tres puntos del entreno de hoy lo mueves o lo saltas.',
    action: 'Entendido',
    when: (f) => f.trainsToday,
  },
  {
    id: 'aside',
    phase: 'basics',
    title: 'Aparta a tu coach',
    tip: '¿Te tapo algo? Arrástrame, o sácame por un lado y me aparto.',
    action: 'Entendido',
  },
  {
    id: 'event',
    phase: 'fit',
    title: 'Apunta un imprevisto',
    tip: '¿Un viaje, una lesión o mucho trabajo? Apúntalo y ajustamos la semana.',
    action: 'Apuntar',
    href: () => '/event/edit',
    screen: /^\/event\/edit/,
  },
  {
    id: 'season',
    phase: 'fit',
    title: 'Mira tu temporada',
    tip: 'Mira el camino hasta tu carrera: qué semanas cargan y cuáles no.',
    action: 'Ver',
    href: () => '/week?view=general',
    screen: /^\/week\?view=general/,
    needs: (f) => f.hasRace,
  },
  {
    id: 'progress',
    phase: 'fit',
    title: 'Mira tu progreso',
    tip: 'Ya tienes entrenos hechos. Mira cómo vas.',
    action: 'Ver',
    href: () => '/progress',
    screen: /^\/progress$/,
    indexOnly: true,
  },
  {
    id: 'stats',
    phase: 'fit',
    title: 'Mira tus estadísticas',
    tip: 'En Progreso, «Estadísticas» guarda tus récords y tu mes a mes.',
    action: 'Ver',
    href: () => '/progress?view=stats',
    screen: /^\/progress\?view=stats/,
    needs: (f) => f.hasCompleted,
  },
  {
    id: 'friend',
    phase: 'others',
    title: 'Añade a un amigo',
    tip: '¿Entrenas con alguien? Añádelo y veréis cuándo quedar.',
    action: 'Añadir',
    href: () => '/friends/add',
    screen: /^\/friends\/add/,
    indexOnly: true,
    done: (f) => f.friends > 0,
  },
  {
    id: 'meetup',
    phase: 'others',
    title: 'Propón una quedada',
    tip: 'Propón una quedada: elige día y le llega la invitación.',
    action: 'Proponer',
    href: () => '/joint/new',
    screen: /^\/joint\/new/,
    needs: (f) => f.friends > 0,
  },
  {
    id: 'meal',
    phase: 'more',
    title: 'Haz una foto a tu comida',
    tip: 'Hazle una foto a tu plato y calculo lo que comes.',
    action: 'Probar',
    href: () => '/meal',
    screen: /^\/meal/,
    needs: (f) => f.aiReady,
  },
  {
    id: 'widget',
    phase: 'more',
    title: 'Pon el widget',
    tip: 'Mantén pulsada la pantalla de bloqueo, toca «Personalizar» y añade el widget de RoadTo.',
    action: 'Entendido',
  },
  {
    id: 'look',
    phase: 'more',
    title: 'Cambia a tu coach',
    tip: '¿Me pones nombre? También puedes cambiarme el pelo y la ropa.',
    action: 'Cambiar',
    href: () => '/settings/coach-look',
    screen: /^\/settings\/coach-look/,
  },
  {
    id: 'watch',
    phase: 'fit',
    title: 'Conecta tu reloj',
    tip: 'Los entrenos se marcan solos.',
    action: 'Conectar',
    href: () => '/settings/integrations',
    screen: /^\/settings\/integrations/,
    indexOnly: true,
  },
  {
    id: 'calendar',
    phase: 'fit',
    title: 'Conecta tu calendario',
    tip: 'Los entrenos van a tus huecos.',
    action: 'Conectar',
    href: () => '/settings/calendar',
    screen: /^\/settings\/calendar$/,
    indexOnly: true,
  },
  {
    id: 'alerts',
    phase: 'fit',
    title: 'Elige tus avisos',
    tip: 'Antes de cada entreno, de tus amigos o por la noche.',
    action: 'Elegir',
    href: () => '/settings/notifications',
    screen: /^\/settings\/notifications/,
    indexOnly: true,
  },
  {
    id: 'report',
    phase: 'more',
    title: 'Recibe tu informe al despertar',
    tip: 'A la hora que digas.',
    action: 'Elegir hora',
    href: () => '/settings/morning',
    screen: /^\/settings\/morning/,
    indexOnly: true,
  },
  {
    id: 'claude',
    phase: 'more',
    title: 'Habla de tu plan desde Claude',
    tip: 'Lee tus datos y te propone cambios.',
    action: 'Conectar',
    href: () => '/settings/claude',
    screen: /^\/settings\/claude/,
    indexOnly: true,
  },
];

/** The goodbye, on the last day. */
export const LAST_LESSON: Lesson = {
  id: LAST_STEP,
  phase: 'more',
  title: 'Hasta aquí la guía',
  tip: 'Hasta aquí te guío yo. Lo demás está en Tú, en Guía.',
  action: 'Ver',
  href: () => '/guide',
};

export function lessonById(id: string): Lesson | null {
  return id === LAST_STEP ? LAST_LESSON : (LESSONS.find((l) => l.id === id) ?? null);
}

/** Tried, or already true. */
export function isLearnt(lesson: Lesson, facts: GuideFacts, state: GuideState): boolean {
  return isDone(state, lesson.id) || lesson.done?.(facts) === true;
}

/** The lessons that can be offered now, in order: only of the `phases` in sight. */
export function openLessons(facts: GuideFacts, state: GuideState, phases: readonly Phase[]): Lesson[] {
  const open = LESSONS.filter(
    (l) =>
      !l.indexOnly &&
      phases.includes(l.phase) &&
      !isPast(state, l.id) &&
      !isLearnt(l, facts, state) &&
      (l.needs?.(facts) ?? true) &&
      (l.when?.(facts) ?? true),
  );
  // Who came to train with friends meets that part first of all.
  return facts.purpose === 'friends' ? [...open.filter((l) => l.phase === 'others'), ...open.filter((l) => l.phase !== 'others')] : open;
}

/** The lesson taught by opening `path` (with its `?view=`), if any. */
export function lessonAt(path: string): Lesson | null {
  return LESSONS.find((l) => l.screen?.test(path)) ?? null;
}
