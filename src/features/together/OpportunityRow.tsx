import { Pressable, StyleSheet, View } from 'react-native';

import { formatDayLabel, formatDuration } from '@/domain/dates';
import type { ISODate } from '@/domain/types';
import { Button, Icon, Text, space, sportIcon, useTheme } from '@/ui';

import type { Opportunity } from './types';

export interface OpportunityRowProps {
  opportunity: Opportunity;
  today: ISODate;
  onPropose: () => void;
}

/** One shared chance to train together: sport glyph, title, day and time, «Proponer» at the right. */
export function OpportunityRow({ opportunity, today, onPropose }: OpportunityRowProps) {
  const { sport } = useTheme();
  const meta = [
    formatDayLabel(opportunity.date, today),
    opportunity.start,
    opportunity.durationMin > 0 ? formatDuration(opportunity.durationMin) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${opportunity.title}, ${meta}. ${opportunity.reason}`} onPress={onPropose} style={styles.main}>
        <Icon name={sportIcon(opportunity.sport)} size={22} color={sport(opportunity.sport).base} />
        <View style={styles.text}>
          <Text variant="body" numberOfLines={1}>
            {opportunity.title}
          </Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {meta}
          </Text>
        </View>
      </Pressable>
      <Button label="Proponer" variant="secondary" size="sm" onPress={onPropose} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingVertical: space.sm, paddingHorizontal: space.lg },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  text: { flex: 1, gap: 1 },
});
