import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** VoiceOver is on: the coach does not say what it already reads. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => subscription.remove();
  }, []);
  return on;
}
