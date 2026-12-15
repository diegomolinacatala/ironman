import { StyleSheet, View } from 'react-native';

import { levelLabel, sportLabel } from '@/domain/labels';
import { TRAINABLE_SPORTS, type AthleteLevel, type TrainableSport } from '@/domain/types';
import { Chip, Segmented, Text, space, useTheme } from '@/ui';

import { FormLabel } from './FormLabel';

import { toggleSport } from '../onboarding/onboardingModel';

const LEVELS: readonly AthleteLevel[] = ['beginner', 'intermediate', 'advanced'];

export interface SportsLevelPickerProps {
  sports: readonly TrainableSport[];
  level: AthleteLevel;
  onChangeSports: (sports: TrainableSport[]) => void;
  onChangeLevel: (level: AthleteLevel) => void;
}

/** Sport chips (multi-select, with their colour) + athlete level. */
export function SportsLevelPicker({ sports, level, onChangeSports, onChangeLevel }: SportsLevelPickerProps) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={styles.block}>
        <FormLabel>Deportes</FormLabel>
        <View style={styles.grid}>
          {TRAINABLE_SPORTS.map((sport) => (
            <Chip
              key={sport}
              label={sportLabel(sport)}
              icon={sport}
              color={theme.sport(sport).base}
              selected={sports.includes(sport)}
              onPress={() => onChangeSports(toggleSport(sports, sport))}
            />
          ))}
        </View>
        {sports.length === 0 ? (
          <Text variant="caption" color="danger">
            Elige al menos un deporte.
          </Text>
        ) : null}
      </View>
      <View style={styles.block}>
        <FormLabel>Nivel</FormLabel>
        <Segmented
          accessibilityLabel="Nivel"
          options={LEVELS.map((l) => ({ value: l, label: levelLabel(l) }))}
          value={level}
          onChange={onChangeLevel}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xl },
  block: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
