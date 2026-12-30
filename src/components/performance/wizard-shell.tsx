"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button, IconButton } from "@/components/ui";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useIsClient } from "@/hooks/use-is-client";
import { cn } from "@/lib/cn";

/**
 * One question to a screen, over the whole window.
 *
 * The frame every wizard of this module is drawn in, and the same one as the
 * page an appraisal is answered on: what this is and a way out along the top, a
 * progress line under it, the question in the middle, and Back and Continue
 * along the bottom, which stay where they are while the middle scrolls. It knows
 * nothing about what is asked. Enter continues, Escape closes, and focus moves
 * to the question each time it changes so a keyboard never has to hunt for it.
 *
 * ## Focus stays inside it
 *
 * It covers the page, so the keyboard has to stay on it: Tab and Shift+Tab wrap
 * at its ends, Escape closes it and gives focus back to what opened it, and the
 * page behind does not scroll. All of that is `useFocusTrap`, the same as every
 * dialog; this file only moves focus to the question when a step changes.
 *
 * ## Continue is always there
 *
 * Pressed before the page has what it needs, it says what is missing beside
 * itself (`whyNot`). It used to be switched off instead, and a button that does
 * nothing is skipped by Tab and explains itself to nobody.
 */
const WHY_ID = "wizard-why-not";

export function WizardShell({
  open,
  onClose,
  name,
  step,
  total,
  title,
  lead,
  children,
  onBack,
  onNext,
  nextLabel = "Continue",
  canNext = true,
  whyNot,
  busy = false,
  error,
  hideNext = false,
  links,
  done,
}: {
  open: boolean;
  onClose: () => void;
  /** What is being done, in the bar along the top: "New appraisal period". */
  name?: string;
  /** Zero-based. */
  step: number;
  total: number;
  title: string;
  /** One line under the question. */
  lead?: React.ReactNode;
  children?: React.ReactNode;
  onBack?: (() => void) | undefined;
  onNext?: () => void;
  nextLabel?: string;
  canNext?: boolean;
  /** What is missing, said when Continue is pressed too early. */
  whyNot?: string | null;
  busy?: boolean;
  error?: string | null;
  /** The screen answers itself and moves on when a choice is made. */
  hideNext?: boolean;
  /**
   * Further actions as quiet text links under the question (`WizardLink`).
   * A step has two buttons at most; anything more is a link, never a third
   * button (owner, 24 Nov 2026).
   */
  links?: React.ReactNode;
  /**
   * What happened, in place of the questions, once the last one is answered.
   * The line shows the whole way done and the X still closes; there is no other
   * way out to draw.
   */
  done?: React.ReactNode;
}) {
  const isClient = useIsClient();
  const heading = useRef<HTMLHeadingElement>(null);
  /** The step Continue was pressed on before it was finished. */
  const [early, setEarly] = useState<number | null>(null);
  /* First, so its focus on opening is overridden by the heading's below, and
     only once the dialog is on screen: before that there is nothing to trap. */
  const trap = useFocusTrap(open && isClient, onClose);

  useEffect(() => {
    if (open && !done) heading.current?.focus();
  }, [open, step, done]);

  if (!isClient || !open) return null;

  const reached = done ? total : step + 1;
  const back = step > 0 ? onBack : undefined;
  const missing = !canNext && early === step && whyNot ? whyNot : null;

  return createPortal(
    <div
      ref={trap}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex h-dvh flex-col bg-surface outline-none"
    >
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-line pr-3 pl-5 sm:h-18 sm:pr-5 sm:pl-7">
        <Logo size={24} className="max-sm:hidden" />
        {name && (
          <p className="min-w-0 truncate text-body-sm font-semibold text-ink sm:border-l sm:border-line sm:pl-4">
            {name}
          </p>
        )}
        <IconButton
          label="Close"
          className="ml-auto bg-transparent"
          onClick={onClose}
        >
          <X aria-hidden="true" className="size-4.5" />
        </IconButton>
      </header>
      <div
        role="progressbar"
        aria-label="Progress"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={reached}
        className="-mt-px h-0.5 shrink-0"
      >
        <div
          className="h-full bg-accent transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{
            width: `${String(total > 0 ? (reached / total) * 100 : 100)}%`,
          }}
        />
      </div>

      {done ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="m-auto flex w-full max-w-2xl flex-col px-5 py-10">
            {done}
          </div>
        </div>
      ) : (
        <form
          /* The page says what is missing itself. The browser's own check stopped the press before it
             got here, and refused a saved weight of 33.33 for not being a whole number. */
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || hideNext || !onNext) return;
            if (canNext) onNext();
            else setEarly(step);
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {/* Keyed so each question arrives fresh. */}
            <div
              key={step}
              className="mx-auto flex w-full max-w-2xl flex-1 animate-rise flex-col px-5 py-8 sm:justify-center sm:py-12"
            >
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-h3 text-balance text-ink outline-none sm:text-h2"
              >
                {title}
              </h1>
              {lead && <p className="mt-3 text-body-md text-muted">{lead}</p>}
              <div className="mt-8 flex flex-col gap-5">{children}</div>
              {links && (
                <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {links}
                </div>
              )}
            </div>
          </div>

          {(back || error || !hideNext) && (
            <footer className="shrink-0 border-t border-line">
              <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
                {error && (
                  <p role="alert" className="basis-full text-body-sm text-ink">
                    {error}
                  </p>
                )}
                {back && (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={back}
                  >
                    <ArrowLeft aria-hidden="true" className="size-4" />
                    Back
                  </Button>
                )}
                {missing && (
                  <p
                    id={WHY_ID}
                    role="alert"
                    className="text-body-sm text-ink max-sm:order-first max-sm:basis-full sm:ml-auto sm:max-w-80 sm:text-right"
                  >
                    {missing}
                  </p>
                )}
                {!hideNext && (
                  <Button
                    type="submit"
                    variant="accent"
                    size="lg"
                    loading={busy}
                    className={missing ? "max-sm:ml-auto" : "ml-auto"}
                    {...(missing ? { "aria-describedby": WHY_ID } : {})}
                  >
                    {nextLabel}
                  </Button>
                )}
              </div>
            </footer>
          )}
        </form>
      )}
    </div>,
    document.body,
  );
}

/** One answer to pick, the width of the question: a yes or no, one of a few, or several of them. */
export function BigChoice({
  selected = false,
  onClick,
  description,
  children,
}: {
  selected?: boolean;
  onClick: () => void;
  /** What picking it means, in one line. */
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
        selected
          ? "border-accent bg-accent-soft"
          : "border-control-line bg-surface hover:bg-canvas",
      )}
    >
      <span className="min-w-0">
        <span className="block text-body-md font-medium text-ink">
          {children}
        </span>
        {description && (
          <span className="mt-0.5 block text-body-sm text-muted">
            {description}
          </span>
        )}
      </span>
      <Check
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0 text-accent-text",
          !selected && "invisible",
        )}
      />
    </button>
  );
}

/** A quiet text link-style action under a step's two buttons. */
export function WizardLink({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled ?? false}
      className="cursor-pointer text-body-sm text-muted underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {children}
    </button>
  );
}
