import { StyleSheet, View } from 'react-native';

import { formatDayLong } from '@/domain/dates';
import { raceDistanceLabel } from '@/domain/labels';
import type { Phase } from '@/domain/periodization';
import type { Race } from '@/domain/types';
import { Text, space } from '@/ui';

import { PhaseTimeline } from './PhaseTimeline';
import { countdown, phaseName, raceShortName } from './raceModel';
import { RaceSign } from './RaceSign';

export interface NextRaceProps {
  race: Race;
  today: string;
  phase: Phase | null;
  predicted: string | null;
  onPress: () => void;
}

/** The next race as the race sign: name, days left, date and distance, predicted time and the season phase as one thin bar. */
export function NextRace({ race, today, phase, predicted, onPress }: NextRaceProps) {
  const cd = countdown(race.date, today);
  const data = `${formatDayLong(race.date)} · ${raceDistanceLabel(race.distance)}`;
  return (
    <RaceSign onPress={onPress} accessibilityLabel={[race.name, cd.spoken, data, predicted ? `Previsión ${predicted}` : null].filter(Boolean).join('. ')}>
      <Text variant="title" color="onAccent" numberOfLines={2}>
        {raceShortName(race.name)}
      </Text>
      <Text variant="caption" color="onAccent">
        {data}
      </Text>
      <View style={styles.figures}>
        <View style={styles.days}>
          <Text variant="hero" color="onAccent">
            {cd.value}
          </Text>
          <Text variant="callout" color="onAccent">
            {cd.unit}
          </Text>
        </View>
        {predicted ? (
          <View style={styles.predicted}>
            <Text variant="metricSmall" color="onAccent">
              {predicted}
            </Text>
            <Text variant="caption" color="onAccent">
              Previsión
            </Text>
          </View>
        ) : null}
      </View>
      {phase ? <PhaseTimeline phase={phase} phaseName={phaseName(phase)} /> : null}
    </RaceSign>
  );
}

const styles = StyleSheet.create({
  figures: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.lg, paddingVertical: space.sm },
  days: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  predicted: { alignItems: 'flex-end' },
});
