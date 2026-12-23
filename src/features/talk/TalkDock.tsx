import { Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { MAX_MESSAGE_LENGTH } from '@/features/coach/requests';
import type { VoiceInput } from '@/integrations/speech/useVoiceInput';
import { Button, Chip, Icon, Text, fonts, space, useTheme } from '@/ui';

import { FadeIn } from './motion';
import type { InputMode } from './talkSession';
import { isLive, micCopy, needsSettings } from './voiceModel';

export function NoticeBanner({ text }: { text: string }) {
  return (
    <FadeIn>
      <Text variant="caption" color="textMuted" accessibilityRole="alert" accessibilityLiveRegion="polite">
        {text}
      </Text>
    </FadeIn>
  );
}

function VoiceError({ message, onType }: { message: string; onType: () => void }) {
  return (
    <View accessibilityRole="alert" style={styles.voiceError}>
      <Text variant="callout" color="danger">
        {message}
      </Text>
      <View style={styles.row}>
        {needsSettings(message) ? <Button label="Ajustes" variant="secondary" size="sm" onPress={() => void Linking.openSettings()} /> : null}
        <Button label="Escribir" variant="ghost" size="sm" onPress={onType} />
      </View>
    </View>
  );
}

export interface TalkDockProps {
  mode: InputMode;
  voice: VoiceInput;
  sending: boolean;
  draft: string;
  /** Short transient hint above the field («No te he oído…»). */
  hint: string | null;
  notice: string | null;
  /** Three prompts above the composer while the conversation is empty. */
  examples: readonly string[] | null;
  onExample: (text: string) => void;
  onMic: () => void;
  /** Photo of a meal. */
  onCamera: () => void;
  onDraft: (text: string) => void;
  onSendText: () => void;
  onMode: (mode: InputMode) => void;
  onCancel: () => void;
}

function MicButton({ voice, onMic }: Pick<TalkDockProps, 'voice' | 'onMic'>) {
  const { colors } = useTheme();
  const copy = micCopy(voice.state);
  const live = isLive(voice.state);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copy.label}
      accessibilityHint={copy.hint}
      accessibilityState={{ busy: voice.state === 'requesting' || voice.state === 'stopping' }}
      onPress={onMic}
      hitSlop={4}
      style={({ pressed }) => [styles.round, { backgroundColor: live ? colors.accent : pressed ? colors.surfacePressed : 'transparent' }]}>
      <Icon name={live ? 'stop' : 'mic'} size={20} color={live ? colors.onAccent : colors.textMuted} />
    </Pressable>
  );
}

/** While listening the field itself shows what is heard, with a plain level bar. */
function LiveField({ transcript, level }: { transcript: string; level: number }) {
  const { colors } = useTheme();
  const pct = Math.round(Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0)) * 100);
  return (
    <View style={styles.live} accessibilityLiveRegion="polite">
      <Text variant="body" color={transcript ? 'text' : 'textMuted'} numberOfLines={4}>
        {transcript || 'Te escucho'}
      </Text>
      <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
        <View style={[styles.level, { backgroundColor: colors.accent, width: `${pct}%` }]} />
      </View>
    </View>
  );
}

function Composer({ voice, draft, hint, onDraft, onSendText, onMic, onCamera }: Pick<TalkDockProps, 'voice' | 'draft' | 'hint' | 'onDraft' | 'onSendText' | 'onMic' | 'onCamera'>) {
  const { colors } = useTheme();
  const live = isLive(voice.state);
  const canSend = draft.trim().length > 0 && !live;
  return (
    <View style={styles.composer}>
      {hint ? (
        <Text variant="caption" color="textMuted" align="center" accessibilityLiveRegion="polite">
          {hint}
        </Text>
      ) : null}
      <View style={[styles.field, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}>
        {live ? (
          <LiveField transcript={voice.transcript} level={voice.level} />
        ) : (
          <TextInput
            value={draft}
            onChangeText={onDraft}
            placeholder="Escribe a tu coach"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.accentInk}
            accessibilityLabel="Mensaje para tu coach"
            multiline
            numberOfLines={1}
            maxLength={MAX_MESSAGE_LENGTH}
            maxFontSizeMultiplier={1.4}
            style={[styles.input, { color: colors.text }]}
          />
        )}
        {live || canSend ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Foto de tu comida"
            onPress={onCamera}
            hitSlop={4}
            style={({ pressed }) => [styles.round, pressed && { backgroundColor: colors.surfacePressed }]}>
            <Icon name="camera" size={20} color={colors.textMuted} />
          </Pressable>
        )}
        {voice.available ? <MicButton voice={voice} onMic={onMic} /> : null}
        {canSend ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Enviar a tu coach"
            onPress={onSendText}
            hitSlop={4}
            style={({ pressed }) => [styles.round, styles.send, { backgroundColor: pressed ? colors.accentPressed : colors.accent }]}>
            <Icon name="arrowUp" size={18} color={colors.onAccent} weight="bold" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Bottom control: prompts (empty chat), one composer, «Cancelar» while the coach works. */
export function TalkDock(props: TalkDockProps) {
  const { sending, notice, onCancel, voice, onMode, examples, onExample } = props;
  return (
    <View style={styles.dock}>
      {notice ? <NoticeBanner text={notice} /> : null}
      {voice.error ? <VoiceError message={voice.error} onType={() => onMode('text')} /> : null}
      {examples && !sending ? (
        <View style={styles.chips}>
          {examples.map((prompt) => (
            <Chip key={prompt} label={prompt} onPress={() => onExample(prompt)} />
          ))}
        </View>
      ) : null}
      {sending ? (
        <Button label="Cancelar" variant="secondary" fullWidth accessibilityHint="Deja de esperar la respuesta" onPress={onCancel} />
      ) : (
        <Composer {...props} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { gap: space.md, paddingTop: space.sm },
  composer: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.xs,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: space.lg,
    paddingRight: 6,
    paddingVertical: 4,
  },
  input: { flex: 1, maxHeight: 140, paddingTop: 9, paddingBottom: 8, fontFamily: fonts.body, fontSize: 16 },
  live: { flex: 1, gap: space.sm, paddingVertical: 9, justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  level: { height: 3, borderRadius: 2 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  send: { width: 36, height: 36, borderRadius: 18, marginBottom: 2, marginRight: 2 },
  voiceError: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
});
