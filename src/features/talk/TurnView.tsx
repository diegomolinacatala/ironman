import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { PlanProposal } from '@/domain/types';
import { Button, Text, radius, space, useTheme } from '@/ui';

import { FadeIn } from './motion';
import { NoteChips } from './NoteChips';
import { ProposalPanel } from './ProposalPanel';
import { QuedadaSuggestionCard } from './QuedadaSuggestionCard';
import { StatusLine } from './StatusLine';
import { resolutionNotice, type ProposalResolution, type TalkChannel, type TalkTurn } from './talkSession';
import type { ProposalDecision } from './useProposalDecision';
import { useWeekPlansDecision } from './useWeekPlansDecision';
import { WeekPlansCard, WeekPlansStatus } from './WeekPlansCard';

/** What you said: ink bubble at the right. */
export function UserBubble({ text, channel }: { text: string; channel: TalkChannel }) {
  const { colors } = useTheme();
  return (
    <View style={styles.userRow}>
      <View
        accessible
        accessibilityLabel={`Tú${channel === 'voice' ? ' (voz)' : ''}: ${text}`}
        style={[styles.userBubble, { backgroundColor: colors.accent }]}>
        <Text variant="body" color="onAccent">
          {text}
        </Text>
      </View>
    </View>
  );
}

/** What the coach says: plain text at the left, no box. */
export function CoachBubble({ children }: { children: ReactNode }) {
  return <View style={styles.coach}>{children}</View>;
}

function ProposalStatus({ proposal, resolution }: { proposal: PlanProposal; resolution: ProposalResolution | null }) {
  if (resolution) return <StatusLine text={resolutionNotice(resolution)} />;
  if (proposal.changes.length === 0) return null;
  if (proposal.status !== 'pending') return <StatusLine text="Propuesta ya revisada." />;
  return (
    <StatusLine
      text="Propuesta sin aplicar."
      action={{ label: 'Revisar', onPress: () => router.push(`/proposal/${encodeURIComponent(proposal.id)}`) }}
    />
  );
}

export interface TurnViewProps {
  turn: TalkTurn;
  /** It was in the conversation when the screen opened (nothing fades on opening). */
  restored?: boolean;
  /** The latest answer is the hero of the screen (and the only one that shows its quedada card). */
  latest: boolean;
  /** Its proposal is waiting for "Aplicar cambios" / "Ahora no". */
  open: boolean;
  decision: ProposalDecision;
  speaking: boolean;
  onListen: () => void;
  onStopSpeaking: () => void;
}

/**
 * One exchange: what you said and what your coach answered, with its plan changes, the weeks it
 * suggests for Plan › General and a quedada. One primary action: proposal > general plan > quedada.
 */
export function TurnView({ turn, restored = false, latest, open, decision, speaking, onListen, onStopSpeaking }: TurnViewProps) {
  const { response } = turn;
  const proposal = response.proposal;
  const weekPlans = useWeekPlansDecision(response);
  const hasWeekPlans = weekPlans.suggestion.rows.length > 0;
  const weekPlansOpen = latest && hasWeekPlans && weekPlans.status === 'open';
  return (
    <View style={styles.turn}>
      <UserBubble text={turn.text} channel={turn.channel} />
      <FadeIn style={styles.reply} still={restored}>
        <CoachBubble>
          <Text variant="body" selectable accessibilityLabel={`Tu coach: ${response.reply}`}>
            {response.reply}
          </Text>
          <View style={styles.row}>
            <Button
              label={speaking ? 'Parar' : 'Escuchar'}
              variant="ghost"
              size="sm"
              accessibilityHint={speaking ? 'Deja de leer la respuesta' : 'Lee la respuesta en voz alta'}
              onPress={speaking ? onStopSpeaking : onListen}
            />
            {response.engine === 'rules' && !response.instant ? (
              <Text variant="caption" color="textMuted" style={styles.flex}>
                Modo sin IA
              </Text>
            ) : null}
          </View>
          <NoteChips memory={response.memory ?? []} lifeEvent={response.lifeEvent ?? null} />
        </CoachBubble>
        {proposal && open ? <ProposalPanel proposal={proposal} decision={decision} /> : null}
        {proposal && !open ? <ProposalStatus proposal={proposal} resolution={turn.resolution} /> : null}
        {weekPlansOpen ? <WeekPlansCard decision={weekPlans} quiet={open} /> : null}
        {hasWeekPlans && weekPlans.status !== 'open' ? <WeekPlansStatus decision={weekPlans} /> : null}
        {latest && response.quedada ? <QuedadaSuggestionCard quedada={response.quedada} quiet={open || weekPlansOpen} /> : null}
      </FadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  turn: { gap: space.md },
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingLeft: space.xxxl },
  userBubble: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
    borderRadius: radius.xl,
    borderBottomRightRadius: radius.sm,
    maxWidth: '100%',
  },
  reply: { gap: space.md },
  coach: { gap: space.xs, paddingRight: space.lg },
  row: { marginLeft: -space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  flex: { flex: 1 },
});
