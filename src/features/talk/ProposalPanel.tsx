import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useWorkouts } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import type { CoachCheck, PlanProposal } from '@/domain/types';
import { changeLine } from '@/features/coach/changeLine';
import { changeCountLabel } from '@/features/coach/labels';
import { buildDiffRows, proposalSpan } from '@/features/coach/proposalDiff';
import { usePrescriptionContext } from '@/features/coach/usePrescriptionContext';
import { Button, ErrorNotice, Icon, Text, sportIcon, useTheme } from '@/ui';

import { checkLines } from './checkLine';
import { BlockLine, ProposalBlock } from './ProposalBlock';
import type { ProposalDecision } from './useProposalDecision';

/** Lines shown in the chat; the rest is one tap away in «Ver». */
export const MAX_INLINE_CHANGES = 4;

export interface ProposalPanelProps {
  proposal: PlanProposal;
  decision: ProposalDecision;
  /** How the week ends up (from the server); nothing is shown without it. */
  check?: CoachCheck;
}

/** What changes in the plan, a line each, with «Aplicar» and «Ver». */
export function ProposalPanel({ proposal, decision, check }: ProposalPanelProps) {
  const { sport } = useTheme();
  // Plan proposals may cover two weeks, and a change may move a session from the week before.
  const range = useMemo(() => proposalSpan(proposal), [proposal]);
  const workouts = useWorkouts(range);
  const prescription = usePrescriptionContext();
  const rows = useMemo(
    () => buildDiffRows(proposal.changes, workouts.data ?? [], {}, prescription),
    [proposal.changes, workouts.data, prescription],
  );
  const hidden = rows.length - MAX_INLINE_CHANGES;
  const busy = decision.isApplying || decision.isDiscarding;
  const notes = checkLines(check, todayISO());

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
      {notes.length > 0 ? (
        <View style={styles.notes} accessible accessibilityLabel={notes.join('. ')}>
          {notes.map((note, i) => (
            <Text key={note} variant="caption" color={i === 0 ? 'text' : 'textMuted'}>
              {note}
            </Text>
          ))}
        </View>
      ) : null}
      {decision.error ? <ErrorNotice message={decision.error} /> : null}
    </ProposalBlock>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  more: { paddingTop: 4 },
  notes: { paddingTop: 6, gap: 2 },
});
