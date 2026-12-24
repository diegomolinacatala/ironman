import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { diffDays } from '@/domain/dates';
import type { ISODate, Race } from '@/domain/types';
import { raceShortName } from '@/features/races/raceModel';
import { RaceSign } from '@/features/races/RaceSign';
import { Icon, List, ListRow, Text, iconSize, space, useTheme } from '@/ui';

export interface RaceLineProps {
  race: Race | null;
  today: ISODate;
  /** Predicted finish, e.g. «5:01–5:29», when the thresholds allow it. */
  predicted?: string | null;
}

/** Big figure and the words after it: «168» «días para Valencia», «Hoy» «Valencia». */
export function raceSign(race: Pick<Race, 'name' | 'date'>, today: ISODate): { figure: string; rest: string } {
  const days = Math.max(0, diffDays(race.date, today));
  const place = raceShortName(race.name);
  if (days === 0) return { figure: 'Hoy', rest: place };
  return { figure: String(days), rest: `${days === 1 ? 'día' : 'días'} para ${place}` };
}

/** The race sign with the days left and the predicted time. Opens Carreras. */
export function RaceLine({ race, today, predicted = null }: RaceLineProps) {
  const { colors } = useTheme();
  if (!race) {
    return (
      <List>
        <ListRow title="Añade una carrera" icon="flag" onPress={() => router.push('/races/edit')} />
      </List>
    );
  }
  const { figure, rest } = raceSign(race, today);
  const forecast = predicted ? `Previsión ${predicted}` : null;
  return (
    <RaceSign onPress={() => router.push('/races')} accessibilityLabel={[`${figure} ${rest}`, forecast].filter(Boolean).join('. ')}>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text variant="hero" color="onAccent">
            {figure}
          </Text>
          <Text variant="title" color="onAccent" numberOfLines={2}>
            {rest}
          </Text>
          {forecast ? (
            <Text variant="callout" color="onAccent" style={styles.numbers}>
              {forecast}
            </Text>
          ) : null}
        </View>
        <Icon name="chevronRight" size={iconSize.sm} color={colors.onAccent} />
      </View>
    </RaceSign>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  text: { flex: 1 },
  numbers: { fontVariant: ['tabular-nums'] },
});
