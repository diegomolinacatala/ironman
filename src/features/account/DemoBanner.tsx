import { Button, Text } from '@/ui';

export interface DemoBannerProps {
  onEnter?: () => void;
  loading?: boolean;
  /** What the demo means in this screen (e.g. the calendar link does not work without a server). */
  message?: string;
}

/** With `onEnter`, the demo entry is one text button; without it, a caption. */
export function DemoBanner({ onEnter, loading = false, message }: DemoBannerProps) {
  if (onEnter) return <Button label="Entrar en modo demo" variant="ghost" loading={loading} onPress={onEnter} fullWidth />;
  return message ? (
    <Text variant="caption" color="textMuted" accessibilityRole="summary">
      {message}
    </Text>
  ) : null;
}
