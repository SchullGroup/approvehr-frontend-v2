"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

const GUTTER = 8;

/**
 * A small panel beside one square of the rota.
 *
 * `RowActions` is a menu with its own trigger, and a square of the grid is
 * already a cell with its own keys, so this is only the panel: placed from the
 * square, following it as the page scrolls, closed by Escape or by going
 * anywhere else. The arrows move between its buttons.
 */
export function DayPanel({
  anchor,
  label,
  onClose,
  children,
}: {
  /** The square it belongs to. */
  anchor: HTMLElement;
  label: string;
  /** `true` when the square should take focus back. */
  onClose: (returnFocus: boolean) => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const box = panel.current;
    if (!box) return;
    const at = anchor.getBoundingClientRect();
    if (at.bottom < 0 || at.top > window.innerHeight) {
      onClose(false);
      return;
    }
    const left = Math.max(
      GUTTER,
      Math.min(at.left, window.innerWidth - box.offsetWidth - GUTTER),
    );
    const below = at.bottom + 4;
    const fits = below + box.offsetHeight + GUTTER <= window.innerHeight;
    const above = at.top - box.offsetHeight - 4;
    box.style.left = `${String(left)}px`;
    box.style.top = `${String(fits || above < GUTTER ? Math.min(below, Math.max(GUTTER, window.innerHeight - box.offsetHeight - GUTTER)) : above)}px`;
    box.style.visibility = "visible";
  }, [anchor, onClose]);

  useLayoutEffect(place);

  useEffect(() => {
    const box = panel.current;
    (box?.querySelector<HTMLElement>("button") ?? box)?.focus({
      preventScroll: true,
    });

    const away = (event: Event) => {
      const target = event.target as Node;
      if (!box?.contains(target) && !anchor.contains(target)) onClose(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, onClose, place]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const buttons = [
      ...(panel.current?.querySelectorAll<HTMLElement>("button") ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    buttons[(at + step + buttons.length) % buttons.length]?.focus();
  };

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      /* Hidden until it has been measured, so it never flashes in the corner. */
      style={{ position: "fixed", left: 0, top: 0, visibility: "hidden" }}
      className="motion-menu-in z-50 w-64 max-w-[calc(100vw-1rem)] origin-top-left rounded-lg border border-line bg-surface p-1 shadow-lg focus:outline-none"
    >
      {children}
    </div>,
    document.body,
  );
}
