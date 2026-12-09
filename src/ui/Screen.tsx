import type { ReactNode } from 'react';
import { RefreshControl, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePullToRefresh } from './pullToRefresh';
import { Text } from './Text';
import { space, useTheme } from './theme';

/** Height of the compact bar that takes over from the large title (iOS navigation bar). */
const COMPACT_BAR = 44;
/** Scroll offsets (pt) where the large title fades out and the compact bar fades in. */
const TITLE_FADE: [number, number] = [8, 44];
const BAR_FADE: [number, number] = [30, 56];

export interface ScreenProps {
  children: ReactNode;
  /** Large title (`display`, sentence case) at the top of the scroll content. */
  title?: string;
  /** Small context line above the title in `textMuted` (e.g. "Semana 43"). */
  overline?: string;
  /** Element rendered at the right of the title row (buttons). */
  headerRight?: ReactNode;
  /** Scrollable by default; set false for screens managing their own list. */
  scroll?: boolean;
  /** Fixed element pinned to the bottom (e.g. a primary CTA). */
  footer?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Set when the screen is presented inside a native header/sheet (skips top inset). */
  inSheet?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Accessible label of the screen region. */
  accessibilityLabel?: string;
}

/**
 * Base screen: paper / night background, safe areas, optional large title and
 * pull-to-refresh. Content gets a 16 pt side gutter and 16 pt between blocks
 * (section headers add 8 pt on top, so sections sit 24 pt apart).
 * The header sits 12 pt below the safe area and 20 pt above the first block.
 */
export function Screen({
  children,
  title,
  overline,
  headerRight,
  scroll = true,
  footer,
  onRefresh,
  refreshing = false,
  inSheet = false,
  contentStyle,
  accessibilityLabel,
}: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const top = inSheet ? space.lg : insets.top + space.md;
  // Background refetches never move the screen: the spinner only follows the athlete's pull.
  const pull = usePullToRefresh(onRefresh, refreshing);
  // Large title → compact bar (Apple): only on top-level screens that own their title.
  const compactBar = scroll && !inSheet && Boolean(title);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  const largeTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, TITLE_FADE, [1, 0], Extrapolation.CLAMP),
  }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, BAR_FADE, [0, 1], Extrapolation.CLAMP),
  }));

  const header =
    title || overline || headerRight ? (
      <View style={styles.header}>
        <View style={styles.headerText}>
          {overline ? (
            <Text variant="overline" color="textMuted">
              {overline}
            </Text>
          ) : null}
          {title ? (
            <Animated.View style={compactBar ? largeTitleStyle : undefined}>
              <Text variant="display" accessibilityRole="header" numberOfLines={2}>
                {title}
              </Text>
            </Animated.View>
          ) : null}
        </View>
        {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
      </View>
    ) : null;

  const padding = { paddingTop: top, paddingBottom: (footer ? 96 : insets.bottom + space.xxxl) };

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} accessibilityLabel={accessibilityLabel}>
      {scroll ? (
        <Animated.ScrollView
          onScroll={compactBar ? onScroll : undefined}
          scrollEventThrottle={16}
          contentContainerStyle={[styles.content, padding, contentStyle]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          // Native scroll-to-focused-input and bottom inset when the keyboard opens (iOS).
          automaticallyAdjustKeyboardInsets
          // Native headers on iOS 26+ are transparent (Liquid Glass): let iOS inset content below them.
          contentInsetAdjustmentBehavior={inSheet ? 'automatic' : 'never'}
          refreshControl={
            onRefresh ? <RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.textMuted} /> : undefined
          }>
          {header}
          {children}
        </Animated.ScrollView>
      ) : (
        <View style={[styles.content, styles.fill, padding, contentStyle]}>
          {header}
          {children}
        </View>
      )}
      {compactBar ? (
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[
            styles.compactBar,
            { height: insets.top + COMPACT_BAR, paddingTop: insets.top, backgroundColor: colors.bg, borderBottomColor: colors.border },
            barStyle,
          ]}>
          <Text variant="heading" numberOfLines={1}>
            {title}
          </Text>
        </Animated.View>
      ) : null}
      {footer ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: insets.bottom + space.md, backgroundColor: colors.bg, borderTopColor: colors.border },
          ]}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  content: { paddingHorizontal: space.lg, gap: space.lg, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: space.md,
    marginBottom: space.xs,
  },
  headerText: { flex: 1, gap: space.xxs },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.xxs },
  compactBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xxxl,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
