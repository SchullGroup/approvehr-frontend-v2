"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useIsClient } from "@/hooks/use-is-client";

/*
 * The small message at the bottom of the screen.
 *
 * ## When to use it (Kene, 22 Dec 2026: no more cards in the corner)
 *
 * 1. Something big finished, a few times a month: `SuccessDialog`.
 * 2. The screen already shows it (a row ticks, a card changes): nothing.
 * 3. Something was refused: beside what was pressed. This is the fallback.
 * 4. It worked and nothing on screen says so ("Reminder sent"): this.
 *
 * One good-news message at a time, and it goes by itself. A problem stays until
 * it is closed: it used to leave after six seconds, read or not.
 *
 * Announced through a polite live region, so it is heard without taking focus.
 */

type ToastTone = "success" | "warning" | "danger" | "info";

type Toast = {
  id: string;
  tone: ToastTone;
  title: string;
  detail?: string;
  /** True for exactly `EXIT_MS` before the toast actually leaves the array —
   *  see `remove`. */
  leaving?: boolean;
};

/* Matches the transition below. A toast used to
   vanish from the list the instant it was dismissed — by the X, or by its own
   6-second timer — with no exit at all, the same `if (!open) return null`
   shape Modal and Drawer had. `remove` now runs in two steps: mark it
   `leaving` so it renders the exit animation, then actually drop it from the
   array once that animation has had time to finish. */
const EXIT_MS = 200;

const stays = (tone: ToastTone) => tone === "danger" || tone === "warning";

const ToastContext = createContext<{
  push: (t: Omit<Toast, "id">) => void;
} | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Keeps callers safe outside the provider, for example in tests.
    return { push: () => {} };
  }
  return ctx;
}

const ICONS = {
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
  info: Info,
} as const;

const TONES = {
  success: "text-accent-text",
  warning: "text-warning-text",
  danger: "text-warning-text",
  info: "text-accent-text",
} as const;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const isClient = useIsClient();

  /* Two steps, not one. Step one flips `leaving` so the render below swaps
     in the exit animation; step two, after it has had time to play, is the
     actual removal from the array. Collapsing this to a single
     `list.filter` — the previous behaviour — is what made a toast disappear
     mid-frame instead of leaving. */
  const remove = useCallback((id: string) => {
    setToasts((list) =>
      list.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
    );
    window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
    }, EXIT_MS);
  }, []);

  const push = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = Math.random().toString(36).slice(2);
      /* A new piece of news replaces the last one. Problems wait their turn to
         be read, so they are kept. */
      setToasts((list) => [
        ...list.filter((t) => stays(t.tone)).slice(-2),
        { ...toast, id },
      ]);
      if (!stays(toast.tone)) {
        window.setTimeout(() => remove(id), toast.detail ? 5000 : 3500);
      }
    },
    [remove],
  );

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      {isClient &&
        createPortal(
          <div
            aria-live="polite"
            aria-atomic="false"
            className="pointer-events-none fixed inset-x-0 bottom-[calc(1.5rem+var(--message-lift,0px))] z-[60] flex flex-col items-center gap-2 px-4"
          >
            {toasts.map((toast) => {
              const Icon = ICONS[toast.tone];
              return (
                <div
                  key={toast.id}
                  role="status"
                  className={cn(
                    "pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl border border-line bg-surface py-3 pr-3 pl-4 shadow-lg",
                    "transition-[opacity,translate] duration-200 ease-out-soft starting:translate-y-3 starting:opacity-0",
                    toast.leaving && "translate-y-3 opacity-0",
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn("mt-0.5 size-4 shrink-0", TONES[toast.tone])}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-medium text-ink">
                      {toast.title}
                    </p>
                    {toast.detail && (
                      <p
                        className="mt-0.5 line-clamp-3 text-meta leading-relaxed text-muted"
                        title={toast.detail}
                      >
                        {toast.detail}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(toast.id)}
                    aria-label="Dismiss notification"
                    className="ml-1 shrink-0 rounded-sm p-0.5 text-muted hover:text-ink"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}
