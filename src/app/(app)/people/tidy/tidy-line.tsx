"use client";

import { ButtonLink } from "@/components/ui";
import { useTidyRecords } from "@/lib/store/tidy";

/** The way to Tidy records, beside the incomplete ones. Nothing when there is nothing to tidy. */
export function TidyLine() {
  const { findings } = useTidyRecords();
  const count = findings.length;
  if (count === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted">
      {count === 1
        ? "1 old mistake in the records."
        : `${String(count)} old mistakes in the records.`}
      <ButtonLink size="sm" variant="outline" href="/people/tidy">
        Tidy records
      </ButtonLink>
    </p>
  );
}
