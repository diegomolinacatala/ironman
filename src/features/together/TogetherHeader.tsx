import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import type { ISODate, JointSession, UUID } from '@/domain/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { CoachFigure } from '@/features/buddy/CoachFigure';
import { joinNames } from '@/features/social/feedText';
import { firstName } from '@/features/social/friendModel';
import { Avatar, Button, Icon, PRESS_OPACITY, Text, haptics, radius, space, sportIcon, useTheme } from '@/ui';

import { otherParticipants } from './jointModel';
import { isUnconfirmed, openSession, whenLine } from './QuedadaRows';

const FIGURE = 132;
const FACE = 56;
const MAX_FACES = 2;
/** How deep the figure stands behind the sheet. */
const SUNK = 28;
/** From this text size on, the names need the whole width: the figures, which only decorate, step aside. */
const LARGE_TEXT = 1.35;

export interface TogetherHeaderProps {
  /** My next quedada; null when there is none. */
  next: JointSession | null;
  myId: UUID | null;
  today: ISODate;
  onPropose: () => void;
  /** Something below already asks for an answer in yellow: here the button stays quiet. */
  isQuiet: boolean;
}

/** On the green of Juntos: when, what and with whom I train next, or the way to propose it. */
export function TogetherHeader({ next, myId, today, onPropose, isQuiet }: TogetherHeaderProps) {
  if (!next) {
    return (
      <View style={styles.empty}>
        <Text variant="title">Nada previsto</Text>
        <Button label="Proponer" variant={isQuiet ? 'glass' : 'primary'} onPress={onPropose} style={styles.action} />
      </View>
    );
  }
  return <NextQuedada session={next} myId={myId} today={today} />;
}

function NextQuedada({ session, myId, today }: { session: JointSession; myId: UUID | null; today: ISODate }) {
  const { colors } = useTheme();
  const look = useBuddyLook();
  const { fontScale } = useWindowDimensions();
  const others = otherParticipants(session, myId).filter((p) => p.status !== 'declined');
  const when = [whenLine(session, today), isUnconfirmed(session, myId) ? 'sin confirmar' : null].filter(Boolean).join(' · ');
  const who = others.length > 0 ? `con ${joinNames(others.map((p) => firstName(p.displayName)))}` : 'Solo tú';
  return (
    <Pressable
      testID="next-quedada"
      accessibilityRole="button"
      accessibilityLabel={`Próxima quedada: ${session.title}, ${when}, ${who}`}
      onPress={() => {
        haptics.tap();
        openSession(session.id);
      }}
      style={({ pressed }) => pressed && { opacity: PRESS_OPACITY }}>
      <View style={styles.top}>
        <Icon name={sportIcon(session.sport)} size={22} color={colors.text} />
        <Text variant="callout" style={styles.when} numberOfLines={1}>
          {when}
        </Text>
      </View>
      <Text variant="display" numberOfLines={3} style={styles.title}>
        {session.title}
      </Text>
      <View style={styles.foot}>
        <Text variant="title" style={styles.who}>
          {who}
        </Text>
        {fontScale < LARGE_TEXT ? (
          <View style={styles.people}>
            {others.slice(0, MAX_FACES).map((p) => (
              <View key={p.userId} style={styles.face}>
                <Avatar name={p.displayName} size={FACE} />
              </View>
            ))}
            <CoachFigure sport={session.sport} look={look} size={FIGURE} onColor />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  empty: { gap: space.md, paddingBottom: space.sm },
  action: { alignSelf: 'flex-start' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 28 },
  when: { flex: 1 },
  title: { fontSize: 44, lineHeight: 50 },
  foot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.sm },
  who: { flex: 1, alignSelf: 'flex-start', paddingTop: space.sm },
  people: { flexDirection: 'row', alignItems: 'flex-end', marginRight: -space.md, marginBottom: -(space.lg + SUNK) },
  // The faces stay above the sheet while the figure stands behind it.
  face: { marginRight: -space.md, marginBottom: space.lg + SUNK + space.sm, borderRadius: radius.pill },
});
