"use client";

import { ButtonLink } from "@/components/ui";
import { useCan } from "@/lib/permissions";
import { COMPETENCIES_HREF } from "@/app/(app)/settings/performance/places";

/**
 * Where the company's competencies are written, once. A competency belongs to the
 * company and not to a period, so it has one page, and every new period asks it.
 */
export function EditCompetenciesButton() {
  if (!useCan("MANAGE_SETTINGS")) return null;
  return (
    <ButtonLink size="sm" variant="outline" href={COMPETENCIES_HREF}>
      Edit competencies
    </ButtonLink>
  );
}
