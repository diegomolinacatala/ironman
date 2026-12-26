import { StyleSheet } from 'react-native';

import { remainingLabel } from '@/features/stress/breathingModel';
import { Text, fonts } from '@/ui';

import type { SessionDriver } from './driver';
import { digits } from './sessionModel';
import { useSecondsLeft } from './useSecondsLeft';

/** Width of a tabular digit of Barlow, as a share of its size. */
const DIGIT = 0.56;

/** The biggest size at which a text of digits fits. */
export const digitSize = (text: string, w: number, h: number): number => Math.floor(Math.min(w / (text.length * DIGIT), h / 1.05));

export interface CountdownProps {
  driver: Pick<SessionDriver, 'state' | 'me' | 'now'>;
  sec: number;
  /** Room for it. */
  w: number;
  h: number;
  color: string;
}

/** The seconds left, as big as there is room. The size is that of the whole time, so it does not jump on the way. */
export function Countdown({ driver, sec, w, h, color }: CountdownProps) {
  const left = useSecondsLeft(driver, sec);
  const size = digitSize(digits(sec).length > 2 ? '0:00' : '00', w, h);
  return (
    <Text maxFontSizeMultiplier={1} numberOfLines={1} accessibilityRole="timer" accessibilityLabel={`Quedan ${remainingLabel(left)}`} align="center" style={[styles.digits, { color, fontSize: size, lineHeight: Math.round(size * 1.05) }]}>
      {digits(left)}
    </Text>
  );
}

/** «Primer lado» and, from the half, «Segundo lado». */
export function SideLabel({ driver, sec, color }: Pick<CountdownProps, 'driver' | 'sec' | 'color'>) {
  const left = useSecondsLeft(driver, sec);
  return (
    <Text variant="heading" align="center" style={{ color }}>
      {left > sec / 2 ? 'Primer lado' : 'Segundo lado'}
    </Text>
  );
}

const styles = StyleSheet.create({ digits: { flexShrink: 0, fontFamily: fonts.numeric, fontVariant: ['tabular-nums'] } });
