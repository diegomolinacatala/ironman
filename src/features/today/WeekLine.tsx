import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useSharedStreaks } from '@/data/queries';
import type { ISODate } from '@/domain/types';
import { Icon, List, ListRow, PRESS_OPACITY, Sheet, Text, haptics, space, useTheme } from '@/ui';

import { useWeekProgress } from './useWeekProgress';
import { streakText, weekLine, type WeekProgress } from './weekProgress';

/** «3 de 5 sesiones · 4 semanas seguidas» under the week strip; a tap opens «Tu semana». Ink only: no bar, ring or flame. */
export function WeekLine({ today }: { today: ISODate }) {
  const { colors } = useTheme();
  const progress = useWeekProgress(today);
  const [open, setOpen] = useState(false);
  const streaks = useSharedStreaks().data;
  const line = progress ? weekLine(progress, today, streaks) : null;
  if (!progress || !line) return null;
  return (
    <>
      <Pressable
        testID="week-line"
        accessibilityRole="button"
        accessibilityLabel={line.met ? `Semana cumplida. ${line.text}` : line.text}
        hitSlop={12}
        onPress={() => {
          haptics.tap();
          setOpen(true);
        }}
        style={({ pressed }) => [styles.line, pressed && { opacity: PRESS_OPACITY }]}>
        {line.met ? <Icon name="check" size={14} color={colors.text} /> : null}
        <Text variant="caption" color={line.met ? 'text' : 'textMuted'} style={styles.text}>
          {line.text}
        </Text>
      </Pressable>
      <WeekSheet progress={progress} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** First what never goes back to zero; last, how much makes this week count. */
function WeekSheet({ progress: p, visible, onClose }: { progress: WeekProgress; visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Tu semana">
      <List>
        {p.kept.of > 0 ? <ListRow title="Semanas cumplidas" value={`${p.kept.kept} de ${p.kept.of}`} /> : null}
        {streakText(p.streak) ? <ListRow title="Seguidas" value={String(p.streak)} /> : null}
        {p.mood === 'ok' && p.due > 0 ? <ListRow title="Para que cuente" value={`${p.target} de ${p.due}`} /> : null}
      </List>
      <Text variant="caption" color="textMuted">
        Una semana floja al mes no corta las seguidas. Estar de baja, tampoco.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, marginTop: -space.sm },
  text: { flexShrink: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
