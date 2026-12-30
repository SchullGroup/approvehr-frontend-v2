"use client";

import { RowActions, type RowActionItem } from "@/components/ui";

/**
 * Everything a page can do besides its one main button, behind the three dots
 * at the end of the title. The shared row menu, dressed as the payroll page's.
 */
export function PageMenu({
  label,
  items,
}: {
  label: string;
  items: readonly RowActionItem[];
}) {
  return (
    <RowActions
      label={label}
      items={items}
      triggerClassName="bg-sunken text-ink sm:size-10"
    />
  );
}

/**
 * The same menu at the end of a row. No fill until it is pointed at: a column of
 * grey squares was the loudest thing on every list.
 */
export function RowMenu({
  label,
  items,
}: {
  label: string;
  items: readonly RowActionItem[];
}) {
  return (
    <RowActions
      label={label}
      items={items}
      className="shrink-0"
      triggerClassName="bg-transparent text-muted hover:bg-sunken hover:text-ink aria-expanded:bg-sunken"
    />
  );
}
