import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export interface AppearProps {
  /** Ignored: sections no longer stagger in (docs/DESIGN.md §4). */
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Retired entrance: a plain `View`, kept so existing screens keep compiling. */
export function Appear({ children, style }: AppearProps) {
  return <View style={style}>{children}</View>;
}
