import { StyleSheet, View } from 'react-native';

import { formatDuration } from '@/domain/dates';
import { fuelingHint } from '@/domain/fueling';
import type { TermId } from '@/domain/glossary';
import { intensityLabel } from '@/domain/labels';
import type { Workout } from '@/domain/types';
import { InfoButton, List, ListRow, Sheet, Text, fonts, sportIcon, space, useSheetTarget, useTheme } from '@/ui';

function TipLine({ label, text, info }: { label: string; text: string; info?: TermId }) {
  return (
    <View style={styles.tipLine}>
      <Text variant="caption" color="textMuted" style={styles.tipLabel}>
        {label}
      </Text>
      <Text variant="callout" style={styles.flex}>
        {text}
      </Text>
      {info ? (
        <View style={styles.tipInfo}>
          <InfoButton term={info} />
        </View>
      ) : null}
    </View>
  );
}

export function hintOf(workout: Workout) {
  return fuelingHint({ sport: workout.sport, durationMin: workout.durationMin, intensity: workout.intensity });
}

/** The day's sessions as rows with their carbs per hour; a tap opens before, during and after. */
export function FuelingTips({ workouts }: { workouts: readonly Workout[] }) {
  const { sport } = useTheme();
  const sheet = useSheetTarget<Workout>();
  const hint = sheet.value ? hintOf(sheet.value) : null;
  return (
    <>
      <List>
        {workouts.map((w) => {
          const carbs = hintOf(w).carbsPerHour;
          return (
            <ListRow
              key={w.id}
              icon={sportIcon(w.sport)}
              iconColor={sport(w.sport).base}
              title={w.title}
              subtitle={`${formatDuration(w.durationMin)} · ${intensityLabel(w.intensity)}`}
              value={carbs != null && carbs > 0 ? `${carbs} g/h` : 'Agua'}
              onPress={() => sheet.open(w)}
            />
          );
        })}
      </List>
      <Sheet visible={sheet.visible} onClose={sheet.close} title={sheet.value?.title ?? ''}>
        {hint ? (
          <View style={styles.tips}>
            <TipLine label="Antes" text={hint.before} />
            {hint.during ? <TipLine label="Durante" text={hint.during} info={/\bsodio\b/.test(hint.during) ? 'sodium' : undefined} /> : null}
            <TipLine label="Después" text={hint.after} />
            <Text variant="caption" color="textMuted">
              Orientación general, no es consejo médico.
            </Text>
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  tips: { gap: space.md },
  tipLine: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  tipLabel: { width: 62, paddingTop: 2, fontFamily: fonts.bodySemibold },
  // The word it explains comes in the last lines of the text.
  tipInfo: { alignSelf: 'flex-end' },
  flex: { flex: 1 },
});
