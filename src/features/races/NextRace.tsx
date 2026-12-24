import { Pressable, StyleSheet, View } from 'react-native';

import { formatDayLong } from '@/domain/dates';
import { raceDistanceLabel } from '@/domain/labels';
import type { Phase } from '@/domain/periodization';
import type { Race } from '@/domain/types';
import { InfoCorner, Text, haptics, iconSize, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

import { PhaseTimeline } from './PhaseTimeline';
import { countdown, phaseName, raceShortName } from './raceModel';

export interface NextRaceProps {
  race: Race;
  today: string;
  phase: Phase | null;
  predicted: string | null;
  /** «Con Nico»: friends who also run it. */
  partners?: string | null;
  onPress: () => void;
}

/** The next race, big: name, days left, date and distance, predicted time and the season phase as one thin bar. */
export function NextRace({ race, today, phase, predicted, partners = null, onPress }: NextRaceProps) {
  const { colors } = useTheme();
  const cd = countdown(race.date, today);
  const data = `${formatDayLong(race.date)} · ${raceDistanceLabel(race.distance)}`;
  return (
    <InfoCorner term={predicted ? 'prediction' : undefined} top={space.xl + 6} right={space.xl}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[race.name, cd.spoken, data, partners, predicted ? `Previsión ${predicted}` : null].filter(Boolean).join('. ')}
        onPress={() => {
          haptics.tap();
          onPress();
        }}
        style={({ pressed }) => [styles.block, { backgroundColor: pressed ? colors.surfacePressed : colors.surface }]}>
        <Text variant="title" numberOfLines={2} style={predicted ? styles.titleInfo : undefined}>
          {raceShortName(race.name)}
        </Text>
        <Text variant="caption" color="textMuted">
          {data}
        </Text>
        {partners ? <Text variant="bodyStrong">{partners}</Text> : null}
        <View style={styles.figures}>
          <View style={styles.days}>
            <Text variant="hero">{cd.value}</Text>
            <Text variant="callout" color="textMuted">
              {cd.unit}
            </Text>
          </View>
          {predicted ? (
            <View style={styles.predicted}>
              <Text variant="metricSmall">{predicted}</Text>
              <Text variant="caption" color="textMuted">
                Previsión
              </Text>
            </View>
          ) : null}
        </View>
        {phase ? <PhaseTimeline phase={phase} phaseName={phaseName(phase)} /> : null}
      </Pressable>
    </InfoCorner>
  );
}

const styles = StyleSheet.create({
  block: { borderRadius: radius.xl, ...continuous, padding: space.xl, gap: space.sm },
  titleInfo: { paddingRight: iconSize.sm + space.sm },
  figures: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.lg, paddingVertical: space.sm },
  days: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  predicted: { alignItems: 'flex-end' },
});
