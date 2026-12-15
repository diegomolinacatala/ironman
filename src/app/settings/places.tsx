import { useState } from 'react';
import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { GEAR_KEYS, GEAR_LABELS } from '@/domain/places';
import type { PlaceGear, Profile } from '@/domain/types';
import { placesForm, placesFormError, placesPatch, toggleGear, type PlacesForm } from '@/features/places/placesModel';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { useProfileSave } from '@/features/settings/useProfileSave';
import { WeatherPlaceSettings } from '@/features/weather/WeatherPlaceSettings';
import { Button, Chip, ErrorNotice, List, Screen, Section, TextField, space } from '@/ui';

export default function PlacesScreen() {
  return <ProfileGate>{(profile) => <PlacesEditor profile={profile} />}</ProfileGate>;
}

const GEAR_ICONS = { roadBike: 'bike', trainer: 'bike', pool: 'swim', gym: 'strength' } as const;

function GearChips({ gear, onToggle, place }: { gear: PlaceGear; onToggle: (key: keyof PlaceGear) => void; place: string }) {
  return (
    <View style={styles.chips} accessibilityLabel={`Material en ${place}`}>
      {GEAR_KEYS.map((key) => (
        <Chip key={key} label={GEAR_LABELS[key]} icon={GEAR_ICONS[key]} selected={gear[key]} onPress={() => onToggle(key)} />
      ))}
    </View>
  );
}

/** Tú › Sitios y tiempo: your cities with what you have in each, and the city for the forecast. */
function PlacesEditor({ profile }: { profile: Profile }) {
  const [form, setForm] = useState<PlacesForm>(() => placesForm(profile));
  const [problem, setProblem] = useState<string | null>(null);
  const { save, saving, error } = useProfileSave();
  const set = (patch: Partial<PlacesForm>) => {
    setProblem(null);
    setForm((f) => ({ ...f, ...patch }));
  };
  const onSave = () => {
    const issue = placesFormError(form);
    if (issue) {
      setProblem(issue);
      return;
    }
    void save(placesPatch(form, profile.weekQuestions), { goBack: true });
  };
  const shown = problem ?? error;
  return (
    <KeyboardAvoider>
      <Screen
        inSheet
        footer={
          <View style={styles.footer}>
            {shown ? <ErrorNotice message={shown} /> : null}
            <Button label="Guardar" size="lg" fullWidth loading={saving} onPress={onSave} />
          </View>
        }>
        <Stack.Screen options={{ title: 'Sitios y tiempo' }} />
        <Section title="Ciudad principal">
          <TextField label="Ciudad" placeholder="Valencia" value={form.homeName} onChangeText={(homeName) => set({ homeName })} maxLength={60} />
          <GearChips gear={form.homeGear} place={form.homeName || 'tu ciudad'} onToggle={(k) => set({ homeGear: toggleGear(form.homeGear, k) })} />
        </Section>
        <Section title="Otra ciudad">
          <TextField label="Ciudad (opcional)" placeholder="Castellón" value={form.awayName} onChangeText={(awayName) => set({ awayName })} maxLength={60} />
          {form.awayName.trim() ? (
            <GearChips gear={form.awayGear} place={form.awayName} onToggle={(k) => set({ awayGear: toggleGear(form.awayGear, k) })} />
          ) : null}
        </Section>
        <List>
          <SwitchRow title="Preguntas de la semana" subtitle="Domingo y miércoles" value={form.questions} onChange={(questions) => set({ questions })} />
        </List>
        <Section title="Tiempo">
          <WeatherPlaceSettings />
        </Section>
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
