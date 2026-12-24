import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useSearchWeatherPlaces } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import { familiesFor, kmBetween, CITY_KM, MAX_RACE_CITIES, raceCities, tierFit, TIER_RULES, type RaceAthlete, type RaceFamily } from '@/domain/raceFit';
import type { Profile, RacePrefs, RaceTier, WeatherPlace, WeatherPlaceOption } from '@/domain/types';
import { useNearby } from '@/features/races/useNearby';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { useProfileSave } from '@/features/settings/useProfileSave';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Chip, ErrorNotice, IconButton, InfoButton, List, ListRow, Loading, Row, Screen, Section, Text, TextField, space } from '@/ui';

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
  // Only what is changed here is saved: a «Sí» or «No» given meanwhile in a notice stays.
  const [changed, setChanged] = useState<RacePrefs['tiers']>({});
  const [notices, setNotices] = useState<boolean | null>(null);
  const tiers = { ...profile.racePrefs?.tiers, ...changed };
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [options, setOptions] = useState<WeatherPlaceOption[] | null>(null);
  const search = useSearchWeatherPlaces();
  // Leaving the field and pressing «Guardar» ask for the same search.
  const pending = useRef<Promise<WeatherPlaceOption[]> | null>(null);
  const { save, saving, error } = useProfileSave();
  const today = todayISO();
  const wants = (tier: RaceTier) => tierFit(tier, NO_HURRY_WEEKS, { ...athlete, prefs: { tiers } }, today) === 'fit';

  const add = ({ name: city, lat, lon }: WeatherPlaceOption): WeatherPlace[] => {
    const place = { name: city.slice(0, 60), lat, lon };
    const next = [...own, ...cities].some((c) => kmBetween(c, place) <= CITY_KM) ? cities : [...cities, place];
    setCities(next);
    setName('');
    setOptions(null);
    setProblem(null);
    return next;
  };
  /** The cities once the written one is found; null = it is still to be chosen, or was not found. */
  const find = async (): Promise<WeatherPlace[] | null> => {
    const query = name.trim();
    if (query.length < QUERY_MIN) return cities;
    // Searched already (leaving the field) and waiting for a choice.
    if (options) return null;
    try {
      pending.current ??= search.mutateAsync(query);
      const found = await pending.current;
      if (found.length === 1 && found[0]) return add(found[0]);
      setOptions(found);
    } catch (err) {
      logger.info('city search failed', err);
    } finally {
      pending.current = null;
    }
    return null;
  };
  const onSave = async () => {
    setProblem(null);
    const all = await find();
    // Said next to «Guardar»: the field may be out of sight.
    if (!all) return setProblem('Elige la ciudad o borra el texto.');
    await save({ racePrefs: { cities: all, tiers }, ...(notices === null ? {} : { notificationPrefs: { ...profile.notificationPrefs, raceOpenings: notices } }) }, { goBack: true });
  };

  return (
    <KeyboardAvoider>
      <Screen
        inSheet
        footer={
          <View style={styles.footer}>
            {(problem ?? error) ? <ErrorNotice message={problem ?? error ?? ''} /> : null}
            <Button label="Guardar" size="lg" fullWidth loading={saving || search.isPending} onPress={() => void onSave()} />
          </View>
        }>
        <List>
          <SwitchRow title="Avisos de inscripciones" value={notices ?? profile.notificationPrefs.raceOpenings !== false} onChange={setNotices} />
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
              label={own.length + cities.length > 0 ? 'Otra ciudad' : 'Ciudad'}
              value={name}
              onChangeText={(text) => {
                setName(text);
                setOptions(null);
                setProblem(null);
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
          <Text variant="caption" color="textMuted">
            Búsqueda de ciudades: © colaboradores de OpenStreetMap.
          </Text>
        </Section>
        <Section title="Distancias">
          {familiesFor(profile.sports).map((family) => (
            <View key={family} style={styles.family}>
              <Row gap="xs">
                <Text variant="caption" color="textMuted">
                  {FAMILY_LABEL[family]}
                </Text>
                {family === 'tri' ? <InfoButton term="raceDistances" /> : null}
              </Row>
              <View style={styles.chips}>
                {TIER_RULES.filter((r) => r.family === family).map((r) => (
                  <Chip key={r.tier} label={r.label} accessibilityLabel={`${FAMILY_LABEL[family]}, ${r.label}`} selected={wants(r.tier)} onPress={() => setChanged((t) => ({ ...t, [r.tier]: !wants(r.tier) }))} />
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
