import { router } from 'expo-router';
import type { ReactNode } from 'react';

import type { ISODate } from '@/domain/types';
import { useActionSheet } from '@/features/workouts/actionSheet';

export interface PlanAddMenuOptions {
  defaultDate: ISODate;
  onPlanWeek: () => void;
}

/** The «+» of Plan: Entreno, Fuerza y movilidad, Imprevisto, Planificar semana, Importar plan. */
export function usePlanAddMenu({ defaultDate, onPlanWeek }: PlanAddMenuOptions): { open: () => void; element: ReactNode } {
  const sheet = useActionSheet();
  return {
    open: () =>
      sheet.open({
        title: 'Añadir',
        actions: [
          { label: 'Entreno', icon: 'add', onPress: () => router.push(`/workout/edit?date=${defaultDate}`) },
          { label: 'Fuerza y movilidad', icon: 'strength', onPress: () => router.push('/gym') },
          { label: 'Imprevisto', icon: 'warning', onPress: () => router.push(`/event/edit?date=${defaultDate}`) },
          { label: 'Planificar semana', icon: 'week', onPress: onPlanWeek },
          { label: 'Importar plan', icon: 'clipboard', onPress: () => router.push('/plan-import') },
        ],
      }),
    element: sheet.element,
  };
}
