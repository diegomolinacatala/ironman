import { useCallback, useState } from 'react';

interface State<T> {
  value: T | null;
  visible: boolean;
  opening: number;
}

export interface SheetTarget<T> {
  /** What the sheet is about. It stays after `close`, so the content does not go blank while the sheet slides out. */
  value: T | null;
  visible: boolean;
  /** Changes on every opening: use it as the sheet's `key` to start with a clean form. */
  key: number;
  open: (value: T) => void;
  close: () => void;
}

/** State of a sheet that opens for something (a session, a meal). Never unmount the sheet to close it: the exit would be cut. */
export function useSheetTarget<T>(): SheetTarget<T> {
  const [state, setState] = useState<State<T>>({ value: null, visible: false, opening: 0 });
  const open = useCallback((value: T) => setState((prev) => ({ value, visible: true, opening: prev.opening + 1 })), []);
  const close = useCallback(() => setState((prev) => ({ ...prev, visible: false })), []);
  return { value: state.value, visible: state.visible, key: state.opening, open, close };
}
