import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatDayLabel, formatDuration } from '@/domain/dates';
import { intensityLabel, sportLabel } from '@/domain/labels';
import type { ISODate, JointSession, UUID } from '@/domain/types';
import { useProposeJointSession } from '@/data/queries';
import { SheetModal } from '@/features/workouts/SheetModal';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Icon, Text, haptics, space, sportIcon, useTheme } from '@/ui';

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
  /** False while the sheet slides out: `target` stays so the content does not go blank. */
  visible: boolean;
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
export function ProposeSheet({ target, visible, friendId, friendName, today, mine, onClose, onCustomize }: ProposeSheetProps) {
  const { colors, sport } = useTheme();
  const propose = useProposeJointSession();
  const [sent, setSent] = useState<JointSession | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        visible={visible}
        onClose={onClose}
        title="Invitación enviada"
        cancelLabel={null}
        footer={
          <View style={styles.footer}>
            <Button
              label="Ver quedada"
              size="lg"
              fullWidth
              onPress={() => {
                onClose();
                router.push(`/joint/${encodeURIComponent(sent.id)}`);
              }}
            />
            <Button label="Hecho" variant="ghost" fullWidth onPress={onClose} />
          </View>
        }>
        <Text variant="body" accessibilityLiveRegion="polite">
          {`${friendName} ya tiene el aviso.`}
        </Text>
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
      visible={visible}
      onClose={onClose}
      overline={owner === 'friend' ? `Entreno de ${friendName}` : 'Tu entreno'}
      title={owner === 'friend' ? 'Hacerlo juntos' : `Invitar a ${friendName}`}
      footer={
        <View style={styles.footer}>
          <Button
            label="Proponer"
            size="lg"
            fullWidth
            loading={propose.isPending}
            onPress={() => void send()}
            accessibilityHint={`${friendName} recibe una notificación y puede aceptar o rechazar`}
          />
          <Button
            label="Editar"
            variant="secondary"
            fullWidth
            onPress={() => {
              onClose();
              onCustomize(prefill);
            }}
          />
        </View>
      }>
      <View style={styles.session}>
        <Icon name={sportIcon(draft.sport)} size={22} color={sport(draft.sport).base} />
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
            {`A esa hora tienes: ${clashes.join(', ')}`}
          </Text>
        </View>
      ) : null}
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
  session: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  clash: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
});
