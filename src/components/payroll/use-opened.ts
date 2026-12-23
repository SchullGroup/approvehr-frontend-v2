"use client";

import { useCallback, useId, useState } from "react";

/**
 * A pop-up about one thing: a claim, a payment, an allowance.
 *
 * It keeps what the pop-up was about while it closes, so it leaves the way it
 * arrived instead of vanishing, and changes `key` each time one is opened, so a
 * form never opens holding what was typed into the last one.
 *
 *     const paying = useOpened<Claim>();
 *     {paying.about && (
 *       <MarkPaidModal key={paying.key} open={paying.open} claim={paying.about}
 *         onClose={paying.close} />
 *     )}
 */
export function useOpened<T>() {
  const id = useId();
  const [state, setState] = useState<{
    about: T | null;
    open: boolean;
    key: number;
  }>({ about: null, open: false, key: 0 });
  const show = useCallback(
    (about: T) => setState((was) => ({ about, open: true, key: was.key + 1 })),
    [],
  );
  const close = useCallback(
    () => setState((was) => (was.open ? { ...was, open: false } : was)),
    [],
  );
  /* Its own prefix, so two pop-ups side by side never share a key. */
  return { ...state, key: `${id}${String(state.key)}`, show, close };
}
