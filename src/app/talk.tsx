import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFriends } from '@/data/queries';
import { openMealCamera } from '@/features/accessory/coachActions';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { buddySport } from '@/features/buddy/buddyModel';
import { coachTitle } from '@/features/buddy/lookModel';
import { AiConsentSheet } from '@/features/coach/AiConsentSheet';
import { PreparedRequestCard } from '@/features/coach/PreparedRequestCard';
import type { CoachRouteParams, PreparedRequest } from '@/features/coach/requests';
import { CoachGreeting } from '@/features/talk/CoachGreeting';
import { ThinkingCard } from '@/features/talk/LiveCards';
import { friendPhrases } from '@/features/talk/friendMentions';
import { TalkDock } from '@/features/talk/TalkDock';
import { conversationPrompt, openClaudeChat } from '@/features/talk/claudeLink';
import { examplePrompts, openProposal } from '@/features/talk/talkSession';
import { addDays, todayISO } from '@/domain/dates';
import { useWorkouts } from '@/data/queries';
import { TurnView, UserBubble } from '@/features/talk/TurnView';
import { useProposalDecision } from '@/features/talk/useProposalDecision';
import { useAutoClear, useReviewedElsewhere, useRoutePrefill, useTalkAnnouncements, useVoiceTake } from '@/features/talk/useTalkEffects';
import { useTalkSession } from '@/features/talk/useTalkSession';
import { isLive } from '@/features/talk/voiceModel';
import { confirmAsync } from '@/features/workouts/confirm';
import { useSpeaker } from '@/integrations/speech/useSpeaker';
import { useVoiceInput } from '@/integrations/speech/useVoiceInput';
import { Button, ErrorNotice, IconButton, Text, haptics, space, useTheme } from '@/ui';

const NOT_HEARD = 'No te he oído. Toca el micro y vuelve a probar.';

function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/today');
}

