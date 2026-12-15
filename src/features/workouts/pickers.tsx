import { ScrollView, StyleSheet, View } from 'react-native';

import { intensityLabel, sportLabel } from '@/domain/labels';
import { INTENSITIES, SPORTS, type Intensity, type Sport } from '@/domain/types';
import { Chip, intensityColor, space, sportIcon, useTheme } from '@/ui';

export function SportPicker({ value, onChange }: { value: Sport; onChange: (s: Sport) => void }) {
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.sportRow}
      accessibilityRole="radiogroup"
      accessibilityLabel="Deporte">
      {SPORTS.map((sport) => (
        <Chip key={sport} label={sportLabel(sport)} icon={sportIcon(sport)} color={theme.sport(sport).base} selected={sport === value} onPress={() => onChange(sport)} />
      ))}
    </ScrollView>
  );
}

export function IntensityPicker({ value, onChange }: { value: Intensity; onChange: (i: Intensity) => void }) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Intensidad">
      {INTENSITIES.map((i) => (
        <Chip key={i} label={intensityLabel(i)} selected={i === value} color={intensityColor[i]} onPress={() => onChange(i)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sportRow: { gap: space.sm, paddingVertical: 2 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
