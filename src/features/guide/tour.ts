/**
 * The quick tour: right after the sign-up the coach asks whether to show the app, and goes tab by tab saying what each
 * one is for. Optional, asked once, and always in Tú › Guía. What is less in sight is taught later, day by day (`lessons.ts`).
 */
import { router, usePathname } from 'expo-router';
import { useSyncExternalStore } from 'react';

import { claimEntry, useEntry } from '@/lib/entry';

import { updateGuide } from './guideStore';

export interface Stop {
  /** The tab as the bar names it. */
  title: string;
  path: string;
  says: string;
}

export const TOUR_QUESTION = 'Soy tu coach. ¿Te enseño la app en un minuto?';

/** From what is used every day to what is set up once, and back to Hoy, where the coach waits. */
export const STOPS: readonly Stop[] = [
  { title: 'Hoy', path: '/today', says: 'Lo que te toca cada día. Abre el entreno para ver los pasos y, al acabar, pulsa «Hecho».' },
  { title: 'Plan', path: '/week', says: 'Tu semana, día a día. Con el «+» añades un entreno o me avisas de un imprevisto.' },
  { title: 'Progreso', path: '/progress', says: 'Lo que entrenas, tu forma y cómo te recuperas. Se llena según entrenas.' },
  { title: 'Juntos', path: '/together', says: 'Añade amigos, mira lo que entrenan y queda con ellos.' },
  { title: 'Tú', path: '/me', says: 'Tus horarios, tu reloj y tus avisos. En Guía está todo lo que puedes hacer.' },
  { title: 'Tu coach', path: '/today', says: 'Y me tienes a mí. Tócame y pregunta, o dime que un día no puedes y lo cambiamos.' },
];

/** The stop it is at, or null. In memory: whoever leaves the app half way is not stopped again on coming back. */
let at: number | null = null;
/** Entry in which it last spoke: the lessons wait for another one. */
let spokeIn = 0;
const listeners = new Set<() => void>();

function moveTo(next: number | null): void {
  at = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Answered, whatever the answer: it is not asked again. */
const answered = () => updateGuide((s) => (s.tour ? { ...s, tour: false } : s));

/** On Hoy, or on the way there. */
export function startTour(): void {
  answered();
  // Nothing else opens by itself over it.
  claimEntry();
  moveTo(0);
}

export function useTouring(): boolean {
  return useSyncExternalStore(subscribe, () => at !== null, () => at !== null);
}

export const tourSpokeIn = (entry: number): boolean => spokeIn === entry;

export type TourStep =
  | { kind: 'ask'; key: string; says: string; start: () => void; skip: () => void }
  | { kind: 'stop'; key: string; says: string; title: string; count: string; last: boolean; next: () => void; close: () => void };

/** What the tour says on the screen in front. `asking`: the sign-up has just ended and nobody has answered yet. */
export function useTour(asking: boolean): TourStep | null {
  const pathname = usePathname();
  const entry = useEntry();
  const now = useSyncExternalStore(subscribe, () => at, () => at);
  if (now === null) {
    if (!asking || pathname !== '/today') return null;
    const skip = () => {
      spokeIn = entry;
      answered();
    };
    return { kind: 'ask', key: 'ask', says: TOUR_QUESTION, start: startTour, skip };
  }
  // Whoever changes tab alone is told about that one, and goes on from there. Over any other screen it waits.
  // Hoy is the first one and the last: after Tú, the last.
  const here = [now, now === STOPS.length - 2 ? now + 1 : 0].find((i) => STOPS[i]?.path === pathname);
  const index = here ?? STOPS.findIndex((s) => s.path === pathname);
  const stop = STOPS[index];
  if (!stop) return null;
  const last = index === STOPS.length - 1;
  const close = () => {
    spokeIn = entry;
    moveTo(null);
  };
  const next = () => {
    moveTo(index + 1);
    router.navigate(STOPS[index + 1]?.path ?? '/today');
  };
  return {
    kind: 'stop',
    key: stop.title,
    says: stop.says,
    title: stop.title,
    count: `${index + 1} de ${STOPS.length}`,
    last,
    next: last ? close : next,
    close,
  };
}
