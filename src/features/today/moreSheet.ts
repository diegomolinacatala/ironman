/** The hero's «…» menu as an action-sheet config (pure, so Hoy stays small). */
import type { Workout, WorkoutPatch } from '@/domain/types';
import type { ActionSheetConfig, SheetAction } from '@/features/workouts/actionSheet';

export interface MoreSheetHandlers {
  onComplete: () => void;
  onEasier: (patch: WorkoutPatch) => void;
  onMove: () => void;
  onSkip: () => void;
}

/** «Hecho», «Más fácil» (only when the session has an easier version), «Mover» and «Saltar». */
export function moreSheetConfig(workout: Pick<Workout, 'title'>, easier: WorkoutPatch | null, handlers: MoreSheetHandlers): ActionSheetConfig {
  const planB: SheetAction[] = easier ? [{ label: 'Más fácil', icon: 'arrowDown', onPress: () => handlers.onEasier(easier) }] : [];
  return {
    title: workout.title,
    actions: [
      { label: 'Hecho', icon: 'check', onPress: handlers.onComplete },
      ...planB,
      { label: 'Mover', icon: 'move', onPress: handlers.onMove },
      { label: 'Saltar', icon: 'skip', onPress: handlers.onSkip },
    ],
  };
}
