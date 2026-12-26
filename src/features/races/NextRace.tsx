import { Pressable, StyleSheet, View } from 'react-native';

import { formatDayLong } from '@/domain/dates';
import { raceDistanceLabel } from '@/domain/labels';
import type { Phase } from '@/domain/periodization';
import type { Race } from '@/domain/types';
import { InfoButton, Text, haptics, radius, space, useTheme } from '@/ui';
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
    <View>
      {/* The press target lies behind and the content lets touches through, so the «i» is a button of its own. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[race.name, cd.spoken, data, partners, predicted ? `Previsión ${predicted}` : null].filter(Boolean).join('. ')}
        onPress={() => {
          haptics.tap();
          onPress();
        }}
        style={({ pressed }) => [StyleSheet.absoluteFill, styles.surface, { backgroundColor: pressed ? colors.surfacePressed : colors.surface }]}
      />
      <View pointerEvents="box-none" style={styles.block}>
        <View pointerEvents="none" style={styles.names}>
          <Text variant="title" numberOfLines={2} accessible={false}>
            {raceShortName(race.name)}
          </Text>
          <Text variant="caption" color="textMuted" accessible={false}>
            {data}
          </Text>
          {partners ? (
            <Text variant="bodyStrong" accessible={false}>
              {partners}
            </Text>
          ) : null}
        </View>
        <View pointerEvents="box-none" style={styles.figures}>
          <View pointerEvents="none" style={styles.days}>
            <Text variant="hero" accessible={false}>
              {cd.value}
            </Text>
            <Text variant="callout" color="textMuted" accessible={false}>
              {cd.unit}
            </Text>
          </View>
          {predicted ? (
            <View pointerEvents="box-none" style={styles.predicted}>
              <View pointerEvents="none">
                <Text variant="metricSmall" accessible={false}>
                  {predicted}
                </Text>
              </View>
              <View pointerEvents="box-none" style={styles.predictedLabel}>
                <View pointerEvents="none">
                  <Text variant="caption" color="textMuted" accessible={false}>
                    Previsión
                  </Text>
                </View>
                <InfoButton term="prediction" />
              </View>
            </View>
          ) : null}
        </View>
        {phase ? (
          <View pointerEvents="none">
            <PhaseTimeline phase={phase} phaseName={phaseName(phase)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { borderRadius: radius.xl, ...continuous },
  block: { padding: space.xl, gap: space.sm },
  names: { gap: space.sm },
  figures: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.lg, paddingVertical: space.sm },
  days: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  predicted: { alignItems: 'flex-end', marginLeft: 'auto' },
  predictedLabel: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
