import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useSearchWeatherPlaces } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import { familiesFor, kmBetween, CITY_KM, MAX_RACE_CITIES, raceCities, tierFit, TIER_RULES, type RaceAthlete, type RaceFamily } from '@/domain/raceFit';
import type { Profile, RaceTier, WeatherPlace, WeatherPlaceOption } from '@/domain/types';
import { useNearby } from '@/features/races/useNearby';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { useProfileSave } from '@/features/settings/useProfileSave';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Chip, ErrorNotice, IconButton, List, ListRow, Loading, Screen, Section, Text, TextField, space } from '@/ui';

export default function RaceSettingsScreen() {
  const { athlete, isLoading } = useNearby(todayISO());
  return <ProfileGate>{(profile) => (isLoading || !athlete ? <Screen inSheet><Loading /></Screen> : <RaceSettings profile={profile} athlete={athlete} />)}</ProfileGate>;
}

const FAMILY_LABEL: Readonly<Record<RaceFamily, string>> = { run: 'Carrera', trail: 'Trail', swim: 'Travesías', bike: 'Bici', tri: 'Triatlón', du: 'Duatlón' };
/** Time enough to prepare anything: here only the distance counts, not the calendar. */
const NO_HURRY_WEEKS = 52;
const QUERY_MIN = 2;
const MAX_OPTIONS = 4;

/** Cerca de ti › Ciudades y distancias: more cities, the distances wanted and the notices. */
function RaceSettings({ profile, athlete }: { profile: Profile; athlete: RaceAthlete }) {
  const own = raceCities(profile.places, null, profile.weatherPlace);
  const [cities, setCities] = useState<WeatherPlace[]>(profile.racePrefs?.cities ?? []);
  const [tiers, setTiers] = useState(profile.racePrefs?.tiers ?? {});
  const [notices, setNotices] = useState(profile.notificationPrefs.raceOpenings !== false);
  const [name, setName] = useState('');
  const [options, setOptions] = useState<WeatherPlaceOption[] | null>(null);
  const search = useSearchWeatherPlaces();
  const { save, saving, error } = useProfileSave();
  const today = todayISO();
  const wants = (tier: RaceTier) => tierFit(tier, NO_HURRY_WEEKS, { ...athlete, prefs: { tiers } }, today) === 'fit';

  const add = ({ name: city, lat, lon }: WeatherPlaceOption) => {
    const next = { name: city.slice(0, 60), lat, lon };
    if (![...own, ...cities].some((c) => c.lat !== undefined && c.lon !== undefined && kmBetween(c, next) <= CITY_KM)) setCities((list) => [...list, next]);
    setName('');
    setOptions(null);
  };
  const find = async () => {
    const query = name.trim();
    if (query.length < QUERY_MIN || search.isPending) return;
    try {
      const found = await search.mutateAsync(query);
      if (found.length === 1 && found[0]) add(found[0]);
      else setOptions(found);
    } catch (err) {
      logger.info('city search failed', err);
    }
  };
  const onSave = () => save({ racePrefs: { cities, tiers }, notificationPrefs: { ...profile.notificationPrefs, raceOpenings: notices } }, { goBack: true });

  return (
    <KeyboardAvoider>
      <Screen
        inSheet
        footer={
          <View style={styles.footer}>
            {error ? <ErrorNotice message={error} /> : null}
            <Button label="Guardar" size="lg" fullWidth loading={saving} onPress={() => void onSave()} />
          </View>
        }>
        <List>
          <SwitchRow title="Avisos de inscripciones" value={notices} onChange={setNotices} />
        </List>
        <Section title="Ciudades">
          {own.length + cities.length > 0 ? (
            <List>
              {own.map((c) => (
                <ListRow key={c.name} title={c.name} onPress={() => router.push('/settings/places')} />
              ))}
              {cities.map((c) => (
                <ListRow
                  key={`${c.lat},${c.lon}`}
                  title={c.name}
                  right={<IconButton icon="close" accessibilityLabel={`Quitar ${c.name}`} onPress={() => setCities((list) => list.filter((x) => x !== c))} />}
                />
              ))}
            </List>
          ) : null}
          {cities.length < MAX_RACE_CITIES ? (
            <TextField
              label="Otra ciudad"
              value={name}
              onChangeText={(text) => {
                setName(text);
                setOptions(null);
              }}
              onSubmitEditing={() => void find()}
              onBlur={() => void find()}
              autoCapitalize="words"
              autoCorrect={false}
              returnKeyType="search"
              maxLength={60}
              error={search.error ? errorMessage(search.error, 'No se ha podido buscar.') : options?.length === 0 ? 'No encuentro esa ciudad.' : null}
            />
          ) : null}
          {options && options.length > 1 ? (
            <View style={styles.chips} accessibilityLabel="¿Cuál es?">
              {options.slice(0, MAX_OPTIONS).map((o) => (
                <Chip key={`${o.lat},${o.lon}`} label={o.detail ? `${o.name}, ${o.detail}` : o.name} onPress={() => add(o)} />
              ))}
            </View>
          ) : null}
        </Section>
        <Section title="Distancias">
          {familiesFor(profile.sports).map((family) => (
            <View key={family} style={styles.family}>
              <Text variant="caption" color="textMuted">
                {FAMILY_LABEL[family]}
              </Text>
              <View style={styles.chips}>
                {TIER_RULES.filter((r) => r.family === family).map((r) => (
                  <Chip key={r.tier} label={r.label} selected={wants(r.tier)} onPress={() => setTiers((t) => ({ ...t, [r.tier]: !wants(r.tier) }))} />
                ))}
              </View>
            </View>
          ))}
        </Section>
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  family: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
