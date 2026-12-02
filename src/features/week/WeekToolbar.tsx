import { router } from 'expo-router';

import type { ISODate } from '@/domain/types';
import { useActionSheet } from '@/features/workouts/actionSheet';
import { Button } from '@/ui';

export function WeekToolbar({ defaultDate }: { defaultDate: ISODate }) {
  const sheet = useActionSheet();
  return (
    <>
      <Button
        label="Añadir"
        icon="add"
        size="sm"
        variant="secondary"
        onPress={() =>
          sheet.open({
            title: 'Añadir a tu semana',
            actions: [
              { label: 'Entreno', icon: 'add', onPress: () => router.push(`/workout/edit?date=${defaultDate}`) },
              // Imprevistos, changes and doubts all go to the one coach chat (it logs the event and replans).
              { label: 'Contárselo al coach', icon: 'mic', onPress: () => router.push('/talk') },
            ],
          })
        }
        accessibilityHint="Añade un entreno o cuéntale al coach un imprevisto o un cambio"
      />
      {sheet.element}
    </>
  );
}
