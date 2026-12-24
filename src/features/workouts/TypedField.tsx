import { useState } from 'react';

import { useDebouncedValue } from '@/features/social/useDebouncedValue';
import { TextField } from '@/ui';

export interface TypedFieldProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  /** Understands what was typed, in any of its usual forms; null when it cannot. */
  parse: (text: string) => T | null;
  /** True when more typing would not change the meaning («28/1» may still become «28/12/2026»). */
  isComplete: (text: string) => boolean;
  /** How the value is written in the field. */
  format: (value: T) => string;
  /** What was understood, in full («domingo, 16 de mayo»). */
  describe?: (value: T) => string;
  /**
   * Text it cannot read stays in the field and is passed on, for forms that check it when saving.
   * Without it the field goes back to the saved value.
   */
  keepUnreadable?: boolean;
  placeholder: string;
  accessibilityLabel?: string;
}

/** A pause this long means they have finished writing: only then is it a mistake. */
const TYPING_PAUSE_MS = 700;

/**
 * Typed date / time (web). It takes the usual ways of writing it and tidies the text on leaving the
 * field, so what is shown is always what will be saved. It passes the value on once it is complete
 * or on leaving the field, and follows `value` when the parent changes it ("Hasta" moved by "Desde").
 */
export function TypedField<T extends string>(props: TypedFieldProps<T>) {
  const { label, value, onChange, parse, isComplete, format, describe, keepUnreadable = false, placeholder, accessibilityLabel } = props;
  const [text, setText] = useState<string>(() => format(value));
  const [synced, setSynced] = useState<T>(value);
  const settled = useDebouncedValue(text, TYPING_PAUSE_MS);
  if (value !== synced) {
    // Derived state: adopt external changes during render (no effect round-trip).
    setSynced(value);
    if (parse(text) !== value) setText(format(value));
  }
  const parsed = parse(text);
  const invalid = settled === text && text.trim().length > 0 && parsed === null;

  const leave = () => {
    if (parsed !== null) {
      setText(format(parsed));
      if (parsed !== value) onChange(parsed);
    } else if (!keepUnreadable) {
      setText(format(value));
    }
  };

  return (
    <TextField
      label={label}
      value={text}
      placeholder={placeholder}
      autoCapitalize="none"
      autoCorrect={false}
      accessibilityLabel={accessibilityLabel}
      error={invalid ? `No lo entiendo. Prueba con ${placeholder}` : null}
      hint={parsed !== null && describe ? describe(parsed) : undefined}
      valid={parsed !== null}
      onChangeText={(next) => {
        setText(next);
        const understood = parse(next);
        // A form that checks the text always gets it, or it would save the date from before.
        if (keepUnreadable) onChange(understood ?? (next as T));
        else if (understood !== null && isComplete(next)) onChange(understood);
      }}
      onBlur={leave}
    />
  );
}
