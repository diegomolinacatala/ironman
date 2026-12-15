import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useWorkouts } from '@/data/queries';
import { addDays } from '@/domain/dates';
import type { PlanProposal } from '@/domain/types';
import { changeLine } from '@/features/coach/changeLine';
import { changeCountLabel } from '@/features/coach/labels';
import { buildDiffRows } from '@/features/coach/proposalDiff';
import { usePrescriptionContext } from '@/features/coach/usePrescriptionContext';
import { Button, ErrorNotice, Icon, Text, sportIcon, useTheme } from '@/ui';

import { BlockLine, ProposalBlock } from './ProposalBlock';
import type { ProposalDecision } from './useProposalDecision';

/** Lines shown in the chat; the rest is one tap away in «Ver». */
export const MAX_INLINE_CHANGES = 4;

export interface ProposalPanelProps {
  proposal: PlanProposal;
  decision: ProposalDecision;
}

/** What changes in the plan, a line each, with «Aplicar» and «Ver». */
export function ProposalPanel({ proposal, decision }: ProposalPanelProps) {
  const { sport } = useTheme();
  // Plan proposals may cover two weeks.
  const range = useMemo(() => ({ from: proposal.weekStart, to: addDays(proposal.weekStart, 13) }), [proposal.weekStart]);
  const workouts = useWorkouts(range);
  const prescription = usePrescriptionContext();
  const rows = useMemo(
    () => buildDiffRows(proposal.changes, workouts.data ?? [], {}, prescription),
    [proposal.changes, workouts.data, prescription],
  );
  const hidden = rows.length - MAX_INLINE_CHANGES;
  const busy = decision.isApplying || decision.isDiscarding;

  return (
    <ProposalBlock
      title={changeCountLabel(proposal.changes.length)}
      actions={
        <>
          <Button
            label="Aplicar"
            loading={decision.isApplying}
            disabled={busy}
            style={styles.flex}
            accessibilityHint={`Aplica ${changeCountLabel(proposal.changes.length)} a tu plan`}
            onPress={() => void decision.apply(proposal)}
          />
          <Button
            label="Ver"
            variant="secondary"
            disabled={busy}
            style={styles.flex}
            accessibilityHint="Abre la propuesta para elegir qué cambios aplicar o descartarla"
            onPress={() => router.push(`/proposal/${encodeURIComponent(proposal.id)}`)}
          />
        </>
      }>
      {rows.slice(0, MAX_INLINE_CHANGES).map((row, i) => (
        <BlockLine
          key={row.index}
          first={i === 0}
          glyph={row.sport ? <Icon name={sportIcon(row.sport)} size={20} color={sport(row.sport).base} /> : undefined}>
          <Text variant="callout">{changeLine(row)}</Text>
        </BlockLine>
      ))}
      {hidden > 0 ? (
        <View style={styles.more}>
          <Text variant="caption" color="textMuted">
            {hidden === 1 ? 'y 1 más' : `y ${hidden} más`}
          </Text>
        </View>
      ) : null}
      {decision.error ? <ErrorNotice message={decision.error} /> : null}
    </ProposalBlock>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  more: { paddingTop: 4 },
});
