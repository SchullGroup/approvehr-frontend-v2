"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * The one primary button of the query page lives in the next-step card at the top, and the form it
 * acts on lives in a tab. This is how the two meet without lifting every field into the screen.
 *
 * The form that owns the next step registers what pressing the button does (`press`: open its
 * confirmation if the form is ready, else take the person to the first empty box) and, optionally,
 * a `note` that the card shows in place of its usual line (what is stopping the form being sent).
 * The screen reads the registration when the button is pressed; nothing here renders.
 */
export type StepHandle = {
  press: () => void;
};

type StepContext = {
  /** What the owning form does when the next-step button is pressed; nothing when none is mounted. */
  press: () => void;
  register: (handle: StepHandle | null) => void;
  note: string | null;
  setNote: (note: string | null) => void;
};

const Context = createContext<StepContext | null>(null);

export function useStepRegistry(): StepContext {
  const handle = useRef<StepHandle | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const register = useCallback((next: StepHandle | null) => {
    handle.current = next;
  }, []);
  const press = useCallback(() => handle.current?.press(), []);
  return useMemo(
    () => ({ press, register, note, setNote }),
    [press, register, note],
  );
}

export const StepProvider = Context.Provider;

/** Registers the form's primary action while it is mounted (`null`: this form does not own the step). Safe outside a provider. */
export function useStepHandle(
  handle: StepHandle | null,
  note: string | null = null,
) {
  const context = useContext(Context);
  const register = context?.register;
  const setNote = context?.setNote;
  useEffect(() => {
    if (!register || !handle) return;
    register(handle);
    return () => register(null);
  });
  useEffect(() => {
    setNote?.(note);
    return () => setNote?.(null);
  }, [note, setNote]);
}

/** Takes the person to the first box of a form: what pressing the step does when the form is not ready. */
export function focusFirst(container: HTMLElement | null) {
  container
    ?.querySelector<HTMLElement>("textarea, input:not([type=file]), select")
    ?.focus();
}
