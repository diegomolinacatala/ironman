import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useMetrics } from '@/data/queries';
import { addDays, todayISO } from '@/domain/dates';
import type { AthleteContext, Profile } from '@/domain/types';
import { Button, ErrorNotice, FadeInView, List, ListRow, ProgressBar, Screen, Section, space } from '@/ui';

import { KeyboardAvoider } from '../settings/KeyboardAvoider';
import { ContextChat, contextAiReady } from './ContextChat';
import { ContextQuestion } from './ContextQuestion';
import {
  SECTION_TITLE,
  applyAnswer,
  finish,
  followUps,
  nextQuestion,
  progress,
  questionById,
  removeNote,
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

/**
 * Tú › Sobre ti: a short guided interview (one question at a time, chips,
 * resumable, every answer saved) and, at the end, «¿Algo más que deba saber?»
 * with the coach. Once finished it shows what the coach knows, each row
 * editable, plus the chat again.
 */
export function ContextScreen({ profile }: { profile: Profile }) {
  const sports = profile.sports;
  const [ctx, setCtx] = useState<AthleteContext>(() => startContext(profile.athleteContext));
  const [mode, setMode] = useState<Mode>(() => (ctx.completedAt ? 'summary' : 'interview'));
  const [editing, setEditing] = useState<string | null>(null);
  const { save, saving, error } = useContextSave();
  const today = todayISO();
  const metrics = useMetrics({ from: addDays(today, -WATCH_DAYS), to: today });
  const watch = useMemo(() => watchSleepTimes(metrics.data ?? []), [metrics.data]);

  const commit = (next: AthleteContext): void => {
    const previous = ctx;
    setCtx(next);
    void save(next, previous).then((stored) => {
      // Keep the life-event ids of new periods (the next save must not create them again).
      if (stored) setCtx((now) => (now === next ? stored : { ...now, periods: withEventIds(now.periods, stored.periods) }));
    });
  };

  const current: Question | null = editing ? questionById(editing) : nextQuestion(ctx, sports);
  // Editing from the summary: that question, then the follow-ups it opened (occupation → load…), then back.
  const afterAnswer = (next: AthleteContext, answeredId: string): void => {
    if (!editing) return;
    const follow = followUps(answeredId, next, sports);
    if (follow) return setEditing(follow);
    setEditing(null);
    if (next.completedAt) setMode('summary');
  };

  const answer = (q: Question, a: Answer): void => {
    const next = applyAnswer(ctx, q.id, a);
    commit(next);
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
    <KeyboardAvoider>
      <Screen inSheet contentStyle={styles.content}>
        {error ? <ErrorNotice message={error} /> : null}
        {mode === 'summary' ? (
          <Summary
            ctx={ctx}
            profile={profile}
            onEdit={(id) => {
              setEditing(id);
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
            {editing ? null : (
              <ProgressBar value={p.total > 0 ? p.done / p.total : 0} accessibilityLabel={`${p.done} de ${p.total} preguntas`} height={4} />
            )}
            {/* One question at a time, always in the same place; a plain fade between them. */}
            <FadeInView swapKey={current && current.kind !== 'free' ? current.id : 'free'}>
              {current && current.kind !== 'free' ? (
                <ContextQuestion
                  question={current}
                  ctx={ctx}
                  watch={watch}
                  busy={saving}
                  onAnswer={(a) => answer(current, a)}
                  onSkip={() => skipQuestion(current)}
                />
              ) : (
                <ContextChat ctx={ctx} aiReady={aiReady} onNote={commit} onDone={done} doneLabel="Terminar" />
              )}
            </FadeInView>
          </View>
        ) : null}
      </Screen>
    </KeyboardAvoider>
  );
}

function Summary({
  ctx,
  profile,
  onEdit,
  onChat,
  onRemoveNote,
}: {
  ctx: AthleteContext;
  profile: Profile;
  onEdit: (id: string) => void;
  onChat: () => void;
  onRemoveNote: (index: number) => void;
}) {
  const sections = summarySections(ctx, profile.sports);
  return (
    <View style={styles.summary} testID="context-summary">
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
