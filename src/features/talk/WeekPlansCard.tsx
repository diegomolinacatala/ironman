import { StyleSheet } from 'react-native';

import { Button, ErrorNotice, Text } from '@/ui';

import { BlockLine, ProposalBlock } from './ProposalBlock';
import { StatusLine } from './StatusLine';
import type { WeekPlansDecision } from './useWeekPlansDecision';
import { weekPlansHeading } from './weekPlanSuggestion';

export interface WeekPlansCardProps {
  decision: WeekPlansDecision;
  /** A plan proposal holds the primary action: «Guardar» steps down to secondary. */
  quiet?: boolean;
}

/** The weeks the coach suggests for Plan › General: nothing changes until «Guardar». */
export function WeekPlansCard({ decision, quiet = false }: WeekPlansCardProps) {
  const { rows } = decision.suggestion;
  return (
    <ProposalBlock
      title={weekPlansHeading(rows.length)}
      actions={
        <>
          <Button
            label="Guardar"
            variant={quiet ? 'secondary' : 'primary'}
            loading={decision.isSaving}
            style={styles.flex}
            accessibilityHint="Guarda estas semanas en Plan, vista General, y la abre"
            onPress={() => void decision.save()}
          />
          <Button
            label="Descartar"
            variant="ghost"
            disabled={decision.isSaving}
            accessibilityHint="Descarta la sugerencia y deja tu plan general como está"
            onPress={decision.dismiss}
          />
        </>
      }>
      {rows.map((row, i) => (
        <BlockLine key={row.weekStart} first={i === 0} label={row.note ? `${row.label}. ${row.note}` : row.label}>
          <Text variant="callout">{row.label}</Text>
          {row.note ? (
            <Text variant="caption" color="textMuted">
              {row.note}
            </Text>
          ) : null}
        </BlockLine>
      ))}
      {decision.error ? <ErrorNotice message={decision.error} /> : null}
    </ProposalBlock>
  );
}

/** What happened to the suggestion once answered (saved → link to Plan › General). */
export function WeekPlansStatus({ decision }: { decision: WeekPlansDecision }) {
  if (decision.status === 'saved') {
    return <StatusLine text="Guardado en el plan general." action={{ label: 'Ver', onPress: decision.openPlan, hint: 'Abre Plan, vista General' }} />;
  }
  if (decision.status === 'dismissed') return <StatusLine text="Plan general sin cambios." />;
  return null;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
