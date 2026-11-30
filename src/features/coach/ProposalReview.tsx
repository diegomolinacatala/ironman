import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { PlanProposal } from '@/domain/types';
import { Button, EmptyState, ErrorNotice, Icon, Loading, Screen, SectionHeader, Text, radius, space, useTheme } from '@/ui';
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

function OutcomeBanner({ outcome }: { outcome: ApplyOutcome }) {
  const { colors } = useTheme();
  const ok = outcome.failed.length === 0;
  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: colors.surface, borderColor: ok ? colors.border : colors.warning }]}>
      <Icon name={ok ? 'checkCircle' : 'warning'} size={20} color={ok ? colors.success : colors.warning} />
      <View style={styles.flex}>
        <Text variant="bodyStrong">
          {outcome.applied === 1 ? '1 cambio aplicado' : `${outcome.applied} cambios aplicados`}
        </Text>
        <Text variant="caption" color="textMuted">
          {ok ? 'Tu semana ya está actualizada.' : `${changeCountLabel(outcome.failed.length)} no se han podido aplicar.`}
        </Text>
      </View>
    </View>
  );
}

function ReadOnlyBanner({ proposal }: { proposal: PlanProposal }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      <Icon name={proposal.status === 'discarded' ? 'close' : 'checkCircle'} size={18} color={colors.textMuted} />
      <Text variant="callout" color="textMuted" style={styles.flex}>
        {`${proposalStatusLabel(proposal.status)}. Solo lectura: los cambios ya no se pueden aplicar desde aquí.`}
      </Text>
    </View>
  );
}

function RetryBanner({ missing }: { missing: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.warning }]}>
      <Icon name="warning" size={18} color={colors.warning} />
      <Text variant="callout" style={styles.flex}>
        {missing > 0
          ? `Parte de esta propuesta ya está en tu plan. Puedes volver a intentar ${changeCountLabel(missing)} que faltan.`
          : 'Parte de esta propuesta ya está en tu plan.'}
      </Text>
    </View>
  );
}

/** Diff review of a plan proposal with per-change selection (a partially applied one can retry what is missing). */
export function ProposalReview({ proposal }: { proposal: PlanProposal }) {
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
        label={review.selectedCount === 0 ? 'Elige algún cambio' : `Aplicar ${changeCountLabel(review.selectedCount)}`}
        icon="check"
        size="lg"
        fullWidth
        loading={review.isApplying}
        disabled={review.selectedCount === 0 || review.isDiscarding}
        onPress={() => void review.apply()}
      />
      <Button
        label="Descartar"
        variant="ghost"
        size="sm"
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
      {review.outcome ? <OutcomeBanner outcome={review.outcome} /> : null}
      {!review.outcome && !editable ? <ReadOnlyBanner proposal={proposal} /> : null}
      {!review.outcome && review.isRetry ? <RetryBanner missing={missing} /> : null}
      {readOnly && review.actionError ? <ErrorNotice message={review.actionError} /> : null}
      {review.weekError ? <ErrorNotice message={review.weekError} onRetry={review.reloadWeek} /> : null}
      {!readOnly && review.preview ? (
        <PreviewTotals preview={review.preview} selectedCount={review.selectedCount} />
      ) : null}
      <View>
        <SectionHeader
          title="Cambios"
          action={readOnly ? undefined : { label: allOn ? 'Quitar todos' : 'Marcar todos', onPress: () => review.setAll(!allOn) }}
        />
        {review.isLoadingWeek ? <Loading label="Cargando tu semana…" /> : null}
        {proposal.changes.length === 0 ? (
          <EmptyState icon="checkCircle" title="Sin cambios" message="Tu semana ya encaja: el coach no propone cambios." />
        ) : null}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Room for the two-button footer pinned at the bottom.
  content: { gap: space.xl, paddingBottom: 200 },
  flex: { flex: 1 },
  footer: { gap: space.xs, alignItems: 'stretch' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
