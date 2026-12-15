import { StyleSheet, View } from 'react-native';

import { formatDayLabel, formatDuration } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { ISODate, JointSession } from '@/domain/types';
import { Icon, Text, radius, space, sportIcon, useTheme } from '@/ui';

import { sessionStatusCopy, sessionTimeLabel } from './jointModel';

const WHITE = '#FFFFFF';

/** Quedada hero: `sport.deep` fill, white content. Sport and day, title in `display`, length and place. */
export function JointHero({ session, today }: { session: JointSession; today: ISODate }) {
  const { sport } = useTheme();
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
    <View style={[styles.hero, { backgroundColor: sport(session.sport).deep }]} accessible accessibilityLabel={`${session.title}. ${top}. ${line}`}>
      <View style={styles.top}>
        <Icon name={sportIcon(session.sport)} size={22} color={WHITE} />
        <Text variant="callout" style={styles.white} numberOfLines={1}>
          {top}
        </Text>
        {status ? (
          <Text variant="caption" style={styles.white}>
            {status}
          </Text>
        ) : null}
      </View>
      <Text variant="display" style={styles.white}>
        {session.title}
      </Text>
      <Text variant="callout" style={[styles.white, styles.soft]}>
        {line}
      </Text>
      {session.notes ? (
        <Text variant="callout" style={[styles.white, styles.soft]}>
          {session.notes}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.xl, gap: space.md, borderCurve: 'continuous' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  white: { color: WHITE, flexShrink: 1 },
  soft: { opacity: 0.85 },
});
