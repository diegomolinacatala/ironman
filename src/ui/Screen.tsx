import { useState, type ReactElement, type ReactNode, type Ref } from 'react';
import { RefreshControl, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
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
import { gutter, sectionGap, space, useTheme } from './theme';

/** Height of the compact bar that takes over from the large title (iOS navigation bar). */
const COMPACT_BAR = 44;
/** Scroll offsets (pt) where the large title fades out and the compact bar fades in. */
const TITLE_FADE: [number, number] = [8, 44];
const BAR_FADE: [number, number] = [30, 56];
/** Room kept under the content for a pinned footer until its real height is measured. */
const FOOTER_ROOM = 96;

export interface ScreenProps {
  children: ReactNode;
  /** Large title (`display`, sentence case) at the top of the scroll content. */
  title?: string;
  /** Small muted line above the title (`caption`). Prefer putting it under the title as data. */
  overline?: string;
  /** Element rendered at the right of the title row (buttons). */
  headerRight?: ReactNode;
  /**
   * A long list instead of the scroll view: return an `Animated.FlatList` with these props. The title
   * and `children` go above the rows, 32 pt between all of them; the rest works as in any screen.
   */
  renderList?: (props: ScrollViewProps & { ListHeaderComponent: ReactElement }) => ReactElement;
  /** Scrollable by default; set false for screens managing their own list. */
  scroll?: boolean;
  /** Fixed element pinned to the bottom (e.g. a primary CTA). */
  footer?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Set when the screen is presented inside a native header/sheet (skips top inset). */
  inSheet?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Ref of the scroll view, for screens that scroll to a block by themselves (`scrollTo`). */
  scrollRef?: Ref<Animated.ScrollView>;
  /** Accessible label of the screen region. */
  accessibilityLabel?: string;
}

/**
 * Base screen: `bg` canvas, safe areas, optional large title (`display`) and pull-to-refresh.
 * Content gets a 20 pt side gutter and 32 pt between its children (the sections); a title sits
 * 20 pt above the first one. The compact bar takes over from the large title on scroll.
 */
export function Screen({
  children,
  title,
  overline,
  headerRight,
  scroll = true,
  renderList,
  footer,
  onRefresh,
  refreshing = false,
  inSheet = false,
  contentStyle,
  scrollRef,
  accessibilityLabel,
}: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const top = inSheet ? space.lg : insets.top + space.md;
  // Background refetches never move the screen: the spinner only follows the athlete's pull.
  const pull = usePullToRefresh(onRefresh, refreshing);
  // Large title → compact bar (Apple): only on top-level screens that own their title.
  const compactBar = scroll && !inSheet && Boolean(title);
  const [footerHeight, setFooterHeight] = useState(0);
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

  const padding = { paddingTop: top, paddingBottom: footer ? Math.max(FOOTER_ROOM, footerHeight) : insets.bottom + space.xxxl };

  const scrollProps: ScrollViewProps = {
    onScroll: compactBar ? onScroll : undefined,
    scrollEventThrottle: 16,
    contentContainerStyle: [styles.content, padding, contentStyle],
    keyboardShouldPersistTaps: 'handled',
    keyboardDismissMode: 'interactive',
    // Native scroll-to-focused-input and bottom inset when the keyboard opens (iOS).
    automaticallyAdjustKeyboardInsets: true,
    // Native headers on iOS 26+ are transparent (Liquid Glass): let iOS inset content below them.
    contentInsetAdjustmentBehavior: inSheet ? 'automatic' : 'never',
    refreshControl: onRefresh ? <RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.textMuted} /> : undefined,
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]} accessibilityLabel={accessibilityLabel}>
      {renderList ? (
        renderList({
          ...scrollProps,
          ListHeaderComponent: (
            <View style={styles.listHeader}>
              {header}
              {children}
            </View>
          ),
        })
      ) : scroll ? (
        <Animated.ScrollView ref={scrollRef} {...scrollProps}>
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
            { height: insets.top + COMPACT_BAR, paddingTop: insets.top, backgroundColor: colors.bg },
            barStyle,
          ]}>
          <Text variant="heading" numberOfLines={1}>
            {title}
          </Text>
        </Animated.View>
      ) : null}
      {footer ? (
        <View
          testID="screen-footer"
          onLayout={(event) => setFooterHeight(Math.ceil(event.nativeEvent.layout.height))}
          style={[
            styles.footer,
            { paddingBottom: insets.bottom + space.md, backgroundColor: colors.bg },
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
  content: { paddingHorizontal: gutter, gap: sectionGap, width: '100%', maxWidth: 720, alignSelf: 'center' },
  listHeader: { gap: sectionGap },
  header: {
    flexDirection: 'row',
    // The buttons line up with the first line of a title that takes two.
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.md,
    marginBottom: -space.md,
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
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: gutter,
    paddingTop: space.md,
  },
});
