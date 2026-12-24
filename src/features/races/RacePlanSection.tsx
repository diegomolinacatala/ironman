import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { racePlanHint } from '@/domain/racePlan';
import { Icon, List, ListRow, Section, Sheet, SportBadge, Text, haptics, useSheetTarget, useTheme } from '@/ui';

import { RacePlanDetail } from './RacePlanDetail';
import type { RacePlanView } from './racePlanModel';
import { planRows, type PlanRow } from './racePlanRows';

/** The sport disc of a leg; transitions and fueling keep a bare glyph in the same column. */
function RowGlyph({ row }: { row: PlanRow }) {
  const { colors } = useTheme();
  if (row.sport) return <SportBadge sport={row.sport} />;
  return (
    <View style={styles.glyph}>
      <Icon name={row.key === 'fuel' ? 'drop' : 'brick'} size={22} color={colors.textMuted} />
    </View>
  );
}

/** «Día de carrera»: each leg with distance, target and predicted time, then fueling; a tap opens the detail. */
export function RacePlanSection({ view }: { view: RacePlanView }) {
  const sheet = useSheetTarget<PlanRow>();
  const hint = racePlanHint(view.plan);
  return (
    <Section title="Día de carrera" style={styles.section}>
      <List inset={60}>
        {planRows(view.plan, view.prediction).map((row) => (
          <ListRow
            key={row.key}
            left={<RowGlyph row={row} />}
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
  glyph: { width: 32, alignItems: 'center' },
  pressed: { opacity: 0.6 },
});
