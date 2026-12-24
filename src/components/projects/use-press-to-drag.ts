"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import { useRef } from "react";

/** How far the pointer must travel before a press becomes a drag. A shorter press is a click. */
const SLOP = 6;

/**
 * A whole card or row as a drag handle, once the pointer has moved SLOP pixels.
 *
 * A plain click still opens the item, because the drag only starts after movement.
 * Mouse and pen only: on touch the same movement scrolls the board, so touch keeps
 * the grip (which has `touch-none`). Presses on a form control inside the item
 * (a checkbox, a select) never start a drag.
 *
 * `start` is `useDragInto`'s start for this item. It is called with the move
 * event, so its `currentTarget` is the element these handlers sit on.
 */
export function usePressToDrag(
  start: (event: ReactPointerEvent<HTMLElement>) => void,
) {
  const pending = useRef<{ id: number; x: number; y: number } | null>(null);
  /* True from the start of a drag until the click its release makes. */
  const dragged = useRef(false);

  return {
    onPointerDown(event: ReactPointerEvent<HTMLElement>) {
      dragged.current = false;
      if (event.button !== 0 || event.pointerType === "touch") return;
      const target = event.target as Element | null;
      if (target?.closest("input, select, textarea, [data-no-drag]")) return;
      pending.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
    },
    onPointerMove(event: ReactPointerEvent<HTMLElement>) {
      const press = pending.current;
      if (!press || press.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < SLOP) {
        return;
      }
      pending.current = null;
      dragged.current = true;
      start(event);
    },
    /* Letting go is not pressing: without this a row opens as it is dropped. */
    onClickCapture(event: React.MouseEvent<HTMLElement>) {
      if (!dragged.current) return;
      dragged.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onPointerUp() {
      pending.current = null;
    },
    onPointerCancel() {
      pending.current = null;
    },
    /* A native drag (of the card's text) takes over the pointer; stop it, so the card's own drag is the only one. */
    onDragStart(event: React.DragEvent<HTMLElement>) {
      event.preventDefault();
    },
  };
}
