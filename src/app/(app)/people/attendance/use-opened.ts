"use client";

import { useCallback, useState } from "react";

/**
 * What a dialog is about, and whether it is open.
 *
 * The value outlives the closing, so a dialog can leave the way it came with its
 * own words still in it. Each opening has a new `key`, so a form given it starts
 * from what it was opened on: seeded once at mount, an edit form opened on a
 * second record showed the first one's fields.
 */
export function useOpened<T>(): {
  value: T | null;
  open: boolean;
  key: number;
  show: (value: T) => void;
  hide: () => void;
} {
  const [state, setState] = useState<{
    value: T | null;
    open: boolean;
    key: number;
  }>({ value: null, open: false, key: 0 });

  const show = useCallback(
    (value: T) => setState((was) => ({ value, open: true, key: was.key + 1 })),
    [],
  );
  const hide = useCallback(
    () => setState((was) => ({ ...was, open: false })),
    [],
  );
  return { ...state, show, hide };
}
