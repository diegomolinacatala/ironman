import { StyleSheet, View } from 'react-native';

import { formatDayLabel, formatDuration } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { ISODate, JointSession } from '@/domain/types';
import { Icon, Lanes, Text, radius, space, sportIcon, useTheme } from '@/ui';

import { sessionStatusCopy, sessionTimeLabel } from './jointModel';

/** Quedada hero: `sport.fill` with the lanes on it, ink content. Sport and day, title in `display`, length and place. */
export function JointHero({ session, today }: { session: JointSession; today: ISODate }) {
  const { colors, sport } = useTheme();
  const tones = sport(session.sport);
  const status = session.status === 'confirmed' ? null : sessionStatusCopy(session.status).label;
  const top = [sportLabel(session.sport), formatDayLabel(session.date, today), session.startTime].filter(Boolean).join(' · ');
  const line = [
    session.startTime ? null : sessionTimeLabel(session),
    formatDuration(session.durationMin),
    session.location,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.hero, { backgroundColor: tones.fill }]} accessible accessibilityLabel={`${session.title}. ${top}. ${line}`}>
      <Lanes color={tones.lane} />
      <View style={styles.top}>
        <Icon name={sportIcon(session.sport)} size={22} color={colors.onFill} />
        <Text variant="callout" color="onFill" style={styles.shrink} numberOfLines={1}>
          {top}
        </Text>
        {status ? (
          <Text variant="caption" color="onFill">
            {status}
          </Text>
        ) : null}
      </View>
      <Text variant="display" color="onFill">
        {session.title}
      </Text>
      <Text variant="callout" color="onFill">
        {line}
      </Text>
      {session.notes ? (
        <Text variant="callout" color="onFill">
          {session.notes}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.xl, gap: space.md, borderCurve: 'continuous', overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  shrink: { flexShrink: 1 },
});
