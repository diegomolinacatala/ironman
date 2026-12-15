import type { ReactNode } from 'react';

import type { Thresholds, Workout } from '@/domain/types';
import { useActionSheet, type SheetAction } from '@/features/workouts/actionSheet';
import { easierPatch } from '@/features/workouts/coachAdapters';
import { useAthleteTargets } from '@/features/workouts/useAthleteTargets';
import { useWorkoutActions } from '@/features/workouts/useWorkoutActions';

type WorkoutActions = ReturnType<typeof useWorkoutActions>;

/** Long-press menu of a session in the week: move, skip, easier, duplicate, invite, delete. */
export function workoutMenuActions(w: Workout, actions: WorkoutActions, thresholds: Thresholds | null = null): SheetAction[] {
  const planned = w.status === 'planned';
  const easier = planned ? easierPatch(w, thresholds) : null;
  return [
    ...(planned ? [{ label: 'Mover a mañana', icon: 'move' as const, onPress: () => void actions.moveToTomorrow(w) }] : []),
    ...(planned && w.sport !== 'rest' ? [{ label: 'Saltar', icon: 'skip' as const, onPress: () => void actions.skip(w) }] : []),
    ...(easier ? [{ label: 'Más suave', icon: 'undo' as const, onPress: () => void actions.easier(w, easier) }] : []),
    { label: 'Duplicar', icon: 'copy', onPress: () => void actions.duplicate(w) },
    ...(planned && !w.jointSessionId && w.sport !== 'rest'
      ? [{ label: 'Invitar a un amigo', icon: 'together' as const, onPress: () => actions.invite(w) }]
      : []),
    { label: 'Borrar', icon: 'trash', destructive: true, onPress: () => void actions.remove(w) },
  ];
}

export function useWorkoutMenu(): { open: (w: Workout) => void; element: ReactNode } {
  const actions = useWorkoutActions();
  const { thresholds } = useAthleteTargets();
  const sheet = useActionSheet();
  return {
    open: (w) => sheet.open({ title: w.title, actions: workoutMenuActions(w, actions, thresholds) }),
    element: sheet.element,
  };
}
