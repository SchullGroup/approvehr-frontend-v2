"use client";

import { forwardRef } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

/*
 * Contrast, verified on the token palette by `npm run verify:contrast`:
 *   primary    white on ApproveHR blue 10.1:1
 *   accent     white on ApproveHR blue 10.1:1   (same fill as primary)
 *   approve    success-text on success-soft  4.95:1  (same fill as success)
 *   success    success-text on success-soft  4.95:1
 *   secondary  body on sunken           6.6:1   (same fill as ghost)
 *   ghost      body on sunken           6.6:1
 *   danger     white on danger-text     6.5:1
 *
 * ## Two fills, four names
 *
 * The brand's blue is the primary action everywhere. `primary` used to be
 * near-black and `approve` used to be a solid green fill, which meant the
 * loudest colour in the product was not a brand colour, and the three most
 * important buttons on a screen could be three different hues.
 *
 * `primary` and `accent` share the blue; `approve` and `success` share the green.
 * Each pair is one string, so the names in it cannot drift apart. The names are
 * kept rather than collapsed because 251 call sites use them — `accent` alone is
 * 215 — and a rename is churn with no user-visible payoff. A later cleanup can
 * fold each pair into one name.
 *
 * ## `approve` is green, and it is a secondary
 *
 * A decision taken deliberately and worth recording, because it cuts against the
 * usual advice. `approve` sits on approving a payroll — a one-way door that
 * moves money, and the most consequential control in the product. The received
 * wisdom is that such a button should be the loudest thing on its screen.
 *
 * It is not, here. Green is the secondary treatment and approval wears it, so
 * the brand's blue is the only primary anywhere in the product. The trade is
 * accepted knowingly: consistency of the primary action across every screen,
 * against emphasis on one screen.
 *
 * Two things make that safe rather than merely tidy. The approve control is
 * never the *only* way forward on its screen competing with a louder blue — it
 * is the terminal action of the payroll wizard, where the alternative is going
 * back. And the guard on approving a payroll was never its colour: it is the
 * blockers list, the exception summary, and a confirmation naming what is about
 * to be settled. A green button that somebody has to read three counts to reach
 * is safer than a blue one they can reach by reflex.
 *
 * If approval ever does sit beside a blue primary on the same screen, revisit
 * this — that is the case the received wisdom is actually about.
 *
 * ## `secondary` lost its border
 *
 * `secondary` used to carry its own white fill and a visible grey border — the
 * "outline" look, and also what every bare `<Button>`/`<ButtonLink>` rendered,
 * since `secondary` is the default for both. Asked to change everywhere the
 * border showed up, which is everywhere: restyling the one variant fixes every
 * explicit `secondary` and every default-only call site at once, which a sweep
 * of call sites cannot guarantee. `secondary` and `ghost` share
 * `GHOST_TREATMENT` for the same reason `primary`/`accent` share a fill — the
 * name still says what the button *is* (the secondary action on its screen),
 * the shared string says what it now *looks like*.
 */

export type ButtonVariant =
  | "primary"
  | "accent"
  | "approve"
  | "success"
  | "secondary"
  | "ghost"
  | "outline"
  | "danger";
export type ButtonSize = "sm" | "md" | "lg";

/**
 * The green, in its secondary role: a tinted fill rather than a solid one, so it
 * sits below the primary without disappearing. `success-text` on `success-soft`
 * rather than ink on solid green — the old solid fill could not carry white text
 * at all, which is what made it awkward as a primary.
 */
const SECONDARY_GREEN =
  "bg-success-soft text-success-text border border-success-line shadow-xs " +
  "hover:bg-success hover:text-fill-strong active:bg-success-line " +
  "disabled:hover:bg-success-soft disabled:hover:text-success-text";

/** The brand blue. One string, so the two names cannot drift apart. */
const PRIMARY_FILL =
  "bg-accent text-white shadow-sm hover:bg-accent-hover " +
  "active:bg-accent-hover disabled:hover:bg-accent";

/**
 * The resting fill is the one this used to show only on hover.
 *
 * Transparent at rest made a secondary action read as a link until somebody
 * pointed at it, which is a problem on a touch screen — there is no hover
 * there at all, so the affordance simply never appeared. The tinted rest sits
 * a step off the card without competing with the accent fill beside it, and
 * hover and press are now two further steps rather than the only two states.
 *
 * `bg-transparent` on disabled, deliberately: a disabled control should not
 * look like a resting one. It is the one case where the old resting state is
 * still the right answer.
 */
