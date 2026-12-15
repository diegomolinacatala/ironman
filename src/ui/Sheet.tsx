import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton } from './Button';
import { timing } from './motion';
import { Text } from './Text';
import { continuous, gutter, radius, space, useTheme } from './theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Small muted line above the title. Prefer data («mié 16, 19:00»). */
  overline?: string;
  children: ReactNode;
  /** Pinned under the scrollable content: the sheet's one primary action. */
  footer?: ReactNode;
  /** Label of a quiet dismiss button under the footer. Off by default (swipe or ✕ closes). */
  cancelLabel?: string | null;
  testID?: string;
}

/** Share of the panel height past which a drag closes the sheet, and the flick speed (pt/s). */
export const SHEET_CLOSE_FRACTION = 0.25;
export const SHEET_FLICK_VELOCITY = 800;
const MAX_HEIGHT = '88%';

/** True when a drag of `distance` pt (at `velocity` pt/s) over a panel `height` pt tall must close it. */
export function shouldCloseSheet(distance: number, velocity: number, height: number): boolean {
  'worklet';
  return distance > height * SHEET_CLOSE_FRACTION || velocity > SHEET_FLICK_VELOCITY;
}

/**
 * The only bottom sheet (§4, §6). RN `Modal` with `animationType="none"`: the backdrop fades and
 * the panel slides as two separate timings (320 ms in, 240 ms out), and the modal unmounts after
 * the exit. Dragging the grabber or header follows the finger; past 25 % or on a flick it closes,
 * otherwise it returns. Keyboard aware, safe areas, max height 88 %, scrollable content, pinned
 * footer. Works on iOS, Android and web.
 */
export function Sheet({ visible, onClose, title, overline, children, footer, cancelLabel = null, testID }: SheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { height: screen } = useWindowDimensions();

  const [mounted, setMounted] = useState(visible);
  const backdrop = useSharedValue(0);
  const offset = useSharedValue(screen);
  const panelHeight = useSharedValue(screen * 0.5);
  const visibleRef = useRef(visible);

  const unmountIfHidden = useCallback(() => {
    if (!visibleRef.current) setMounted(false);
  }, []);

  useEffect(() => {
    visibleRef.current = visible;
    if (visible) {
      setMounted(true);
      backdrop.value = reduced ? 1 : withTiming(1, timing.sheetIn);
      offset.value = reduced ? 0 : withTiming(0, timing.sheetIn);
    } else if (reduced) {
      backdrop.value = 0;
      offset.value = screen;
      setMounted(false);
    } else {
      backdrop.value = withTiming(0, timing.sheetOut);
      offset.value = withTiming(screen, timing.sheetOut, (finished) => {
        if (finished) runOnJS(unmountIfHidden)();
      });
    }
  }, [visible, reduced, screen, backdrop, offset, unmountIfHidden]);

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onUpdate: (event) => {
      'worklet';
      offset.value = Math.max(0, event.translationY);
    },
    onDeactivate: (event) => {
      'worklet';
      if (shouldCloseSheet(event.translationY, event.velocityY, panelHeight.value)) {
        runOnJS(onClose)();
      } else {
        offset.value = withTiming(0, timing.sheetIn);
      }
    },
  });

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.root} testID={testID}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, backdropStyle]} />
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={StyleSheet.absoluteFill} />
          <Animated.View
            accessibilityViewIsModal
            onLayout={(event) => {
              panelHeight.value = event.nativeEvent.layout.height;
            }}
            style={[styles.panel, { backgroundColor: colors.surface, paddingBottom: insets.bottom + space.lg }, panelStyle]}>
            <GestureDetector gesture={pan}>
              <View collapsable={false}>
                <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
                <View style={styles.header}>
                  <View style={styles.headerText}>
                    {overline ? (
                      <Text variant="caption" color="textMuted" numberOfLines={1}>
                        {overline}
                      </Text>
                    ) : null}
                    <Text variant="title" accessibilityRole="header">
                      {title}
                    </Text>
                  </View>
                  <IconButton icon="close" accessibilityLabel="Cerrar" variant="filled" size={36} onPress={onClose} />
                </View>
              </View>
            </GestureDetector>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
            {footer || cancelLabel ? (
              <View style={styles.footer}>
                {footer}
                {cancelLabel ? <Button label={cancelLabel} variant="ghost" onPress={onClose} fullWidth /> : null}
              </View>
            ) : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  panel: {
    maxHeight: MAX_HEIGHT,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    ...continuous,
    paddingHorizontal: gutter,
    paddingTop: space.sm,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: space.md },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginBottom: space.lg },
  headerText: { flex: 1, gap: 2 },
  scroll: { flexGrow: 0 },
  content: { gap: space.lg, paddingBottom: space.md },
  footer: { paddingTop: space.md, gap: space.xs },
});
