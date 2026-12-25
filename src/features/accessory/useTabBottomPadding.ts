import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BUDDY_MARGIN, BUDDY_SIZE } from '@/features/buddy/buddyModel';

/** Leaves the last row of a tab above the coach figure and, on iOS 26, above the floating tab bar. */
export function useTabBottomPadding(): number {
  const insets = useSafeAreaInsets();
  const floatingBar = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26 ? 64 : 0;
  return insets.bottom + floatingBar + BUDDY_SIZE + 2 * BUDDY_MARGIN;
}
