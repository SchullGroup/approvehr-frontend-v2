import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The buttons on a careers page.
 *
 * The marketing site is exported from here on its own, without the product's
 * components, so these pages carry their two buttons themselves: one solid, one
 * outlined, the same shape as the product's.
 */
const SHAPE =
  "inline-flex h-10 pointer-coarse:h-11 items-center justify-center gap-2 rounded-md px-4 " +
  "text-body-sm font-medium whitespace-nowrap transition-[background-color,transform] " +
  "duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-slate disabled:cursor-not-allowed disabled:opacity-60";

const LOOKS = {
  solid: "bg-accent text-white hover:bg-accent-hover",
  outline: "border border-line-strong bg-surface text-ink hover:bg-canvas",
} as const;

export const careersButton = (
  look: keyof typeof LOOKS,
  className?: string,
): string => cn(SHAPE, LOOKS[look], className);

export function CareersLink({
  href,
  look,
  className,
  children,
}: {
  href: string;
  look: keyof typeof LOOKS;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={careersButton(look, className)}>
      {children}
    </Link>
  );
}
