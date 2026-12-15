import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatDayLong } from '@/domain/dates';
import { raceDistanceLabel } from '@/domain/labels';
import type { SeasonOverview } from '@/domain/season';
import type { ISODate } from '@/domain/types';
import { Button, Text, space } from '@/ui';

import { ADD_RACE_FROM_PLAN_HREF } from './links';
import { capitalize, raceCountdown } from './seasonModel';

/** Race and days on top of Temporada, or the way to add a race. */
export function SeasonRace({ season, today }: { season: SeasonOverview; today: ISODate }) {
  const race = season.targetRace;
  if (!race) {
    return (
      <View style={styles.root}>
        <Text variant="title">Sin carrera a la vista</Text>
        <View style={styles.action}>
          <Button label="Añadir carrera" variant="secondary" onPress={() => router.push(ADD_RACE_FROM_PLAN_HREF)} />
        </View>
      </View>
    );
  }
  const cd = raceCountdown(race.date, today);
  const label = raceDistanceLabel(race.distance);
  const day = capitalize(formatDayLong(race.date));
  const when = race.name.includes(label) ? day : `${day} · ${label}`;
  return (
    <View accessible accessibilityLabel={`${cd.spoken} para ${race.name}. ${when}.`} style={styles.root}>
      <View style={styles.baseline}>
        <Text variant="hero">{cd.value}</Text>
        <Text variant="title" color="textMuted">
          {cd.unit}
        </Text>
      </View>
      <Text variant="heading">{race.name}</Text>
      <Text variant="caption" color="textMuted">
        {when}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xxs },
  baseline: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  action: { marginTop: space.sm, flexDirection: 'row' },
});
