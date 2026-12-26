import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useGymSettings, useProfile, useSaveGymSettings } from '@/data/queries';
import type { GymSettings } from '@/domain/gym/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { errorMessage } from '@/lib/logger';
import { Button, ErrorNotice, List, Loading, Screen, Section, Segmented, haptics, space } from '@/ui';

import { EquipmentSection, FigureSection, GoalChips, MinutesChips, PlacePicker } from './GymFields';
import { defaultGymSettings } from './gymOptions';

type Tone = 'tough' | 'friend' | 'auto';
const TONES: { value: Tone; label: string }[] = [
  { value: 'tough', label: 'Exigente' },
  { value: 'friend', label: 'Como un amigo' },
  { value: 'auto', label: 'Automático' },
];

export function GymSettingsScreen() {
  const settings = useGymSettings();
  const profile = useProfile();
  const look = useBuddyLook();
  if (settings.isLoading || profile.isLoading) {
    return (
      <Screen inSheet>
        <Loading label="Cargando" />
      </Screen>
    );
  }
  // Saving over settings that could not be read would lose them.
  if (settings.data === undefined) {
    return (
      <Screen inSheet>
        <ErrorNotice message={errorMessage(settings.error)} onRetry={() => void settings.refetch()} />
      </Screen>
    );
  }
  return <SettingsForm initial={settings.data ?? defaultGymSettings(profile.data, look.body)} />;
}

function SettingsForm({ initial }: { initial: GymSettings }) {
  const save = useSaveGymSettings();
  const [value, setValue] = useState(initial);
  const change = (patch: Partial<GymSettings>) => setValue((now) => ({ ...now, ...patch }));
  const fields = { value, onChange: change };
  const onSave = () =>
    save.mutate(value, {
      onSuccess: () => {
        haptics.success();
        if (router.canGoBack()) router.back();
      },
      onError: () => haptics.warning(),
    });
  return (
    <Screen
      inSheet
      footer={
        <View style={styles.footer}>
          {save.error ? <ErrorNotice message={errorMessage(save.error, 'No se pudo guardar. Inténtalo de nuevo.')} /> : null}
          <Button label="Guardar" size="lg" fullWidth loading={save.isPending} onPress={onSave} />
        </View>
      }>
      <Section title="Objetivo">
        <GoalChips {...fields} />
      </Section>
      <Section title="Dónde entrenas">
        <PlacePicker {...fields} />
      </Section>
      <EquipmentSection {...fields} />
      <Section title="Duración">
        <MinutesChips {...fields} />
      </Section>
      <FigureSection {...fields} />
      <Section title="Cómo te habla el coach">
        <Segmented<Tone>
          accessibilityLabel="Cómo te habla el coach"
          options={TONES}
          value={value.tone ?? 'auto'}
          onChange={(tone) => change({ tone: tone === 'auto' ? null : tone })}
        />
      </Section>
      <List>
        <SwitchRow title="Ir subiendo pesos" value={value.progress} onChange={(progress) => change({ progress })} />
      </List>
    </Screen>
  );
}

const styles = StyleSheet.create({ footer: { gap: space.sm } });
