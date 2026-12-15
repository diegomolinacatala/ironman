import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatWeekRange } from '@/domain/dates';
import type { PlanProposal } from '@/domain/types';
import { Text, space } from '@/ui';

import { changeCountLabel, proposalStatusLabel, splitSummary } from './labels';

/** Headline of the proposal (first sentence; the rest after «Leer más») and one line of data. */
export function ProposalHeader({ proposal }: { proposal: PlanProposal }) {
  const [more, setMore] = useState(false);
  const { headline, rest } = splitSummary(proposal.summary);
  const data = [formatWeekRange(proposal.weekStart), changeCountLabel(proposal.changes.length)];
  if (proposal.status !== 'pending') data.push(proposalStatusLabel(proposal.status));
  return (
    <View style={styles.wrap}>
      <Text variant="caption" color="textMuted">
        {data.join(' · ')}
      </Text>
      {headline ? (
        <Text variant="title" accessibilityRole="header">
          {headline}
        </Text>
      ) : null}
      {rest ? (
        more ? (
          <Text variant="callout" color="textMuted">
            {rest}
          </Text>
        ) : (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setMore(true)} style={styles.more}>
            <Text variant="callout" color="accentInk">
              Leer más
            </Text>
          </Pressable>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  more: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
});
