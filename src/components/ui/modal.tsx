"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useIsClient } from "@/hooks/use-is-client";
import { useDismiss } from "@/hooks/use-dismiss";
import { useTypedWork } from "@/hooks/use-typed-work";
import { closeTopPopup } from "@/lib/popups";
import { Button, IconButton } from "./button";
import { InDialog } from "./in-dialog";

/*
 * Modal and Drawer share the same overlay behaviour: focus trap, Escape to
 * close, focus restored on unmount, scroll lock, and a labelled dialog role.
 *
 * They also share `useDismiss`, which is what lets either one leave the way
 * it arrived instead of `if (!open) return null` — a plain unmount the
 * instant a caller flips the flag, with no exit at all. `useFocusTrap` still
 * takes the real `open` value, unchanged: the moment somebody closes one of
 * these, focus should return and the page behind should scroll again
 * immediately — it is only the *pixels* that take another ~250ms to actually
 * leave, via `mounted`/`closing` from `useDismiss`, which is a second, later
 * signal layered on top rather than a replacement for the first.
 *
 * How they move is `app/motion.css`. 270ms is its slowest exit, a sheet going
 * down on a phone, with a frame to spare.
 */
const EXIT_MS = 270;

/**
 * Escape, a press outside, or the cross, on a layer with something typed in it.
 *
 * All three are one slip away from losing a form, so with something to lose they ask
 * first. The caller's own buttons never do: Cancel is somebody saying so.
 *
 * `unsaved` is for a layer that knows better than its fields do: one in steps, whose
 * first page is no longer on the screen, or one that asks the question itself.
 */
function useAskBeforeClosing(
  layer: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
  unsaved: boolean | undefined,
) {
  const typed = useTypedWork(layer, open);
  const [asking, setAsking] = useState(false);
  /* Closed by its owner while the question was up: the question goes with it. */
  if (asking && !open) setAsking(false);
  return {
    asking: asking && open,
    close: () => {
      /* A list open inside it goes first, and the layer stays. */
      if (closeTopPopup()) return;
      /* On its way: there is nothing half typed about it, and the owner decides
         whether it may close. */
      const sending = layer.current?.querySelector("[aria-busy=true]") != null;
      if (!sending && (unsaved ?? typed())) setAsking(true);
      else onClose();
    },
    stay: () => setAsking(false),
    leave: () => {
      setAsking(false);
      onClose();
    },
  };
}

/** The one question asked before anything half typed is thrown away. */
export function LeaveQuestion({
  open,
  onStay,
  onLeave,
}: {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onStay}
      title="Leave without saving?"
      size="sm"
      unsaved={false}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onLeave}>
            Leave
          </Button>
          <Button type="button" variant="primary" autoFocus onClick={onStay}>
            Keep editing
          </Button>
        </>
      }
    >
      <p className="text-body-sm text-body">What you typed will be lost.</p>
    </Modal>
  );
}

export type ModalSize = "sm" | "md" | "lg" | "xl" | "full";

const SIZES: Record<ModalSize, string> = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
  full: "max-w-6xl",
};

