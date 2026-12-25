import { router } from 'expo-router';
import { useState } from 'react';

import { useSaveGymSettings } from '@/data/queries';
import type { GymSettings } from '@/domain/gym/types';
import { EquipmentSection, FigureSection, GoalChips, MinutesChips, PlacePicker } from '@/features/gym/settings/GymFields';
import { errorMessage } from '@/lib/logger';
import { Button, ErrorNotice, Section, haptics } from '@/ui';

export interface MakeTableProps {
  initial: GymSettings;
  /** First time: also what there is at home and the body, and everything is kept. */
  first: boolean;
  /** Something else on the screen goes first. */
  secondary: boolean;
}

/** Goal, place and minutes, already chosen: one tap makes the table. */
export function MakeTable({ initial, first, secondary }: MakeTableProps) {
  const save = useSaveGymSettings();
  const [value, setValue] = useState(initial);
  const fields = { value, onChange: (patch: Partial<GymSettings>) => setValue((now) => ({ ...now, ...patch })) };
  const open = () => router.push(`/gym/table?goal=${value.goal}&place=${value.place}&minutes=${value.minutes}`);
  // Not the callbacks of `mutate`: with the settings saved this form starts again, and they would be lost.
  const saveAndOpen = () => void save.mutateAsync(value).then(open, () => haptics.warning());
  return (
    <>
      <Section title="Hacer una tabla">
        <GoalChips {...fields} />
        <PlacePicker {...fields} />
        <MinutesChips {...fields} />
      </Section>
      {first && value.place === 'home' ? <EquipmentSection {...fields} /> : null}
      {first ? <FigureSection {...fields} /> : null}
      {save.error ? <ErrorNotice message={errorMessage(save.error, 'No se pudo guardar. Inténtalo de nuevo.')} /> : null}
      <Button label="Crear tabla" variant={secondary ? 'secondary' : 'primary'} size="lg" fullWidth loading={save.isPending} onPress={first ? saveAndOpen : open} />
    </>
  );
}
