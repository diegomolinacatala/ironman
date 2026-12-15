import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useDisclosureOpen } from './disclosureState';
import { haptics } from './haptics';
import { Icon, type IconName } from './Icon';
import { PRESS_OPACITY, timing } from './motion';
import { Text } from './Text';
import { continuous, radius, space, useTheme } from './theme';

export type DisclosureVariant = 'card' | 'plain';

export interface DisclosureProps {
  title: string;
  /** One line shown under the title (data, not a description). */
  summary?: string | null;
  /** Bare glyph before the title (no tile). */
  icon?: IconName;
  /** Glyph colour (default `textMuted`). */
  iconColor?: string;
  /** Ignored: icon tiles are retired (§3). Accepted so old screens compile. */
  iconTint?: string;
  /** Element at the right of the header, before the chevron (a count, a tag…). */
  accessory?: ReactNode;
  defaultOpen?: boolean;
  /** Remembers the user's choice on this device (e.g. `plan.detail`). */
  storageKey?: string;
  /** 'card' = `surface` card, no border (default); 'plain' = header and content on the screen background. */
  variant?: DisclosureVariant;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Optional detail inside a form or a detail screen (never on a tab). One shared value, `progress`
 * (0 closed, 1 open), drives everything: the clipped container is `progress × measured content
 * height` tall, so the siblings below move with it frame by frame because it is real layout, and the
 * chevron turns on the same value. `withTiming` + `easeOut`, 240 ms open / 200 ms close.
 *
 * - The content is measured with `onLayout` in an absolutely positioned inner view, so it keeps its
 *   natural height while the container is clipped.
 * - It unmounts after the close ends, and a toggle mid-animation reverses from the current height.
 * - Content that changes height while open follows without animation (`progress` is 1).
 * - Reduce Motion: instant.
 */
export function Disclosure({
  title,
  summary,
  icon,
  iconColor,
  accessory,
  defaultOpen = false,
  storageKey,
  variant = 'card',
  children,
  style,
  testID,
}: DisclosureProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [stored, setStored] = useDisclosureOpen(storageKey, defaultOpen);
  const [local, setLocal] = useState(defaultOpen);
  const open = storageKey ? stored : local;
  const card = variant === 'card';

  const progress = useSharedValue(open ? 1 : 0);
  const contentHeight = useSharedValue(0);
  // Mounted while open and until the close animation ends.
  const [mounted, setMounted] = useState(open);
  // Open on first render: lay the content out in normal flow until it has been measured, so there is no jump.
  const [measured, setMeasured] = useState(!open);
  const openRef = useRef(open);

  const unmountIfClosed = useCallback(() => {
    if (!openRef.current) setMounted(false);
  }, []);

  useEffect(() => {
    openRef.current = open;
    if (open) {
      setMounted(true);
      progress.value = reduced ? 1 : withTiming(1, timing.foldOpen);
    } else if (reduced) {
      progress.value = 0;
      setMounted(false);
    } else {
      progress.value = withTiming(0, timing.foldClose, (finished) => {
        if (finished) runOnJS(unmountIfClosed)();
      });
    }
  }, [open, reduced, progress, unmountIfClosed]);

  const toggle = () => {
    haptics.tap();
    if (storageKey) setStored(!open);
    else setLocal(!open);
  };

  const onContentLayout = useCallback(
    (event: LayoutChangeEvent) => {
      contentHeight.value = event.nativeEvent.layout.height;
      setMeasured(true);
    },
    [contentHeight],
  );

  const clip = useAnimatedStyle(() => ({ height: progress.value * contentHeight.value }));
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * 180}deg` }] }));
  const flow = mounted && !measured;

  return (
    <View testID={testID} style={[card && [styles.card, { backgroundColor: colors.surface }], style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={summary ? `${title}. ${summary}` : title}
        accessibilityHint={open ? 'Toca para plegar' : 'Toca para desplegar'}
        onPress={toggle}
        style={({ pressed }) => [
          styles.header,
          card ? styles.headerCard : styles.headerPlain,
          pressed && { opacity: PRESS_OPACITY },
        ]}>
        {icon ? <Icon name={icon} size={20} color={iconColor ?? colors.textMuted} /> : null}
        <View style={styles.text}>
          <Text variant={card ? 'bodyStrong' : 'heading'}>{title}</Text>
          {summary ? (
            <Text variant="caption" color="textMuted">
              {summary}
            </Text>
          ) : null}
        </View>
        {accessory}
        <Animated.View style={chevron}>
          <Icon name="chevronDown" size={14} color={colors.textFaint} />
        </Animated.View>
      </Pressable>
      {mounted ? (
        <Animated.View style={[styles.clip, flow ? null : clip]}>
          <View
            onLayout={onContentLayout}
            style={[flow ? styles.flow : styles.measure, card ? styles.bodyCard : styles.bodyPlain]}>
            {children}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, ...continuous, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 },
  headerCard: { paddingHorizontal: space.lg, paddingVertical: space.md },
  headerPlain: { paddingVertical: space.xs },
  text: { flex: 1, gap: 2 },
  clip: { overflow: 'hidden' },
  // Natural height inside a clipped parent: out of flow, pinned to the top and sides.
  measure: { position: 'absolute', top: 0, left: 0, right: 0 },
  flow: {},
  bodyCard: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  bodyPlain: { gap: space.md, paddingTop: space.sm },
});
