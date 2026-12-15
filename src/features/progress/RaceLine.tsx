import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { diffDays } from '@/domain/dates';
import type { ISODate, Race } from '@/domain/types';
import { raceShortName } from '@/features/races/raceModel';
import { Icon, Text, haptics, space, useTheme } from '@/ui';

export interface RaceLineProps {
  race: Race | null;
  today: ISODate;
  /** Predicted finish, e.g. «5:01–5:29», when the thresholds allow it. */
  predicted?: string | null;
}

/** «168 días para Valencia» and the predicted time, or «Añade una carrera». Opens Carreras. */
export function RaceLine({ race, today, predicted = null }: RaceLineProps) {
  const { colors } = useTheme();
  const days = race ? diffDays(race.date, today) : null;
  const when = days == null ? null : days === 0 ? 'Hoy' : days === 1 ? '1 día' : `${days} días`;
  const title = race ? (days === 0 ? raceShortName(race.name) : `${when} para ${raceShortName(race.name)}`) : 'Añade una carrera';
  const spoken = [title, predicted ? `Previsión ${predicted}` : null].filter(Boolean).join('. ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      onPress={() => {
        haptics.tap();
        router.push(race ? '/races' : '/races/edit');
      }}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        {predicted ? (
          <Text variant="callout" color="textMuted" style={styles.numbers}>
            {`Previsión ${predicted}`}
          </Text>
        ) : null}
      </View>
      <Icon name={race ? 'chevronRight' : 'add'} size={race ? 14 : 18} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  pressed: { opacity: 0.6 },
  text: { flex: 1, gap: space.xxs },
  numbers: { fontVariant: ['tabular-nums'] },
});
