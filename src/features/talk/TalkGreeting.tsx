import { StyleSheet, View } from 'react-native';

import { Button, Chip, Icon, Text, radius, space, useTheme } from '@/ui';

import { openClaudeChat } from './claudeLink';
import { FadeIn } from './motion';
import { EXAMPLE_PROMPTS } from './talkSession';

export interface TalkGreetingProps {
  /** Hide the examples while the mic is live. */
  showExamples: boolean;
  /** Examples from the athlete's days (`examplePrompts`); default: the generic ones. */
  examples?: readonly string[];
  onPick: (text: string) => void;
}

/** Empty conversation: one question and up to three examples; a tap sends one. */
export function TalkGreeting({ showExamples, examples = EXAMPLE_PROMPTS, onPick }: TalkGreetingProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.root}>
      <FadeIn index={0} style={styles.intro}>
        <View style={[styles.mark, { backgroundColor: colors.accentSoft }]} accessibilityElementsHidden importantForAccessibility="no">
          <Icon name="coach" size={24} color={colors.onAccentSoft} />
        </View>
        <Text variant="display" accessibilityRole="header">
          ¿Qué necesitas hoy?
        </Text>
      </FadeIn>
      <FadeIn index={1}>
        <Text variant="body" color="textMuted">
          Cuéntame lo que sea: cómo estás, un imprevisto, un cambio en tu semana o una duda. Yo lo apunto y ajusto el plan.
        </Text>
      </FadeIn>
      {showExamples ? (
        <FadeIn index={2} style={styles.examples}>
          <View style={styles.chips}>
            {examples.map((prompt) => (
              <Chip key={prompt} label={prompt} onPress={() => onPick(prompt)} />
            ))}
          </View>
        </FadeIn>
      ) : null}
      {showExamples ? (
        <FadeIn index={3} style={styles.claude}>
          <Text variant="caption" color="textMuted">
            Para algo largo, como revisar la semana o planificar un bloque, háblalo con tu Claude: ve tu plan entero.
          </Text>
          <Button
            label="Abrir en Claude"
            variant="ghost"
            size="sm"
            accessibilityHint="Abre un chat nuevo en Claude con tu plan de Road to Ironman"
            onPress={() => void openClaudeChat()}
          />
        </FadeIn>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md, paddingTop: space.xl },
  intro: { gap: space.lg },
  mark: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  examples: { gap: space.sm, marginTop: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  claude: { gap: space.xs, marginTop: space.lg, alignItems: 'flex-start' },
});
