import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export interface AppearProps {
  children: ReactNode;
  /** Ignored: blocks no longer stagger in (docs/DESIGN.md §4). */
  index?: number;
  style?: StyleProp<ViewStyle>;
}

/** Retired entrance: a plain `View`, kept so the onboarding steps keep compiling. */
export function Appear({ children, style }: AppearProps) {
  return <View style={style}>{children}</View>;
}
