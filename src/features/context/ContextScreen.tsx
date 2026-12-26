import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { useMetrics } from '@/data/queries';
import { addDays, todayISO } from '@/domain/dates';
import type { AthleteContext, AthleteLevel, Profile } from '@/domain/types';
import { Button, ErrorNotice, FadeInView, List, ListRow, ProgressBar, Screen, Section, space } from '@/ui';

import { KeyboardAvoider } from '../settings/KeyboardAvoider';
import { ContextChat, contextAiReady } from './ContextChat';
import { ContextQuestion } from './ContextQuestion';
import {
  SECTION_TITLE,
  answeredLevel,
  applyAnswer,
  finish,
  followUps,
  nextQuestion,
  progress,
  questionById,
  removeNote,
  reopenLast,
  skip,
  startContext,
  summarySections,
  watchSleepTimes,
  type Answer,
  type Question,
} from './interviewModel';
import { useContextSave } from './useContextSave';

type Mode = 'interview' | 'summary' | 'chat';

const WATCH_DAYS = 21;

/** The periods of the current context with the event ids the save just created (a newer answer may have changed the rest). */
function withEventIds(now: AthleteContext['periods'], stored: AthleteContext['periods']): AthleteContext['periods'] {
  return now.map((p) => {
    if (p.eventId) return p;
    const match = stored.find((s) => s.kind === p.kind && s.from === p.from && s.to === p.to && s.label === p.label);
    return match ? { ...p, eventId: match.eventId } : p;
  });
}

/** Tú › Sobre ti. */
export function ContextScreen({ profile }: { profile: Profile }) {
  return (
    <KeyboardAvoider>
      <Screen inSheet contentStyle={styles.content}>
        <ContextFlow profile={profile} />
      </Screen>
    </KeyboardAvoider>
  );
}

export interface ContextFlowProps {
  profile: Profile;
  /** Sign-up and the full-screen prompt: only the required questions still unanswered, then this instead of the summary. */
  onDone?: () => void;
  /** Sign-up, coming back from a later step: opens on the last answer instead of going straight on. */
  reopen?: boolean;
  flowRef?: Ref<ContextFlowHandle>;
}

export interface ContextFlowHandle {
  /** Goes back one question (one tap answers, so a wrong one is easy); false = this is the first. */
  back: () => boolean;
  /** The level was answered some time, even if it is still being saved or «Atrás» opened the question again. */
  knowsLevel: () => boolean;
}

/**
 * «Sobre ti», one question at a time (chips, resumable, every answer saved): first the few required ones.
 * Tú then shows what the coach knows, each row editable; from there the athlete can also answer the optional
 * questions in a row, ending with «¿Algo más que deba saber?» with the coach.
 */