const GHOST_TREATMENT =
  "bg-sunken text-body hover:bg-line hover:text-ink active:bg-line-strong " +
  "disabled:bg-transparent disabled:hover:bg-transparent";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: PRIMARY_FILL,
  accent: PRIMARY_FILL,
  approve: SECONDARY_GREEN,
  success: SECONDARY_GREEN,
  secondary: GHOST_TREATMENT,
  ghost: GHOST_TREATMENT,
  /** On a white page, where a grey fill reads as a second object. */
  outline:
    "border border-line-strong bg-surface text-ink hover:bg-canvas " +
    "active:bg-sunken disabled:hover:bg-surface",
  danger:
    "bg-danger-fill text-white shadow-sm hover:brightness-110 active:brightness-95",
};

/**
 * `text-body` is deliberately absent from `lg`. Tailwind resolves that utility
 * name to the `--color-body` gray, not the `--text-body` size (see the trap
 * documented in globals.css) — so it was silently clobbering every colored
 * variant's text colour on `size="lg"` (white-on-accent came out gray). The
 * 16px baseline it was reaching for is what a button inherits anyway.
 */
/* Under a finger every button is at least 44px, the touch target WCAG asks
   for; with a mouse the small sizes stay small (UAT 23 Nov, L29: SELF-22, the
   32px Read and row buttons on a phone). */
const SIZES: Record<ButtonSize, string> = {
  sm: "h-8 pointer-coarse:h-11 px-3 text-body-sm gap-1.5 rounded-sm",
  md: "h-10 pointer-coarse:h-11 px-4 text-body-sm gap-2 rounded-md",
  lg: "h-12 px-6 gap-2.5 rounded-md",
};

const BASE =
  "inline-flex items-center justify-center font-medium whitespace-nowrap " +
  "transition-[background-color,color,box-shadow,transform] duration-150 " +
  "ease-out-soft active:translate-y-px " +
  "disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 " +
  "disabled:shadow-none";

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Renders full width. Used inside steppers and mobile action bars. */
  block?: boolean;
};

export type ButtonProps = CommonProps &
  React.ButtonHTMLAttributes<HTMLButtonElement>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "secondary",
      size = "md",
      loading = false,
      block = false,
      disabled,
      className,
      children,
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
          BASE,
          VARIANTS[variant],
          SIZES[size],
          block && "w-full",
          className,
        )}
        {...props}
      >
        {loading && (
          <Loader2
            aria-hidden="true"
            className="size-4 animate-spin motion-reduce:animate-none"
          />
        )}
        {children}
      </button>
    );
  },
);

/* -------------------------------------------------------------------------- */

export type ButtonLinkProps = CommonProps &
  React.ComponentProps<typeof Link> & { disabled?: boolean };

/** Same visual language as Button, for navigation rather than actions. */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  block = false,
  disabled = false,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : undefined}
      className={cn(
        BASE,
        VARIANTS[variant],
        SIZES[size],
        block && "w-full",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </Link>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * The one inline hyperlink — a word or phrase sitting inside a sentence, a
 * table cell, or a card, that happens to go somewhere. Not `ButtonLink`,
 * which looks like a button because it acts like one; this is for the far
 * more common case of a link that has to read as part of the surrounding
 * text.
 *
 * Before this, each of those call sites wrote its own version of roughly
 * the same idea, and it drifted: some coloured the link only on hover,
 * which is the exact failure `GHOST_TREATMENT` above already rejects for
 * buttons — a control with no visible affordance until somebody happens to
 * point at it, which is never, on a touch screen. Others got the token
 * wrong (`text-accent`, meant for white text on a filled background, rather
 * than `text-accent-text`) or dropped the underline offset. One shared
 * component is what stops the next call site adding a fourth variant.
 *
 * `text-accent-text` is therefore worn at rest, not only on hover — the
 * link is identifiable before anybody moves the mouse. The underline is
 * the hover/press affordance on top of that, not the only signal.
 *
 * Not for `NoticeLine`'s own embedded link (`NOTICE_LINK` in
 * `components/portal/notice-line.tsx`): that one deliberately inherits the
 * notice's own tone (warning/danger/muted) via `currentColor`, so a warning
 * sentence and its link read as one colour. This component is for every
 * other case, which is most of them.
 */
export function TextLink({
  className,
  children,
  ...props
}: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "font-medium text-accent-text underline-offset-4 hover:underline",
        className,
      )}
      {...props}
    >
      {children}
    </Link>
  );
}

/* -------------------------------------------------------------------------- */

export type IconButtonProps = Omit<ButtonProps, "block" | "children"> & {
  /** Required. Icon only controls carry no visible text. */
  label: string;
  children: React.ReactNode;
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    { label, size = "md", variant = "ghost", className, children, ...props },
    ref,
  ) {
    const square = {
      sm: "size-8 pointer-coarse:size-11",
      md: "size-10 pointer-coarse:size-11",
      lg: "size-12",
    }[size];
    return (
      <Button
        ref={ref}
        aria-label={label}
        title={label}
        variant={variant}
        size={size}
        className={cn("px-0", square, className)}
        {...props}
      >
        {children}
      </Button>
    );
  },
);
