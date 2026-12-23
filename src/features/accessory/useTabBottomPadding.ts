import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { space } from '@/ui';

/**
 * Our scroll views use explicit insets. Leave the last row above the floating iOS tab bar and, with `room`, above what
 * floats there (the coach): it can always be scrolled into the clear.
 */
export function useTabBottomPadding(room = 0): number | undefined {
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26) return insets.bottom + 64 + room;
  return room > 0 ? insets.bottom + space.xxxl + room : undefined;
}
