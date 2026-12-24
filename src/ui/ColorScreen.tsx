import { useId, type ReactNode } from 'react';
import { RefreshControl, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type { Sport } from '@/domain/types';

import { headerLanes, headerTones, type HeaderTones } from './header';
import { Lanes } from './Lanes';
import { usePullToRefresh } from './pullToRefresh';
import { Text } from './Text';
import { continuous, gutter, radius, sectionGap, space, useTheme } from './theme';

/** Height of the compact bar that takes over from the header on scroll (iOS navigation bar). */
const COMPACT_BAR = 44;
const TITLE_FADE: [number, number] = [8, 44];
const BAR_FADE: [number, number] = [30, 56];
/** Colour above the header, seen only while the athlete pulls to refresh. */
const OVERSCROLL = 1000;
const MAX_WIDTH = 720;

export interface ColorScreenProps {
  /** Large title at the top left, and the title of the compact bar. */
  title: string;
  /** Sport whose colour fills the header. */
  tone: Sport;
  /** Replaces the large title (for example a week with its arrows). */
  titleRow?: ReactNode;
  /** Buttons at the right of the title. */
  headerRight?: ReactNode;
  /** What the screen is about, on the colour, in `colors.text`. */
  header?: ReactNode;
  /** The rest, on the sheet that rises over the header. */
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Style of the sheet content (gap, bottom room). */
  contentStyle?: StyleProp<ViewStyle>;
}

function HeaderBackground({ tones, lanes }: { tones: HeaderTones; lanes: readonly [string, string, string] }) {
  // SVG ids are global on the web: one per header, without the characters `useId` adds.
  const id = `header-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [from, mid, to] = tones;
  return (
    <View style={styles.background} testID="color-header" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="0.6" stopColor={mid} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <Lanes color={lanes} />
    </View>
  );
}

/**
 * Hoy, Plan and Juntos: a pastel header with the one thing that matters now, and a rounded sheet
 * with the rest over it. Same scrolling, title and pull-to-refresh as `Screen`; the compact bar
 * keeps the colour, so the screen is still itself halfway down.
 */
export function ColorScreen({ title, tone, titleRow, headerRight, header, children, onRefresh, refreshing = false, contentStyle }: ColorScreenProps) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const tones = headerTones(tone, isDark);
  const pull = usePullToRefresh(onRefresh, refreshing);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });
  const titleStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, TITLE_FADE, [1, 0], Extrapolation.CLAMP) }));
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, BAR_FADE, [0, 1], Extrapolation.CLAMP) }));

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="never"
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.text} progressViewOffset={insets.top} />
          ) : undefined
        }>
        <View style={{ paddingTop: insets.top + space.md }}>
          <View style={[styles.overscroll, { backgroundColor: tones[0] }]} />
          <HeaderBackground tones={tones} lanes={headerLanes(isDark)} />
          <View style={[styles.column, styles.header]}>
            <View style={styles.titleRow}>
              <Animated.View style={[styles.title, titleStyle]}>
                {titleRow ?? (
                  <Text variant="display" accessibilityRole="header" numberOfLines={2}>
                    {title}
                  </Text>
                )}
              </Animated.View>
              {headerRight ? <View style={styles.right}>{headerRight}</View> : null}
            </View>
            {header}
          </View>
        </View>
        <View style={[styles.sheet, { backgroundColor: colors.bg }]}>
          <View style={[styles.column, styles.content, { paddingBottom: insets.bottom + space.xxxl }, contentStyle]}>{children}</View>
        </View>
      </Animated.ScrollView>
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.compactBar, { height: insets.top + COMPACT_BAR, paddingTop: insets.top, backgroundColor: tones[1] }, barStyle]}>
        <Text variant="heading" numberOfLines={1}>
          {title}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: gutter },
  background: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  overscroll: { position: 'absolute', left: 0, right: 0, top: -OVERSCROLL, height: OVERSCROLL },
  // The sheet covers the last `radius.sheet` points of the header.
  header: { gap: space.lg, paddingBottom: radius.sheet + space.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: 44 },
  title: { flexShrink: 1 },
  right: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  sheet: { marginTop: -radius.sheet, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, ...continuous },
  content: { gap: sectionGap, paddingTop: space.lg },
  compactBar: { pointerEvents: 'none', position: 'absolute', left: 0, right: 0, top: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxxl },
});
