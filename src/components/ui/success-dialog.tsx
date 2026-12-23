"use client";

import { useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useDismiss } from "@/hooks/use-dismiss";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useIsClient } from "@/hooks/use-is-client";

/* The backdrop's own fade out, as in `modal.tsx`. */
const EXIT_MS = 250;

/**
 * The end of something big: a payroll approved, people paid, payslips sent.
 *
 * For the few acts a month that somebody would want to see land. Everything
 * smaller shows its result where it was pressed; see `toast.tsx`.
 *
 * The figure is not counted up. It is money somebody is about to check, and a
 * number that moves cannot be read.
 */
export function SuccessDialog({
  open,
  onClose,
  scene,
  tone = "indigo",
  title,
  figure,
  line,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  /** One of `success-scenes.tsx`. */
  scene: ReactNode;
  tone?: "indigo" | "green";
  /** What happened, past tense: "December 2026 payroll approved". */
  title: string;
  /** The amount, when there is one. */
  figure?: ReactNode;
  /** Who and when, in one line. */
  line?: ReactNode;
  children?: ReactNode;
  /** The next step first, then the way out. */
  actions: ReactNode;
}) {
  const isClient = useIsClient();
  const ref = useFocusTrap<HTMLDivElement>(open, onClose);
  const { mounted, closing } = useDismiss(open, EXIT_MS);
  const id = useId();

  if (!isClient || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          "absolute inset-0 bg-scrim/45 backdrop-blur-[2px]",
          closing ? "animate-fade-out" : "animate-fade",
        )}
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        className={cn(
          "relative z-10 max-h-[92dvh] w-full overflow-x-clip overflow-y-auto rounded-t-xl bg-surface shadow-xl sm:mx-5 sm:max-w-md sm:rounded-xl",
          closing ? "animate-scale-out" : "animate-scale-in",
        )}
      >
        <div
          className={cn(
            "flex h-48 items-center justify-center overflow-hidden",
            tone === "green" ? "bg-well-green-soft" : "bg-well-peri-soft",
          )}
        >
          {scene}
        </div>
        <div className="px-6 pt-7 pb-6 text-center">
          <h2
            id={`${id}-title`}
            className="ahr-success-line text-h4 text-ink"
            style={{ animationDelay: "160ms" }}
          >
            {title}
          </h2>
          {figure && (
            <div
              className="ahr-success-line mt-2 text-ink"
              style={{ animationDelay: "220ms" }}
            >
              {figure}
            </div>
          )}
          {line && (
            <p
              className="ahr-success-line mt-2 text-body-sm text-muted"
              style={{ animationDelay: "280ms" }}
            >
              {line}
            </p>
          )}
          {children}
          {/* Not animated: somebody who does this every month can press on. */}
          <div className="mt-7 flex flex-col gap-2 [&>*]:w-full">{actions}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
