import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { activityInsights, decouplingInsight } from '@/domain/activityInsights';
import type { Compliance } from '@/domain/load';
import type { RaceDistance, Thresholds, Workout, WorkoutAnalysis } from '@/domain/types';
import { Button, ErrorNotice, InfoButton, List, Row, Section, Text, space } from '@/ui';

import type { CoachVerdictModel } from '../coachAdapters';
import { complianceMeta } from '../complianceMeta';
import { completedSourceLabel, planVsRealRows, type CompareRow } from '../targets';
import { afterFirstSentence, firstSentence } from './sentences';
import { SimilarSessionsNote } from './SimilarSessionsNote';
import type { WorkoutAnalysisFlow } from './useWorkoutAnalysisFlow';

export interface DoneSectionProps {
  workout: Workout;
  /** The charts below carry its power: not told twice. */
  charted?: boolean;
  compliance: Compliance;
  thresholds: Thresholds | null;
  raceDistance: RaceDistance | null;
  verdict: CoachVerdictModel | null;
  flow: WorkoutAnalysisFlow;
  /** Where the coach's text sits in the screen (y in pt), so the screen can scroll to it. */
  onAnalysisLayout?: (y: number) => void;
}

/** Coach text as first sentence + the rest; the analysis wins over the rules verdict. */
export function coachText(analysis: WorkoutAnalysis | null, verdict: CoachVerdictModel | null): { lead: string; more: string[] } | null {
  if (analysis) {
    const rest = [afterFirstSentence(analysis.headline), ...analysis.wentWell, ...analysis.improve, analysis.nextStep].filter(Boolean);
    return { lead: firstSentence(analysis.headline), more: rest };
  }
  if (!verdict) return null;
  const detail = [verdict.detail, verdict.next].filter((part): part is string => Boolean(part));
  return { lead: firstSentence(verdict.title), more: [afterFirstSentence(verdict.title), ...detail].filter(Boolean) };
}

function CompareRowView({ row }: { row: CompareRow }) {
  return (
    <View accessible accessibilityLabel={`${row.label}: ${row.real}${row.plan ? `, plan ${row.plan}` : ''}`} style={styles.compare}>
      <Text variant="body" color="textMuted" style={styles.label}>
        {row.label}
      </Text>
      <Text variant="callout" color="textMuted" style={[styles.cell, styles.tabular]}>
        {row.plan || '—'}
      </Text>
      <Text variant="metricSmall" style={[styles.cell, styles.real]}>
        {row.real}
      </Text>
    </View>
  );
}

/** A finished session: plan against done in numbers, the coach's first sentence and «Leer más». */
export function DoneSection({ workout, charted = false, compliance, thresholds, raceDistance, verdict, flow, onAnalysisLayout }: DoneSectionProps) {
  const [open, setOpen] = useState(false);
  if (workout.status === 'skipped') {
    return workout.completed?.notes ? <Text variant="body">{workout.completed.notes}</Text> : null;
  }
  if (workout.status !== 'completed') return null;
  const rows = planVsRealRows(workout, thresholds, { raceDistance });
  const insights = charted ? [decouplingInsight(workout)?.text ?? ''].filter(Boolean) : activityInsights(workout);
  const source = completedSourceLabel(workout);
  const text = coachText(flow.analysis, verdict);
  return (
    <>
      <Section title={complianceMeta(compliance).label}>
        <List>
          <View style={[styles.compare, styles.head]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.label} />
            <Text variant="caption" color="textMuted" style={styles.cell}>
              Plan
            </Text>
            <Text variant="caption" color="textMuted" style={styles.cell}>
              Hecho
            </Text>
          </View>
          {rows.map((row) => (
            <CompareRowView key={row.label} row={row} />
          ))}
        </List>
        {insights.map((line) => (
          <Row key={line} gap="xs">
            <Text variant="callout" color="textMuted" style={styles.insight}>
              {line}
            </Text>
            {line.includes('desacople') ? <InfoButton term="decoupling" /> : null}
          </Row>
        ))}
        {workout.completed?.notes ? <Text variant="body">{workout.completed.notes}</Text> : null}
        {source ? (
          <Text variant="caption" color="textMuted">
            {source}
          </Text>
        ) : null}
      </Section>
      {text ? (
        <View onLayout={(e) => onAnalysisLayout?.(e.nativeEvent.layout.y)}>
          <Section>
            {flow.analysis && flow.analysis.engine !== 'ai' ? (
              <Text variant="caption" color="textMuted">
                Análisis rápido, sin IA
              </Text>
            ) : null}
            <Text variant="body">{text.lead}</Text>
            {open
              ? text.more.map((line) => (
                  <Text key={line} variant="body" color="textMuted">
                    {line}
                  </Text>
                ))
              : null}
            {open ? <SimilarSessionsNote workout={workout} /> : null}
            {text.more.length > 0 ? (
              <Button label={open ? 'Leer menos' : 'Leer más'} variant="ghost" size="sm" onPress={() => setOpen((v) => !v)} style={styles.more} />
            ) : null}
            {open && flow.analysis ? <Button label="Volver a analizar" variant="ghost" size="sm" onPress={() => flow.analyze(true)} style={styles.more} /> : null}
          </Section>
        </View>
      ) : null}
      {flow.error ? <ErrorNotice message={flow.error} onRetry={() => flow.analyze(flow.analysis !== null)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  compare: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  head: { paddingVertical: space.xs },
  insight: { flexShrink: 1 },
  label: { width: 98 },
  cell: { flex: 1 },
  real: { fontVariant: ['tabular-nums'] },
  tabular: { fontVariant: ['tabular-nums'] },
  more: { alignSelf: 'flex-start', marginLeft: -space.md },
});
