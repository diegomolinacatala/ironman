import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { PlanProposal } from '@/domain/types';
import { Button, EmptyState, ErrorNotice, Screen, Section, SkeletonBlocks, Text, radius, space, useTheme } from '@/ui';
import { usePlanWeek } from '@/features/week/usePlanWeek';
import { WeekReliefFor } from '@/features/week/WeekReliefCard';
import type { WeekData } from '@/features/week/useWeekData';

import { ChangeRow } from './ChangeRow';
import { changeCountLabel, proposalStatusLabel } from './labels';
import { PreviewTotals } from './PreviewTotals';
import { ProposalHeader } from './ProposalHeader';
import { useProposalReview, type ApplyOutcome } from './useProposalReview';

export function closeModal(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/today');
}

function OutcomeNote({ outcome }: { outcome: ApplyOutcome }) {
  const ok = outcome.failed.length === 0;
  const done = outcome.applied === 1 ? '1 cambio aplicado' : `${outcome.applied} cambios aplicados`;
  return (
    <Text variant="bodyStrong" accessibilityRole="alert">
      {ok ? done : `${done}. ${changeCountLabel(outcome.failed.length)} no se han podido aplicar.`}
    </Text>
  );
}

function ReadOnlyNote({ proposal }: { proposal: PlanProposal }) {
  return (
    <Text variant="callout" color="textMuted">
      {proposal.status === 'discarded'
        ? 'Descartada o sustituida por una propuesta más reciente: solo cuenta la última. Solo lectura.'
        : `${proposalStatusLabel(proposal.status)}. Solo lectura.`}
    </Text>
  );
}

function RetryNote({ missing }: { missing: number }) {
  return (
    <Text variant="callout" color="textMuted">
      {missing > 0 ? `Una parte ya está en tu plan. Faltan ${changeCountLabel(missing)}.` : 'Esta propuesta ya está en tu plan.'}
    </Text>
  );
}

/** Diff review of a plan proposal with per-change selection (a partially applied one can retry what is missing). */
export function ProposalReview({ proposal }: { proposal: PlanProposal }) {
  const { colors } = useTheme();
  const review = useProposalReview(proposal);
  const editable = proposal.status === 'pending' || review.isRetry;
  const readOnly = !editable || review.outcome !== null;
  const missing = review.applied.filter((done) => !done).length;
  const failures = new Map((review.outcome?.failed ?? []).map((f) => [f.index, f.error]));
  const expected = new Map((review.preview?.failed ?? []).map((f) => [f.index, f.error]));
  const allOn = review.selectedCount === (review.isRetry ? missing : proposal.changes.length);

  const onDiscard = async () => {
    if (await review.discard()) closeModal();
  };

  // «Sí, bájala» on a week proposal: this one (normal load) gives way to the lighter week.
  const planner = usePlanWeek();
  const onReduced = async (data: WeekData) => {
    if (await review.discard()) await planner.plan(proposal.weekStart, data, { replace: true });
  };
  const asksRelief = proposal.kind === 'generate_week' && proposal.status === 'pending' && review.outcome === null && !review.isRetry;

  // Apply/discard errors sit next to the buttons: the top of a long diff may be scrolled away.
  const footer = readOnly ? (
    <Button label="Cerrar" variant="secondary" size="lg" fullWidth onPress={closeModal} />
  ) : (
    <View style={styles.footer} testID="proposal-footer">
      {review.actionError ? <ErrorNotice message={review.actionError} /> : null}
      <Button
        label={allOn || review.selectedCount === 0 ? 'Aplicar' : `Aplicar ${review.selectedCount}`}
        size="lg"
        fullWidth
        loading={review.isApplying}
        disabled={review.selectedCount === 0 || review.isDiscarding}
        onPress={() => void review.apply()}
      />
      <Button
        label="Descartar"
        variant="ghost"
        loading={review.isDiscarding}
        disabled={review.isApplying}
        onPress={() => void onDiscard()}
      />
    </View>
  );

  return (
    <Screen inSheet footer={footer} contentStyle={styles.content}>
      <ProposalHeader proposal={proposal} />
      {asksRelief ? <WeekReliefFor weekStart={proposal.weekStart} onReduced={onReduced} testID="proposal-week-relief" /> : null}
      {review.outcome ? <OutcomeNote outcome={review.outcome} /> : null}
      {!review.outcome && !editable ? <ReadOnlyNote proposal={proposal} /> : null}
      {!review.outcome && review.isRetry ? <RetryNote missing={missing} /> : null}
      {readOnly && review.actionError ? <ErrorNotice message={review.actionError} /> : null}
      {review.weekError ? <ErrorNotice message={review.weekError} onRetry={review.reloadWeek} /> : null}
      {!readOnly && review.preview ? <PreviewTotals preview={review.preview} /> : null}
      <Section
        title="Cambios"
        action={readOnly ? undefined : { label: allOn ? 'Quitar todos' : 'Marcar todos', onPress: () => review.setAll(!allOn) }}>
        {review.isLoadingWeek ? <SkeletonBlocks label="Cargando tu semana" /> : null}
        {proposal.changes.length === 0 ? <EmptyState title="Sin cambios" /> : null}
        <View style={[styles.list, { backgroundColor: colors.surface }]}>
        {review.rows.map((row) => {
          const done = review.applied[row.index] ?? false;
          return (
            <ChangeRow
              key={row.index}
              row={row}
              checked={readOnly || done ? undefined : review.selected[row.index]}
              onToggle={readOnly || done ? undefined : () => review.toggle(row.index)}
              error={failures.get(row.index) ?? (readOnly || done || !review.selected[row.index] ? null : expected.get(row.index))}
              skipped={!done && review.outcome !== null && !review.selected[row.index]}
              applied={done}
            />
          );
        })}
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Room for the two-button footer pinned at the bottom.
  content: { gap: space.xl, paddingBottom: 200 },
  footer: { gap: space.xs, alignItems: 'stretch' },
  list: { borderRadius: radius.lg, overflow: 'hidden' },
});
