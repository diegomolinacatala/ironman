import { StyleSheet, View } from 'react-native';

import { GEAR_LABELS } from '@/domain/places';
import type { PlaceGear, WeatherPlaceOption } from '@/domain/types';
import { Chip, Section, Text, TextField, space } from '@/ui';

import type { CityForm } from './placesModel';

const GEAR_ICONS = { roadBike: 'bike', trainer: 'bike', pool: 'swim', gym: 'strength', run: 'run' } as const;
const MAX_OPTIONS = 4;

export interface CityFieldProps {
  title: string;
  label: string;
  placeholder: string;
  city: CityForm;
  /** What the search found for the name (null = not searched since it changed). */
  options: readonly WeatherPlaceOption[] | null;
  gearKeys: readonly (keyof PlaceGear)[];
  onName: (name: string) => void;
  /** The name is finished: search it once (never while typing). */
  onDone: () => void;
  onPick: (option: WeatherPlaceOption) => void;
  onGear: (key: keyof PlaceGear) => void;
}

/** One city: its name (located for the forecast; same-name cities to choose from) and what the athlete can train there. */
export function CityField({ title, label, placeholder, city, options, gearKeys, onName, onDone, onPick, onGear }: CityFieldProps) {
  const named = city.name.trim().length > 0;
  return (
    <Section title={title}>
      <TextField
        label={label}
        placeholder={placeholder}
        value={city.name}
        onChangeText={onName}
        onBlur={onDone}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="done"
        maxLength={60}
        error={options?.length === 0 ? 'No encuentro esa ciudad. Sin ella no puedo mirar el tiempo.' : null}
      />
      {options && options.length > 1 ? (
        <View style={styles.chips} accessibilityLabel="¿Cuál es?">
          {options.slice(0, MAX_OPTIONS).map((o) => (
            <Chip key={`${o.lat},${o.lon}`} label={o.detail ? `${o.name}, ${o.detail}` : o.name} selected={city.at?.lat === o.lat && city.at.lon === o.lon} onPress={() => onPick(o)} />
          ))}
        </View>
      ) : null}
      {named ? (
        <View style={styles.gear}>
          <Text variant="caption" color="textMuted">
            Qué puedes entrenar aquí
          </Text>
          <View style={styles.chips} accessibilityLabel={`Qué puedes entrenar en ${city.name}`}>
            {gearKeys.map((key) => (
              <Chip key={key} label={GEAR_LABELS[key]} icon={GEAR_ICONS[key]} selected={city.gear[key] ?? true} onPress={() => onGear(key)} />
            ))}
          </View>
        </View>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  gear: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