export function Modal({
  open,
  onClose,
  title,
  description,
  size = "md",
  footer,
  /** Hides the close control. Use for flows that must be completed. */
  dismissible = true,
  unsaved,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: ModalSize;
  footer?: React.ReactNode;
  dismissible?: boolean;
  /** Left out, it is worked out from what was typed. See `useAskBeforeClosing`. */
  unsaved?: boolean | undefined;
  className?: string;
  children: React.ReactNode;
}) {
  const isClient = useIsClient();
  const layer = useRef<HTMLDivElement>(null);
  const leaving = useAskBeforeClosing(layer, open, onClose, unsaved);
  const ref = useFocusTrap<HTMLDivElement>(
    open,
    dismissible ? leaving.close : undefined,
  );
  const { mounted, closing } = useDismiss(open, EXIT_MS);
  const id = useId();

  if (!isClient || !mounted) return null;

  return createPortal(
    <div
      ref={layer}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
    >
      <div
        className={cn(
          "absolute inset-0 bg-scrim/45",
          closing ? "motion-veil-out" : "motion-veil-in",
        )}
        onClick={dismissible ? leaving.close : undefined}
        aria-hidden="true"
      />

      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        tabIndex={-1}
        className={cn(
          /* `min-w-0`: the panel is a flex item of a row, and a flex item's
             automatic minimum width is its content's. Without it one wide
             child stretched the whole sheet past the screen, which is the
             failure this whole block exists to refuse. */
          "relative z-10 flex w-full min-w-0 flex-col bg-surface shadow-xl",
          closing ? "motion-dialog-out" : "motion-dialog-in",
          "max-h-[92dvh] sm:max-h-[88dvh]",
          "rounded-t-xl sm:rounded-xl",
          SIZES[size],
          "sm:mx-5",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1 break-words">
            <h2 id={`${id}-title`} className="text-h4 text-ink">
              {title}
            </h2>
            {description && (
              <p
                id={`${id}-desc`}
                className="mt-1 text-body-sm leading-relaxed text-muted"
              >
                {description}
              </p>
            )}
          </div>
          {dismissible && (
            <IconButton
              label="Close dialog"
              size="sm"
              className="shrink-0"
              onClick={leaving.close}
            >
              <X className="size-4" />
            </IconButton>
          )}
        </div>

        {/* The body scrolls down, never across. `min-w-0` lets it be narrower
            than its widest child; `overflow-x-clip` is the last line of
            defence, not the fix — a field that is clipped here is still a
            field somebody cannot use, so the real cure is always that the
            child shrinks (see `Field`, `Input` and `globals.css`). */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-clip px-5 py-5 sm:px-6">
          <InDialog.Provider value>{children}</InDialog.Provider>
        </div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line bg-canvas px-5 py-4 sm:px-6 rounded-b-xl">
            <div data-error-slot className="min-w-0 flex-1 empty:hidden" />
            {footer}
          </div>
        )}
      </div>
      <LeaveQuestion
        open={leaving.asking}
        onStay={leaving.stay}
        onLeave={leaving.leave}
      />
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */

export type DrawerSize = "sm" | "md" | "lg" | "xl";

/*
 * A narrower scale than `ModalSize`, deliberately, and the two are not
 * interchangeable: a modal is centred and owns the screen, so it can afford to
 * be wide, whereas a drawer sits beside the page it was opened from and stays
 * readable only while the page behind it is still legible as context. The
 * drawer scale therefore tops out roughly where the modal scale is halfway.
 *
 *   sm   a decision: a handful of facts and the buttons that act on them
 *   md   a record: a few titled sections
 *   lg   a list of people, or anything with rows
 *   xl   an editor, a thread, a document
 *
 * Every step is `sm:` prefixed, so below 640px a drawer is always a full-width
 * sheet rather than a column squeezed against one edge.
 */
const DRAWER_SIZES: Record<DrawerSize, string> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-xl",
  xl: "sm:max-w-2xl",
};

/**
 * A side panel.
 *
 * ## Height follows the content
 *
 * This used to be `inset-y-0` — pinned to the top and bottom of the viewport,
 * whatever it held. With a footer that meant the buttons were pinned to the
 * bottom of the *screen* rather than to the end of the thing being decided, and
 * a short panel put an inch of empty white between the two. On the leave
 * approval panel the gap between the request and the Approve button was larger
 * than the request itself.
 *
 * So the panel is sized by its content and capped at the viewport, exactly as
 * `Modal` already was. The footer is an ordinary flex sibling: with short
 * content it sits directly under it, and once the content is tall enough to hit
 * the cap the body becomes the scroller and the footer comes to rest on the
 * bottom edge. No measurement, no observer, and one code path for both.
 *
 * Note the body has no `flex-1`. Growing to fill is what produced the void; the
 * body only ever needs to *shrink*, which `overflow-y-auto` plus `min-h-0`
 * allows.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  side = "right",
  size = "md",
  footer,
  unsaved,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  side?: "right" | "left";
  size?: DrawerSize;
  footer?: React.ReactNode;
  /** Left out, it is worked out from what was typed. See `useAskBeforeClosing`. */
  unsaved?: boolean | undefined;
  className?: string;
  children: React.ReactNode;
}) {
  const isClient = useIsClient();
  const layer = useRef<HTMLDivElement>(null);
  const leaving = useAskBeforeClosing(layer, open, onClose, unsaved);
  const ref = useFocusTrap<HTMLDivElement>(open, leaving.close);
  const { mounted, closing } = useDismiss(open, EXIT_MS);
  const id = useId();

  if (!isClient || !mounted) return null;

  return createPortal(
    <div
      ref={layer}
      className={cn(
        "fixed inset-0 z-50 flex items-start",
        side === "right" ? "justify-end" : "justify-start",
      )}
    >
      <div
        className={cn(
          "absolute inset-0 bg-scrim/45",
          closing ? "motion-veil-out" : "motion-veil-in",
        )}
        onClick={leaving.close}
        aria-hidden="true"
      />

      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        tabIndex={-1}
        className={cn(
          "relative z-10 flex w-full min-w-0 flex-col bg-surface shadow-xl",
          "max-h-dvh sm:m-4 sm:max-h-[calc(100dvh-2rem)]",
          /* Mirrors Modal, which rounds the edge it is not flush against.
             Clipped, because a panel with no footer ends on the scroller and
             scrolled text would otherwise paint into the rounded corners. */
          "overflow-hidden rounded-b-xl sm:rounded-xl",
          DRAWER_SIZES[size],
          /* Enter and exit travel the same axis — right slides from and to
             the right, left from and to the left — so a drawer leaves the
             way it came rather than by some other motion. */
          closing
            ? side === "right"
              ? "motion-right-out"
              : "motion-left-out"
            : side === "right"
              ? "motion-right-in"
              : "motion-left-in",
          className,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1 break-words">
            <h2 id={`${id}-title`} className="text-h4 text-ink">
              {title}
            </h2>
            {description && (
              <p
                id={`${id}-desc`}
                className="mt-1 text-body-sm leading-relaxed text-muted"
              >
                {description}
              </p>
            )}
          </div>
          <IconButton
            label="Close panel"
            size="sm"
            className="shrink-0"
            onClick={leaving.close}
          >
            <X className="size-4" />
          </IconButton>
        </div>

        <div className="min-h-0 min-w-0 overflow-y-auto overflow-x-clip overscroll-contain px-5 py-5 sm:px-6">
          <InDialog.Provider value>{children}</InDialog.Provider>
        </div>

        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 rounded-b-xl border-t border-line bg-canvas px-5 py-4 sm:px-6">
            <div data-error-slot className="min-w-0 flex-1 empty:hidden" />
            {footer}
          </div>
        )}
      </div>
      <LeaveQuestion
        open={leaving.asking}
        onStay={leaving.stay}
        onLeave={leaving.leave}
      />
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */

/**
 * A titled block inside a Drawer.
 *
 * The heading token was copied by hand into twenty-odd screens, and panels had
 * started to drift — some sections led with a `<p>`, which puts a heading in the
 * outline of no document and gives a screen reader nothing to jump between.
 * One component, one token, one gap under the title.
 */
export function DrawerSection({
  title,
  action,
  className,
  children,
}: {
  title: string;
  /** A control that belongs to this section rather than to the panel. */
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-meta font-semibold text-muted">{title}</h3>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

/** Destructive confirmation. Always states the consequence in the body. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  notice,
  confirmDisabled = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body: React.ReactNode;
  /** Why this cannot go ahead, said where the person is looking: inside the dialog. */
  notice?: React.ReactNode;
  confirmDisabled?: boolean;
  confirmLabel?: string;
  /**
   * What not going ahead is called. "Cancel" reads as the act itself when the
   * act is cancelling something: "Withdraw this request?" over "Cancel" left
   * it unclear which button kept the request (UAT 23 Nov, U65).
   */
  cancelLabel?: string;
  tone?: "danger" | "primary";
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone === "danger" ? "danger" : "primary"}
            loading={loading}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-body-sm leading-relaxed text-body">{body}</div>
      {notice && (
        <p
          role="alert"
          className="mt-4 text-body-sm font-medium text-warning-text"
        >
          {notice}
        </p>
      )}
    </Modal>
  );
}
