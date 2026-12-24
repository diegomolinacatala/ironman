import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View, useWindowDimensions, type PanResponderGestureState } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/data/context';
import { useWorkouts } from '@/data/queries';
import { sportLabel } from '@/domain/labels';
import { openTalk } from '@/features/accessory/coachActions';
import { useToday } from '@/lib/useToday';
import { haptics, timing, usePressMotion, useTheme } from '@/ui';

import { useBuddyLook } from './buddyLook';
import { BUDDY_SIZE, buddyHidden, buddySport, clampPoint, parseBuddyPlace, placeToPoint, pointToPlace, type BuddyPlace } from './buddyModel';
import { CheerBubble } from './CheerBubble';
import { CoachFigure } from './CoachFigure';
import { coachName, coachTitle } from './lookModel';

/** v2 (2026-12-24): everyone starts once from the new corner, above the tab bar. */
export const BUDDY_PLACE_STORAGE_KEY = 'rti.coachBuddy.place.v2';
const DRAG_SLOP = 4;

/**
 * The coach as a small figure floating over every screen: tap to talk, drag to move it, push it
 * past an edge to get it out of the way (it peeks from there; a tap brings it back).
 */
// shortcut: lives in the root view, so iOS sheets (`presentation: 'modal'`) cover it while open;
// wrap it in react-native-screens' FullWindowOverlay if it must float above sheets too.
export function CoachBuddy() {
  const { session } = useAuth();
  const pathname = usePathname();
  if (buddyHidden(pathname, Boolean(session))) return null;
  return <FloatingBuddy cheering={pathname === '/today'} />;
}

/** `cheering`: on Hoy, the only screen where it speaks. */
function FloatingBuddy({ cheering }: { cheering: boolean }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const bounds = useMemo(() => ({ width, height, top, bottom }), [width, height, top, bottom]);
  const reduced = useReducedMotion();
  const look = useBuddyLook();
  const today = useToday();
  const sport = buddySport(useWorkouts({ from: today, to: today }).data ?? []);
  const press = usePressMotion();

  // Null until the remembered place is read, so the figure never jumps after appearing.
  const [place, setPlace] = useState<BuddyPlace | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(BUDDY_PLACE_STORAGE_KEY)
      .catch(() => null)
      .then((raw) => setPlace((chosen) => chosen ?? parseBuddyPlace(raw)));
  }, []);
  const moveTo = useCallback((next: BuddyPlace) => {
    setPlace(next);
    AsyncStorage.setItem(BUDDY_PLACE_STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  /** Last applied `tucked` (null before the first placement, which neither animates nor buzzes). */
  const settled = useRef<boolean | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  /** On the web the browser still sends a click when a drag ends: it must not count as a tap. */
  const dragging = useRef(false);

  useEffect(() => {
    if (!place) return;
    const target = placeToPoint(place, bounds);
    if (settled.current !== null && settled.current !== place.tucked) haptics.tap();
    const first = settled.current === null;
    settled.current = place.tucked;
    if (reduced || first) {
      x.value = target.x;
      y.value = target.y;
    } else {
      x.value = withTiming(target.x, timing.sheetIn);
      y.value = withTiming(target.y, timing.sheetIn);
    }
  }, [place, bounds, reduced, x, y]);

  const pan = useMemo(() => {
    const drop = (g: PanResponderGestureState) => {
      moveTo(pointToPlace({ x: x.value, y: y.value }, bounds, g.vx, g.vy));
      setTimeout(() => {
        dragging.current = false;
      }, 50);
    };
    return PanResponder.create({
      // The figure itself takes taps; a real movement turns the touch into a drag.
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > DRAG_SLOP || Math.abs(g.dy) > DRAG_SLOP,
      onPanResponderGrant: () => {
        dragging.current = true;
        cancelAnimation(x);
        cancelAnimation(y);
        origin.current = { x: x.value, y: y.value };
      },
      onPanResponderMove: (_, g) => {
        const point = clampPoint({ x: origin.current.x + g.dx, y: origin.current.y + g.dy }, bounds);
        x.value = point.x;
        y.value = point.y;
      },
      onPanResponderRelease: (_, g) => drop(g),
      onPanResponderTerminate: (_, g) => drop(g),
    });
  }, [bounds, moveTo, x, y]);

  const position = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));

  if (!place) return null;
  const tucked = place.tucked;
  const toggleTuck = () => moveTo({ ...place, tucked: !tucked });

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.anchor, position]} {...pan.panHandlers}>
        <Pressable
          testID="coach-buddy"
          accessibilityRole="button"
          accessibilityLabel={tucked ? `${coachTitle(look)}, apartado` : `Habla con ${coachName(look)}`}
          accessibilityHint={
            tucked ? 'Toca para traerlo de vuelta' : `Hoy toca ${sportLabel(sport).toLowerCase()}. Arrástralo para moverlo o sácalo por un lado para apartarlo`
          }
          accessibilityActions={[{ name: 'tuck', label: tucked ? 'Traer de vuelta' : 'Apartar' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'tuck') toggleTuck();
          }}
          onPress={() => {
            if (dragging.current) return;
            if (tucked) toggleTuck();
            else openTalk();
          }}
          onPressIn={press.onPressIn}
          onPressOut={press.onPressOut}>
          <Animated.View
            style={[styles.bubble, { backgroundColor: theme.sport(sport).tint }, press.animatedStyle]}>
            <CoachFigure sport={sport} look={look} size={BUDDY_SIZE} />
          </Animated.View>
        </Pressable>
        {cheering && !tucked ? <CheerBubble today={today} place={place} screenWidth={width} dragging={dragging} /> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 0, top: 0, userSelect: 'none' },
  bubble: { width: BUDDY_SIZE, height: BUDDY_SIZE, borderRadius: BUDDY_SIZE / 2 },
});
