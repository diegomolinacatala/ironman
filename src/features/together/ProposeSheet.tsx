import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatDayLabel, formatDuration } from '@/domain/dates';
import { intensityLabel, sportLabel } from '@/domain/labels';
import type { ISODate, JointSession, UUID } from '@/domain/types';
import { useProposeJointSession } from '@/data/queries';
import { SheetModal } from '@/features/workouts/SheetModal';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Icon, SportBadge, Text, haptics, radius, space, useTheme } from '@/ui';

import { draftFromFriendEntry, draftFromMyEntry, myClashes } from './dualDayModel';
import type { JointPrefill, LaneEntry } from './types';

export interface ProposeTarget {
  entry: LaneEntry;
  date: ISODate;
  /** Whose session it is: theirs → "hacerla con él"; mine → "invitarle a la tuya". */
  owner: 'friend' | 'me';
}

export interface ProposeSheetProps {
  target: ProposeTarget | null;
  friendId: UUID;
  friendName: string;
  today: ISODate;
  /** My entries of that day (to warn about clashes before sending). */
  mine: readonly LaneEntry[];
  onClose: () => void;
  /** "Cambiar detalles": the full quedada form, prefilled. */
  onCustomize: (prefill: JointPrefill) => void;
}

/**
 * Tap a session in "Tú y Álex" → this sheet. One button sends the quedada with that session's
 * sport, day, time, length and intensity; your friend gets the invite and its notification at
 * once. "Cambiar detalles" opens the full form instead.
 */
export function ProposeSheet({ target, friendId, friendName, today, mine, onClose, onCustomize }: ProposeSheetProps) {
  const { colors } = useTheme();
  const propose = useProposeJointSession();
  const [sent, setSent] = useState<JointSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setSent(null);
    setError(null);
    onClose();
  };

  if (!target) return null;
  const { entry, date, owner } = target;
  const draft = owner === 'friend' ? draftFromFriendEntry(entry, date, friendId) : draftFromMyEntry(entry, date, friendId);
  if (!draft) return null;
  const clashes = owner === 'friend' ? myClashes(mine, entry) : [];
  const when = [formatDayLabel(date, today), draft.startTime ?? 'sin hora', formatDuration(draft.durationMin)].join(' · ');

  const send = async () => {
    setError(null);
    try {
      const session = await propose.mutateAsync(draft);
      haptics.success();
      setSent(session);
    } catch (e) {
      logger.warn('together: quick propose failed', e);
      haptics.warning();
      setError(errorMessage(e, 'No se ha podido enviar. Revisa tu conexión.'));
    }
  };

  if (sent) {
    return (
      <SheetModal
        visible
        onClose={close}
        title="Invitación enviada"
        cancelLabel={null}
        footer={
          <View style={styles.footer}>
            <Button
              label="Ver la quedada"
              iconRight="arrowRight"
              size="lg"
              fullWidth
              onPress={() => {
                close();
                router.push(`/joint/${encodeURIComponent(sent.id)}`);
              }}
            />
            <Button label="Listo" variant="ghost" fullWidth onPress={close} />
          </View>
        }>
        <View style={styles.sentRow} accessibilityLiveRegion="polite">
          <View style={[styles.sentIcon, { backgroundColor: colors.accentSoft }]}>
            <Icon name="send" size={20} color={colors.onAccentSoft} />
          </View>
          <Text variant="body" style={styles.flex}>
            {`${friendName} ya tiene el aviso. Cuando acepte, la sesión queda en el plan de los dos.`}
          </Text>
        </View>
      </SheetModal>
    );
  }

  const prefill: JointPrefill = {
    friendId,
    date,
    sport: draft.sport,
    startTime: draft.startTime ?? undefined,
    durationMin: draft.durationMin,
    title: draft.title,
    intensity: draft.intensity,
    fromWorkoutId: draft.fromWorkoutId ?? undefined,
  };

  return (
    <SheetModal
      visible
      onClose={close}
      overline={owner === 'friend' ? `Entreno de ${friendName}` : 'Tu entreno'}
      title={owner === 'friend' ? `¿Lo hacéis juntos?` : `¿Invitas a ${friendName}?`}
      footer={
        <View style={styles.footer}>
          <Button
            label={owner === 'friend' ? `Proponérselo a ${friendName}` : `Invitar a ${friendName}`}
            icon="send"
            size="lg"
            fullWidth
            loading={propose.isPending}
            onPress={() => void send()}
            accessibilityHint={`${friendName} recibe una notificación y puede aceptar o rechazar`}
          />
          <Button
            label="Cambiar detalles"
            variant="secondary"
            fullWidth
            onPress={() => {
              close();
              onCustomize(prefill);
            }}
          />
        </View>
      }>
      <View style={[styles.session, { backgroundColor: colors.surfaceAlt }]}>
        <SportBadge sport={draft.sport} size={40} />
        <View style={styles.flex}>
          <Text variant="heading">{draft.title}</Text>
          <Text variant="callout" color="textMuted">
            {when}
          </Text>
          <Text variant="caption" color="textMuted">
            {`${sportLabel(draft.sport)} · ${intensityLabel(draft.intensity)}`}
          </Text>
        </View>
      </View>
      {clashes.length > 0 ? (
        <View style={styles.clash}>
          <Icon name="warning" size={16} color={colors.warning} />
          <Text variant="callout" color="textMuted" style={styles.flex}>
            {`A esa hora tienes: ${clashes.join(', ')}. Si acepta, revisa tu plan de ese día.`}
          </Text>
        </View>
      ) : null}
      <Text variant="callout" color="textMuted">
        {owner === 'friend'
          ? `Le llega un aviso a ${friendName}. Si acepta, la sesión entra en tu plan con su hora.`
          : `Le llega un aviso a ${friendName}. Si acepta, entrenáis juntos tu sesión.`}
      </Text>
      {error ? (
        <Text variant="callout" color="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  flex: { flex: 1 },
  session: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md },
  clash: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  sentRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sentIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
