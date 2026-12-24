"use client";

import { useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/cn";
import { useDismiss } from "@/hooks/use-dismiss";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useIsClient } from "@/hooks/use-is-client";
import { IconButton } from "./button";
import { ApprovalMark } from "@/components/brand/approval-mark";
import { Working } from "./working";

/* The page's own fade out, in `motion.css`. */
const EXIT_MS = 240;

/**
 * The end of a payroll step, given the whole page: what happened, the amount,
 * the one thing to do next, and what is left after that.
 *
 * For payroll only (Kene, 23 Dec 2026). It is once a month, it is everybody's
 * pay, and the next step matters more than the page underneath. Everything
 * smaller uses `SuccessDialog`, or shows its result where it was pressed; see
 * `toast.tsx`.
 *
 * The figure is not counted up. It is money somebody is about to check, and a
 * number that moves cannot be read.
 */
export function FinishPage({
  open,
  onClose,
  about,
  working = null,
  title,
  figure,
  line,
  actions,
  after = [],
}: {
  open: boolean;
  onClose: () => void;
  /** The record this is about, across the top: "December 2026 payroll". */
  about: string;
  /** While it is still happening: "Approving December payroll". */
  working?: string | null;
  /** What happened: "December payroll is approved". */
  title: string;
  figure?: ReactNode;
  line?: ReactNode;
  /** The next step first, then the way out. */
  actions: ReactNode;
  /** What is still to come, in order. */
  after?: readonly { label: string; detail?: string | undefined }[];
}) {
  const isClient = useIsClient();
  const ref = useFocusTrap<HTMLDivElement>(open, working ? undefined : onClose);
  const { mounted, closing } = useDismiss(open, EXIT_MS);
  const id = useId();

  if (!isClient || !mounted) return null;

  const rise = (ms: number) => ({ animationDelay: `${String(ms)}ms` });

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      {...(working
        ? { "aria-label": working }
        : { "aria-labelledby": `${id}-title` })}
      tabIndex={-1}
      className={cn(
        "fixed inset-0 z-50 flex flex-col overflow-y-auto bg-surface outline-none",
        closing ? "motion-veil-out" : "motion-veil-in",
      )}
    >
      <div className="sticky top-0 z-10 grid h-16 shrink-0 grid-cols-[1fr_auto] items-center gap-4 border-b border-line bg-surface px-5 sm:h-18 sm:grid-cols-[1fr_auto_1fr] sm:px-7">
        <Logo size={24} />
        <p className="hidden text-body-sm font-semibold text-ink sm:block">
          {about}
        </p>
        {!working && (
          <IconButton
            label="Close"
            className="justify-self-end bg-transparent"
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-4.5" />
          </IconButton>
        )}
      </div>

      {working ? (
        <div className="flex flex-1 items-center justify-center px-5 pb-24">
          <Working title={working} size={140} />
        </div>
      ) : (
        <div className="motion-swap-in mx-auto w-full max-w-[32.5rem] px-5 pt-6 pb-16 text-center sm:px-0 sm:pt-10">
          <ApprovalMark state="done" size={132} className="mx-auto mb-7" />

          <h2
            id={`${id}-title`}
            className="ahr-success-line text-h3 text-balance text-ink sm:text-h2"
            style={rise(120)}
          >
            {title}
          </h2>
          {figure && (
            <div className="ahr-success-line mt-4 text-ink" style={rise(180)}>
              {figure}
            </div>
          )}
          {line && (
            <div
              className="ahr-success-line mt-1 text-body-sm text-muted"
              style={rise(220)}
            >
              {line}
            </div>
          )}

          {/* Not animated: somebody who does this every month can press on. */}
          <div className="mt-8 flex flex-col gap-3 [&>*]:h-13 [&>*]:w-full">
            {actions}
          </div>

          {after.length > 0 && (
            <section className="mt-10 text-left">
              <h3 className="pb-3 text-body-sm font-semibold text-ink">
                After that
              </h3>
              <ol className="divide-y divide-line border-t border-line">
                {after.map((step) => (
                  <li
                    key={step.label}
                    className="flex items-baseline justify-between gap-4 py-4 text-body-sm"
                  >
                    <span className="font-medium text-ink">{step.label}</span>
                    {step.detail && (
                      <span className="text-right text-muted">
                        {step.detail}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}
