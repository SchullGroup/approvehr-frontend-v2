"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * Whether somebody has typed something into a layer that closing it would lose.
 *
 * Asked of the page itself, so the hundred or so dialogs and panels do not each have
 * to say when they are half filled in: a field counts when a person typed in it, it is
 * still on the screen, and it no longer says what it said before they did. Typing a
 * word and taking it out again is nothing to lose, and neither is a value the app put
 * there.
 *
 * What does not count:
 * - a search box, which finds work and is none itself
 * - a field that saves on its own, marked `data-saves-itself` (it or anything round it)
 * - choices and ticks alone: one press to make again
 *
 * A field that has gone (the dialog moved on to its result, or to another step) is not
 * counted either, so a dialog in steps says `unsaved` for itself.
 */

type Typed = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

const TYPES = new Set([
  "text",
  "email",
  "tel",
  "url",
  "number",
  "password",
  "date",
  "time",
  "month",
  "datetime-local",
]);

function fieldOf(target: EventTarget | null): Typed | null {
  if (target instanceof HTMLTextAreaElement) return target;
  if (target instanceof HTMLInputElement) {
    if (!TYPES.has(target.type)) return null;
    /* The box of a picker: what is typed in it is a search. */
    if (target.getAttribute("role") === "combobox") return null;
    return target;
  }
  return target instanceof HTMLElement && target.isContentEditable
    ? target
    : null;
}

/** What it says, without the commas and spaces a money field adds by itself. */
const said = (field: Typed): string =>
  ("value" in field ? String(field.value) : (field.textContent ?? "")).replace(
    /[\s,]/g,
    "",
  );

export function useTypedWork(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
): () => boolean {
  const before = useRef(new Map<Typed, string>());
  const typed = useRef(new Set<Typed>());

  useEffect(() => {
    if (!open) return;
    const was = before.current;
    const touched = typed.current;

    const remember = (target: EventTarget | null) => {
      const field = fieldOf(target);
      if (!field || touched.has(field) || !ref.current?.contains(field)) return;
      was.set(field, said(field));
    };
    /* A field given the focus as the layer opened had it before this ran. */
    ref.current
      ?.querySelectorAll<HTMLElement>("input, textarea, [contenteditable]")
      .forEach(remember);

    const onFocus = (event: FocusEvent) => remember(event.target);
    const onInput = (event: Event) => {
      const field = fieldOf(event.target);
      if (field && ref.current?.contains(field)) touched.add(field);
    };
    document.addEventListener("focusin", onFocus, true);
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    return () => {
      document.removeEventListener("focusin", onFocus, true);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      was.clear();
      touched.clear();
    };
  }, [open, ref]);

  return useCallback(
    () =>
      [...typed.current].some(
        (field) =>
          ref.current?.contains(field) === true &&
          field.closest("[data-saves-itself]") === null &&
          said(field) !== (before.current.get(field) ?? ""),
      ),
    [ref],
  );
}