/** "Habla con tu coach": calm full-screen voice conversation that adjusts the plan. */
export default function TalkScreen() {
  const params = useLocalSearchParams<CoachRouteParams>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lastScrolledTurn = useRef<string | null>(null);
  const reducedMotion = useReducedMotion();
  // Friends' names help the recogniser ("me ha dicho Nico…").
  const friends = useFriends();
  const phrases = useMemo(() => friendPhrases(friends.data), [friends.data]);
  const voice = useVoiceInput(phrases);
  const speaker = useSpeaker();
  const session = useTalkSession(voice.available);
  const { state } = session;
  const open = openProposal(state);
  const decision = useProposalDecision((resolution) => {
    if (open) session.resolve(open.turn.id, resolution);
  });
  const [prepared, setPrepared] = useState<PreparedRequest | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const live = isLive(voice.state);
  const sending = state.pending !== null;
  // Only an answer asked for on this visit fades in; the restored conversation is simply there.
  const [hasAsked, setHasAsked] = useState(false);
  if (sending && !hasAsked) setHasAsked(true);
  const today = todayISO();
  const days = useWorkouts({ from: today, to: addDays(today, 1) });
  const look = useBuddyLook();
  const examples = examplePrompts(days.data ?? [], today);

  useRoutePrefill(params, (prefill) => (prefill.kind === 'draft' ? session.prefill(prefill.text) : setPrepared(prefill.prepared)));
  const take = useVoiceTake(voice, (text) => {
    if (text) session.send(text, 'voice');
    else setHint(NOT_HEARD);
  });
  useTalkAnnouncements(voice.state, state);
  useAutoClear(state.notice, session.clearNotice);
  useAutoClear(hint, () => setHint(null));
  useReviewedElsewhere(session, open ? { turnId: open.turn.id, proposalId: open.proposal.id } : null);

  // Leaving the screen silences the coach and releases the mic.
  const { cancel: cancelVoice } = voice;
  const { stop: stopSpeaker } = speaker;
  useEffect(() => () => {
    cancelVoice();
    void stopSpeaker();
  }, [cancelVoice, stopSpeaker]);

  const onMic = () => {
    haptics.impact();
    if (voice.state === 'listening') {
      voice.stop();
      return;
    }
    setHint(null);
    // The natural voice releases the audio session asynchronously: dictation must start after it.
    void speaker.stop().then(() => voice.start());
  };

  const reset = async () => {
    if (!(await confirmAsync({
      title: '¿Empezar otra conversación?',
      message: 'Se borrarán de este dispositivo los mensajes de hoy.',
      confirmLabel: 'Empezar otra',
      destructive: true,
    }))) return;
    lastScrolledTurn.current = null;
    speaker.stop();
    take.discard();
    setPrepared(null);
    session.reset();
  };

  const hasConversation = state.turns.length > 0 || sending || state.failed !== null;
  // The athlete's last words: Claude continues from there (and reads the rest with get_coach_conversation).
  const lastQuestion = state.pending?.text ?? state.failed?.text ?? state.turns.at(-1)?.text ?? null;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top + space.xs }]}>
      <View style={styles.header}>
        <IconButton icon="close" size={44} accessibilityLabel="Cerrar" onPress={close} />
        <Text variant="heading" style={styles.title} accessibilityRole="header" numberOfLines={1}>
          {coachTitle(look)}
        </Text>
        <Button
          label="Claude"
          variant="ghost"
          size="sm"
          accessibilityHint={
            lastQuestion ? 'Abre Claude con tu última pregunta para seguir la conversación' : 'Abre un chat nuevo en Claude con tu plan de RoadTo'
          }
          onPress={() => void openClaudeChat(conversationPrompt(lastQuestion))}
        />
        {hasConversation ? (
          <IconButton icon="edit" size={44} accessibilityLabel="Nueva conversación" disabled={sending} onPress={() => void reset()} />
        ) : null}
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => {
            // Scroll once per message. Opening a proposal or receiving a long reply keeps the reader's place.
            // A failed send gets its own key so its error notice scrolls into view.
            const id = state.pending?.id ?? (state.failed ? `${state.failed.id}:failed` : state.turns.at(-1)?.id);
            if (id && id !== lastScrolledTurn.current) {
              lastScrolledTurn.current = id;
              scrollRef.current?.scrollToEnd({ animated: sending && !reducedMotion });
            }
          }}>
          {prepared ? (
            <PreparedRequestCard
              prepared={prepared}
              disabled={sending}
              onSend={() => session.sendPrepared(prepared, () => setPrepared(null))}
              onDismiss={() => setPrepared(null)}
            />
          ) : null}
          {hasConversation || prepared ? null : (
            <CoachGreeting look={look} sport={buddySport((days.data ?? []).filter((w) => w.date === today))} onEdit={() => router.push('/settings/coach-look?from=chat')} />
          )}
          {state.turns.map((turn, index) => (
            <TurnView
              key={turn.id}
              turn={turn}
              restored={!hasAsked}
              latest={index === state.turns.length - 1 && !sending}
              open={open?.turn.id === turn.id}
              decision={decision}
              speaking={speaker.speaking && speakingId === turn.id}
              onListen={() => {
                setSpeakingId(turn.id);
                speaker.speak(turn.response.reply);
              }}
              onStopSpeaking={speaker.stop}
              onOption={(option) => session.send(option, 'text')}
              onAskClaude={(question) => void openClaudeChat(conversationPrompt(question))}
              onRetry={(question) => session.send(question, 'text')}
            />
          ))}
          {state.pending ? <UserBubble text={state.pending.text} channel={state.pending.channel} /> : null}
          {state.pending ? <ThinkingCard key={state.pending.id} /> : null}
          {state.failed ? <UserBubble text={state.failed.text} channel={state.failed.channel} /> : null}
          {state.error ? <ErrorNotice message={state.error} onRetry={state.failed ? session.retry : undefined} /> : null}
        </ScrollView>
        <View style={[styles.dock, { paddingBottom: insets.bottom + space.md }]}>
          <TalkDock
            mode={state.inputMode}
            voice={voice}
            sending={sending}
            examples={!hasConversation && !prepared && !live && !state.draft.trim() ? examples : null}
            onExample={session.prefill}
            draft={state.draft}
            hint={hint}
            notice={state.notice}
            onMic={onMic}
            onCamera={openMealCamera}
            onDraft={session.setDraft}
            onSendText={() => session.send(state.draft, 'text')}
            onMode={(mode) => {
              if (mode === 'text') take.discard();
              session.setMode(mode);
            }}
            onCancel={session.cancel}
          />
        </View>
      </KeyboardAvoidingView>
      {session.gate.aiEnabled ? <AiConsentSheet {...session.gate.sheet} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingBottom: space.xs,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  title: { flex: 1, textAlign: 'center' },
  content: { gap: space.xl, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
  dock: { paddingHorizontal: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
});
