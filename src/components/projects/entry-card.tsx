import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The card every Projects list uses for something you open: a project, a
 * program, the bucket of projects in none. One look, so they read as the same
 * kind of thing wherever they are listed.
 */
export const ENTRY_CARD_CLASS =
  "group flex h-full flex-col gap-3 rounded-lg border border-line bg-surface p-5 transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text";

export function EntryCard({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={cn(ENTRY_CARD_CLASS, className)}>
      {children}
    </Link>
  );
}
