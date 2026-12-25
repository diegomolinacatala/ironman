import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/features/account/BrandMark';
import { Button, ErrorNotice, IconButton, Text, space, useTheme, type IconName } from '@/ui';

import type { OnboardingStep } from './onboardingModel';

export interface StepAction {
  label: string;
  onPress: () => void;
  icon?: IconName;
  iconRight?: IconName;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
}

/** Navigation handed to every step by the onboarding flow. */
export interface StepNav {
  step: OnboardingStep;
  index: number;
  total: number;
  /** How much of this step is done (0..1), when it takes several screens. */
  part?: number;
  next: () => void;
  /** Undefined where going back is not offered (first step, plan step). */
  back?: () => void;
}

export interface StepLayoutProps {
  nav: StepNav;
  /** Something is in flight: hides "Atrás". */
  busy?: boolean;
  /** The one primary action, pinned at the bottom (or a custom element such as the iOS paste control). */
  primary: StepAction | ReactElement;
  /** Low-emphasis text action under the primary one. */
  secondary?: StepAction | null;
  /** What stops the primary action: next to it, where it is always seen. */
  error?: string | null;
  /** Overrides the step title (e.g. once the plan is ready); '' = none, the content brings its own. */
  title?: string;
  children: ReactNode;
}

function isAction(value: StepAction | ReactElement): value is StepAction {
  return !isValidElement(value);
}

/**
 * Shell of an onboarding step: back + progress at the top, a clear heading
 * (the title; no subtitle unless it carries data), the step body (scrolls,
 * keyboard-aware) and ONE primary action pinned above the bottom safe area,
 * with at most one quiet secondary action under it.
 */
export function StepLayout({ nav, busy = false, primary, secondary, error, title, children }: StepLayoutProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const onBack = busy ? undefined : nav.back;

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.top, { paddingTop: insets.top + space.sm }]}>
        <View style={styles.backSlot}>
          {onBack ? <IconButton icon="chevronLeft" variant="filled" size={44} accessibilityLabel="Atrás" onPress={onBack} /> : null}
        </View>
        <StepProgress index={nav.index} total={nav.total} part={nav.part} />
      </View>
      <ScrollView
        key={nav.step.id}
        style={styles.flex}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive">
        <StepHeading step={nav.step} title={title} />
        {children}
      </ScrollView>
      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + space.md, backgroundColor: colors.bg, borderTopColor: colors.border },
        ]}>
        {error ? <ErrorNotice message={error} /> : null}
        {isAction(primary) ? <Button {...primary} size="lg" fullWidth /> : primary}
        {secondary ? <Button {...secondary} variant="ghost" fullWidth /> : null}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Segmented bar: done and current steps in the brand colour (the current one up to `part`), the rest as hairline tracks. */
export function StepProgress({ index, total, part = 1 }: { index: number; total: number; part?: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.progressWrap}>
      <View
        style={styles.progress}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`Paso ${index + 1} de ${total}`}
        accessibilityValue={{ min: 1, max: total, now: index + 1 }}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.segment, { backgroundColor: colors.border }]}>
            {i <= index ? <View style={[styles.fill, { width: `${(i < index ? 1 : part) * 100}%`, backgroundColor: colors.accent }]} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

function StepHeading({ step, title }: { step: OnboardingStep; title?: string }) {
  if (title === '') return null;
  return (
    <View style={styles.heading}>
      {/* The first step introduces the brand: the mark above the title. */}
      {step.id === 'welcome' ? <BrandMark size={MARK_SIZE} /> : null}
      <Text variant="display" accessibilityRole="header">
        {title ?? step.title}
      </Text>
    </View>
  );
}

const MARK_SIZE = 56;

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  backSlot: { width: 44, height: 44, justifyContent: 'center' },
  progressWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  progress: { flex: 1, flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  scroll: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.xl,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  heading: { gap: space.lg },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    gap: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
});
