import { router } from 'expo-router';
import type { ReactNode } from 'react';

import type { Workout, WorkoutPatch } from '@/domain/types';
import { useActionSheet, type SheetAction } from '../actionSheet';
import { leaveTo } from '../ModalClose';
import type { WorkoutActions } from '../useWorkoutActions';

export interface DetailMenuInput {
  workout: Workout;
  actions: WorkoutActions;
  /** The easier version of a session still ahead, null when there is none. */
  easier: WorkoutPatch | null;
  onMove: () => void;
}

/** Items of the header «…»: edit, move, skip, easier, invite, duplicate, reopen, delete. */
export function detailMenuActions({ workout, actions, easier, onMove }: DetailMenuInput): SheetAction[] {
  const planned = workout.status === 'planned';
  const training = workout.sport !== 'rest';
  const items: SheetAction[] = [{ label: 'Editar', icon: 'edit', onPress: () => router.push(`/workout/edit?id=${workout.id}`) }];
  if (planned) items.push({ label: 'Mover', icon: 'move', onPress: onMove });
  if (planned && training) items.push({ label: 'Saltar', icon: 'skip', onPress: () => void actions.skip(workout) });
  if (easier) items.push({ label: 'Más suave', icon: 'arrowDown', onPress: () => void actions.easier(workout, easier) });
  if (!planned) items.push({ label: 'Reabrir', icon: 'undo', onPress: () => void actions.reset(workout) });
  if (planned && training && !workout.jointSessionId) {
    items.push({ label: 'Invitar a un amigo', icon: 'together', onPress: () => actions.invite(workout) });
  }
  items.push(
    {
      label: 'Duplicar',
      icon: 'copy',
      onPress: async () => {
        const copy = await actions.duplicate(workout);
        if (copy) router.push(`/workout/${copy.id}`);
      },
    },
    {
      label: 'Borrar',
      icon: 'trash',
      destructive: true,
      onPress: async () => {
        if (await actions.remove(workout)) leaveTo('/today');
      },
    },
  );
  return items;
}

export function useDetailMenu(input: DetailMenuInput): { open: () => void; element: ReactNode } {
  const sheet = useActionSheet();
  return { open: () => sheet.open({ title: input.workout.title, actions: detailMenuActions(input) }), element: sheet.element };
}
