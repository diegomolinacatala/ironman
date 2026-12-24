import DateTimePicker from '@react-native-community/datetimepicker';
import { Platform, StyleSheet, View } from 'react-native';

import { formatDayLong, parseISODate, toISODate } from '@/domain/dates';
import type { ISODate } from '@/domain/types';
import { TypedDateField } from '@/features/workouts/DateField';
import { Text, fonts, radius, space, useTheme } from '@/ui';

export interface RaceDateFieldProps {
  value: ISODate;
  onChange: (date: ISODate) => void;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** iOS: native compact date picker. Web/other: typed. */
export function RaceDateField({ value, onChange }: RaceDateFieldProps) {
  const { colors, isDark } = useTheme();
  const valid = DATE_RE.test(value);

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.field}>
        <Text variant="caption" color="textMuted" style={styles.label}>
          Fecha
        </Text>
        <View style={[styles.box, { backgroundColor: colors.surface }]}>
          <Text variant="body" style={styles.flex} numberOfLines={1}>
            {valid ? formatDayLong(value) : 'Elige fecha'}
          </Text>
          <DateTimePicker
            value={valid ? parseISODate(value) : new Date()}
            mode="date"
            display="compact"
            locale="es-ES"
            themeVariant={isDark ? 'dark' : 'light'}
            accentColor={colors.accentInk}
            onValueChange={(_event, date) => onChange(toISODate(date))}
            accessibilityLabel="Fecha de la carrera"
          />
        </View>
      </View>
    );
  }

  // Text it cannot read reaches the form, which refuses to save it: the old date must not go in its place.
  return <TypedDateField label="Fecha" value={value} onChange={onChange} guess="next" keepUnreadable accessibilityLabel="Fecha de la carrera" />;
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  label: { fontFamily: fonts.bodySemibold },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  flex: { flex: 1 },
});
