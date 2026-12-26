import { useState } from 'react';
import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useSearchWeatherPlaces } from '@/data/queries';
import { gearKeysFor } from '@/domain/places';
import type { Profile, WeatherPlaceOption } from '@/domain/types';
import { CityField } from '@/features/places/CityField';
import { placesForm, placesFormError, placesPatch, toggleGear, type CityForm, type PlacesForm } from '@/features/places/placesModel';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { useProfileSave } from '@/features/settings/useProfileSave';
import { WeatherCredit } from '@/features/weather/WeatherCredit';
import { logger } from '@/lib/logger';
import { Button, ErrorNotice, List, Screen, Text, space } from '@/ui';

export default function PlacesScreen() {
  return <ProfileGate>{(profile) => <PlacesEditor profile={profile} />}</ProfileGate>;
}

type Key = 'home' | 'away';
const QUERY_MIN = 2;

/** Tú › Sitios y tiempo: your cities with what you can train in each (the weather follows them), and the two questions. */
function PlacesEditor({ profile }: { profile: Profile }) {
  const { mode } = useAuth();
  const [form, setForm] = useState<PlacesForm>(() => placesForm(profile));
  const [options, setOptions] = useState<Record<Key, WeatherPlaceOption[] | null>>({ home: null, away: null });
  const [problem, setProblem] = useState<string | null>(null);
  const search = useSearchWeatherPlaces();
  const { save, saving, error } = useProfileSave();
  const setCity = (key: Key, patch: Partial<CityForm>) => {
    setProblem(null);
    setForm((f) => ({ ...f, [key]: { ...f[key], ...patch } }));
  };
  const rename = (key: Key, name: string) => {
    setOptions((o) => ({ ...o, [key]: null }));
    setCity(key, { name, at: null });
  };
  /** Finds the city and takes the first result; null = nothing to look for, or the search failed (the app tries later). */
  const locate = async (key: Key): Promise<WeatherPlaceOption[] | null> => {
    const name = form[key].name.trim();
    if (form[key].at || name.length < QUERY_MIN) return null;
    if (options[key]) return options[key];
    try {
      const found = await search.mutateAsync(name);
      setForm((f) => (f[key].name.trim() === name && !f[key].at ? { ...f, [key]: { ...f[key], at: found[0] ? { lat: found[0].lat, lon: found[0].lon } : null } } : f));
      setOptions((o) => ({ ...o, [key]: found }));
      return found;
    } catch (err) {
      logger.info('city search failed', err);
      return null;
    }
  };
  const onSave = async () => {
    const issue = placesFormError(form);
    if (issue) return setProblem(issue);
    let next = form;
    for (const key of ['home', 'away'] as const) {
      const seen = options[key] !== null;
      const found = await locate(key);
      // Not found and not told yet: the field says so; «Guardar» again keeps it without weather.
      if (found?.length === 0 && !seen) return undefined;
      if (found?.[0] && !next[key].at) next = { ...next, [key]: { ...next[key], at: { lat: found[0].lat, lon: found[0].lon } } };
    }
    return void save(placesPatch(next, profile), { goBack: true });
  };
  const shown = problem ?? error;
  const gearKeys = gearKeysFor(profile.sports);
  const field = (key: Key) => ({
    city: form[key],
    options: options[key],
    gearKeys,
    onName: (name: string) => rename(key, name),
    onDone: () => void locate(key),
    onPick: (o: WeatherPlaceOption) => setCity(key, { at: { lat: o.lat, lon: o.lon } }),
    onGear: (gear: Parameters<typeof toggleGear>[1]) => setCity(key, { gear: toggleGear(form[key].gear, gear) }),
  });
  return (
    <KeyboardAvoider>
      <Screen
        inSheet
        footer={
          <View style={styles.footer}>
            {shown ? <ErrorNotice message={shown} /> : null}
            <Button label="Guardar" size="lg" fullWidth loading={saving || search.isPending} onPress={() => void onSave()} />
          </View>
        }>
        <Stack.Screen options={{ title: 'Sitios y tiempo' }} />
        <CityField title="Ciudad principal" label="Ciudad" placeholder="Valencia" {...field('home')} />
        <CityField title="Otra ciudad" label="Ciudad (opcional)" placeholder="Castellón" {...field('away')} />
        <List>
          <SwitchRow title="Pregunta del domingo" subtitle="Cómo viene la semana" value={form.sunday} onChange={(sunday) => setForm((f) => ({ ...f, sunday }))} />
          {form.away.name.trim() ? (
            <SwitchRow title="Pregunta del miércoles" subtitle="Dónde pasas el finde" value={form.wednesday} onChange={(wednesday) => setForm((f) => ({ ...f, wednesday }))} />
          ) : null}
        </List>
        <View style={styles.credits}>
          <Text variant="caption" color="textMuted">
            {mode === 'demo' ? 'En el modo demo las ciudades y el tiempo son de ejemplo.' : 'El tiempo sale de la ciudad, nunca de tu ubicación. Búsqueda de ciudades: © colaboradores de OpenStreetMap.'}
          </Text>
          {mode === 'demo' ? null : <WeatherCredit source="met_norway" />}
        </View>
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  credits: { gap: space.xs },
});
