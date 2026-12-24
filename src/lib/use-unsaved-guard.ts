"use client";

import { useEffect } from "react";
import { askToLeave } from "@/lib/leaving";

/**
 * Stop somebody leaving a page with unsaved work, unless they mean to.
 *
 * Three doors out, and a guard on each:
 *
 * - **The browser's own**: closing the tab, reloading, typing another address. Asked
 *   through `beforeunload`, which is the only way a page is allowed to.
 * - **A link inside the app**: the sidebar, a breadcrumb, a "Back" button that is an
 *   anchor. Caught in the capture phase, before the router sees the click, and let
 *   through again if the person says so.
 * - **The browser's Back button**, where the browser lets a page hold it back (the
 *   Navigation API). Where it does not, Back still leaves without asking.
 *
 * A tab or a button that swaps the editor for something else on the same page goes
 * through `leaveThen`.
 *
 * Only while `dirty`. It adds nothing when there is nothing to lose, which is what
 * keeps it from becoming a question people answer without reading.
 */

/** How many editors on the page hold unsaved work. */
let holding = 0;
/** The person has just said to leave, so the move they asked for goes through. */
let letThrough = false;

function pass(go: () => void): void {
  letThrough = true;
  try {
    go();
  } finally {
    letThrough = false;
  }
}

/** Do this now, or once the person has said they do not mind losing what they typed. */
export function leaveThen(go: () => void): void {
  if (holding === 0) {
    go();
    return;
  }
  askToLeave((leave) => {
    if (leave) pass(go);
  });
}

/* Only what is used of it: not every browser has it, nor every version of the DOM types. */
type TraverseEvent = Event & {
  navigationType: string;
  destination: { key: string };
};
type Navigation = EventTarget & { traverseTo: (key: string) => unknown };

export function useUnsavedGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    holding += 1;

    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      /* Required by older browsers for the prompt to appear at all. */
      event.returnValue = "";
    };

    const click = (event: MouseEvent) => {
      if (letThrough || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      /* Same page, different hash: nothing is left behind. */
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      askToLeave((leave) => {
        if (leave) pass(() => anchor.click());
      });
    };

    const navigation = (window as { navigation?: Navigation }).navigation;
    let leaving = false;
    const traverse = (event: Event) => {
      const move = event as TraverseEvent;
      if (leaving || move.navigationType !== "traverse" || !move.cancelable)
        return;
      move.preventDefault();
      askToLeave((leave) => {
        if (!leave) return;
        leaving = true;
        navigation?.traverseTo(move.destination.key);
      });
    };

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      holding -= 1;
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [dirty]);
}
