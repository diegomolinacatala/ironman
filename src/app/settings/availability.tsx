import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isAutoAvailability, normalWeekHours } from '@/domain/availability';
import { todayISO } from '@/domain/dates';
import { nextRace } from '@/domain/periodization';
import type { Availability, Profile } from '@/domain/types';
import { useRaces } from '@/data/queries';
import { AvailabilityEditor } from '@/features/settings/AvailabilityEditor';
import { formatHours, normalizeAvailability, setAvailabilityMode } from '@/features/settings/availabilityModel';
import { DayMaxEditor } from '@/features/settings/DayMaxEditor';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { useProfileSave } from '@/features/settings/useProfileSave';
import { Button, ErrorNotice, List, Screen, Section, space } from '@/ui';

export default function AvailabilitySettingsScreen() {
  return <ProfileGate>{(profile) => <AvailabilityForm profile={profile} />}</ProfileGate>;
}

/** Hours of a normal load week automatic mode aims for (level × next race distance, with the days and the aim of «Sobre ti»). */
function useAutoHours(profile: Profile): number {
  const races = useRaces();
  const race = nextRace(races.data ?? [], todayISO());
  return normalWeekHours({ ...profile.availability, mode: 'auto' }, profile.level, race?.distance ?? null, profile.athleteContext);
}

function AvailabilityForm({ profile }: { profile: Profile }) {
  const [value, setValue] = useState<Availability>(() => normalizeAvailability(profile.availability));
  // The manual setup while Automático is on, so a stray tap on the switch does not lose it.
  const [manualDraft, setManualDraft] = useState<Availability | null>(null);
  const { save, saving, error } = useProfileSave();
  const autoHours = useAutoHours(profile);
  const auto = isAutoAvailability(value);
  return (
    <Screen
      inSheet
      contentStyle={error ? styles.roomForError : undefined}
      footer={
        // The error sits next to the pinned button: the end of the editor may be off-screen.
        <View style={styles.footer} testID="availability-footer">
          {error ? <ErrorNotice message={error} /> : null}
          <Button
            label="Guardar"
            size="lg"
            fullWidth
            loading={saving}
            onPress={() => void save({ availability: value }, { goBack: true })}
          />
        </View>
      }>
      <Stack.Screen options={{ title: 'Horarios' }} />
      <List>
        <SwitchRow
          title="Automático"
          subtitle={auto ? `Hasta ${formatHours(autoHours)} por semana` : undefined}
          value={auto}
          onChange={(on) => {
            if (on) setManualDraft(auto ? null : value);
            setValue(!on && manualDraft ? { ...manualDraft, dayMaxMin: value.dayMaxMin } : setAvailabilityMode(value, on ? 'auto' : 'manual', autoHours));
          }}
        />
      </List>
      <DayMaxEditor value={value.dayMaxMin} onChange={(dayMaxMin) => setValue({ ...value, dayMaxMin })} />
      {auto ? null : (
        <Section title="Tu semana tipo">
          <AvailabilityEditor value={value} onChange={setValue} />
        </Section>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  // The footer grows with the error: keep the end of the editor scrollable above it.
  roomForError: { paddingBottom: 200 },
});