export function ContextFlow({ profile, onDone, reopen = false, flowRef }: ContextFlowProps) {
  const sports = profile.sports;
  const [ctx, setCtx] = useState<AthleteContext>(() => {
    const stored = startContext(profile.athleteContext);
    return (reopen ? reopenLast(stored, sports) : null) ?? stored;
  });
  const [mode, setMode] = useState<Mode>(() => (onDone || nextQuestion(ctx, sports, true) ? 'interview' : 'summary'));
  const [editing, setEditing] = useState<string | null>(null);
  // «Contestar lo que falta», in the summary.
  const [optional, setOptional] = useState(false);
  const { save, saving, error } = useContextSave();
  const leveled = useRef(startContext(profile.athleteContext).answered.includes('level'));
  const today = todayISO();
  const metrics = useMetrics({ from: addDays(today, -WATCH_DAYS), to: today });
  const watch = useMemo(() => watchSleepTimes(metrics.data ?? []), [metrics.data]);

  /** A level that could not be stored is not known: the first plan would be made with the default one. */
  const knowLevel = (stored: AthleteContext | null, level: AthleteLevel | null): void => {
    if (stored?.answered.includes('level')) leveled.current = true;
    else if (!stored && level) leveled.current = startContext(profile.athleteContext).answered.includes('level');
  };

  const commit = (next: AthleteContext, level: AthleteLevel | null = null): void => {
    const previous = ctx;
    setCtx(next);
    void save(next, previous, level).then((stored) => {
      knowLevel(stored, level);
      // Keep the life-event ids of new periods (the next save must not create them again).
      if (stored) setCtx((now) => (now === next ? stored : { ...now, periods: withEventIds(now.periods, stored.periods) }));
    });
  };

  const current: Question | null = editing ? questionById(editing) : nextQuestion(ctx, sports, !optional);
  // Nothing left to ask (someone who signs up again): straight on.
  useEffect(() => {
    if (!current) onDone?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The question changes in place: VoiceOver is told (the first one is read as the title of the screen).
  const prompt = current?.prompt ?? null;
  const read = useRef(prompt);
  useEffect(() => {
    if (prompt && prompt !== read.current) AccessibilityInfo.announceForAccessibility?.(prompt);
    read.current = prompt;
  }, [prompt]);

  useImperativeHandle(flowRef, () => ({
    back: () => {
      const previous = reopenLast(ctx, sports);
      // Not while an answer is being stored: the last one leaves this step.
      if (previous && !saving) setCtx(previous);
      return previous !== null;
    },
    knowsLevel: () => leveled.current,
  }));

  const afterAnswer = (next: AthleteContext, answeredId: string): void => {
    // Editing from the summary: that question, then the follow-ups it opened (occupation → load…), then back.
    const follow = editing ? followUps(answeredId, next, sports) : null;
    setEditing(follow);
    if (!follow && (editing || !nextQuestion(next, sports, !optional))) setMode('summary');
  };

  const answer = (q: Question, a: Answer): void => {
    const next = applyAnswer(ctx, q.id, a);
    const level = answeredLevel(q.id, a);
    if (level) leveled.current = true;
    if (onDone && !nextQuestion(next, sports, true)) {
      // The last one stays until it is stored: the first plan reads it, and after a failed save it can be tapped again.
      void save(next, ctx, level).then((stored) => {
        knowLevel(stored, level);
        if (stored) onDone();
      });
      return;
    }
    commit(next, level);
    afterAnswer(next, q.id);
  };

  const skipQuestion = (q: Question): void => {
    const next = skip(ctx, q.id);
    commit(next);
    afterAnswer(next, q.id);
  };

  const done = (): void => {
    commit(finish(ctx));
    setMode('summary');
  };

  const p = progress(ctx, sports);
  const aiReady = contextAiReady(profile.aiConsentAt);

  return (
    <>
      {error ? <ErrorNotice message={error} /> : null}
      {mode === 'summary' ? (
        <Summary
          ctx={ctx}
          profile={profile}
          onEdit={(id) => {
            setEditing(id);
            setMode('interview');
          }}
          onRest={() => {
            setOptional(true);
            setMode('interview');
          }}
          onChat={() => setMode('chat')}
          onRemoveNote={(i) => commit(removeNote(ctx, i))}
        />
      ) : null}
      {mode === 'chat' ? (
        <ContextChat ctx={ctx} aiReady={aiReady} onNote={commit} onDone={() => setMode('summary')} doneLabel="Listo" />
      ) : null}
      {mode === 'interview' ? (
        <View style={styles.interview}>
          {/* The required ones are a handful of taps: no bar. */}
          {optional && !editing ? (
            <ProgressBar value={p.total > 0 ? p.done / p.total : 0} accessibilityLabel={`${p.done} de ${p.total} preguntas`} height={4} />
          ) : null}
          {/* One question at a time, always in the same place; a plain fade between them. */}
          <FadeInView swapKey={current && current.kind !== 'free' ? current.id : 'free'}>
            {current && current.kind !== 'free' ? (
              <ContextQuestion
                question={current}
                ctx={ctx}
                watch={watch}
                busy={saving}
                large={onDone !== undefined}
                onAnswer={(a) => answer(current, a)}
                onSkip={editing || !current.required ? () => skipQuestion(current) : undefined}
              />
            ) : optional ? (
              <ContextChat ctx={ctx} aiReady={aiReady} onNote={commit} onDone={done} doneLabel="Terminar" />
            ) : null}
          </FadeInView>
        </View>
      ) : null}
    </>
  );
}

function Summary({
  ctx,
  profile,
  onEdit,
  onRest,
  onChat,
  onRemoveNote,
}: {
  ctx: AthleteContext;
  profile: Profile;
  onEdit: (id: string) => void;
  /** Every question still unanswered, one after another. */
  onRest: () => void;
  onChat: () => void;
  onRemoveNote: (index: number) => void;
}) {
  const sections = summarySections(ctx, profile.sports, profile.level);
  const next = nextQuestion(ctx, profile.sports);
  return (
    <View style={styles.summary} testID="context-summary">
      {next && next.kind !== 'free' ? <Button label="Contestar lo que falta" variant="secondary" onPress={onRest} /> : null}
      {sections.map((s) => (
        <Section key={s.section} title={SECTION_TITLE[s.section]}>
          <List>
            {s.rows.map((r) => (
              <ListRow key={r.id} title={r.label} value={r.value} onPress={() => onEdit(r.id)} />
            ))}
          </List>
        </Section>
      ))}
      <Section title={SECTION_TITLE.more}>
        {ctx.notes.length > 0 ? (
          <List>
            {ctx.notes.map((n, i) => (
              <ListRow key={`${i}-${n}`} title={n} showChevron={false} right={<Button label="Quitar" variant="ghost" size="sm" onPress={() => onRemoveNote(i)} />} />
            ))}
          </List>
        ) : null}
        <Button label="Añadir algo" variant="secondary" onPress={onChat} />
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 160 },
  interview: { gap: space.xl },
  summary: { gap: 32 },
});
