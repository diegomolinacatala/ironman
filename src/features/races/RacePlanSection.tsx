import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { racePlanHint } from '@/domain/racePlan';
import { FuelIcon } from '@/features/workouts/FuelIcon';
import { List, ListRow, Section, Sheet, Text, haptics, sportIcon, useSheetTarget, useTheme } from '@/ui';

import { RacePlanDetail } from './RacePlanDetail';
import type { RacePlanView } from './racePlanModel';
import { planRows, type PlanRow } from './racePlanRows';

/** «Día de carrera»: each leg with distance, target and predicted time, then fueling; a tap opens the detail. */
export function RacePlanSection({ view }: { view: RacePlanView }) {
  const { colors, sport } = useTheme();
  const sheet = useSheetTarget<PlanRow>();
  const hint = racePlanHint(view.plan);
  return (
    <Section title="Día de carrera" style={styles.section}>
      <List inset={54}>
        {planRows(view.plan, view.prediction).map((row) => (
          <ListRow
            key={row.key}
            icon={row.sport ? sportIcon(row.sport) : 'brick'}
            left={row.key === 'fuel' ? <FuelIcon name="meal" size={22} color={colors.textMuted} /> : undefined}
            iconColor={row.sport ? sport(row.sport).base : colors.textMuted}
            title={row.title}
            subtitle={row.subtitle}
            value={row.value ?? undefined}
            onPress={() => sheet.open(row)}
          />
        ))}
      </List>
      {hint ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptics.tap();
            router.push('/settings/profile');
          }}
          style={({ pressed }) => pressed && styles.pressed}>
          <Text variant="caption" color="accentInk">
            {hint}
          </Text>
        </Pressable>
      ) : null}
      <Sheet visible={sheet.visible} onClose={sheet.close} title={sheet.value?.title ?? ''}>
        {sheet.value ? <RacePlanDetail detail={sheet.value.detail} /> : null}
      </Sheet>
    </Section>
  );
}

const styles = StyleSheet.create({
  section: {},
  pressed: { opacity: 0.6 },
});
