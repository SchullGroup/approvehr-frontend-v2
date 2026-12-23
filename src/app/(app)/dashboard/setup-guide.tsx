"use client";

import { X } from "lucide-react";
import { ButtonLink, IconButton } from "@/components/ui";
import { useCan } from "@/lib/permissions";
import { useSetupChecklist } from "@/lib/store/setup-checklist";
import { checklistProgress, checklistRows } from "../settings/checklist";
import { dismissGuide, useSetupGuideState } from "@/lib/store/setup-guide";

/**
 * What is still to set up, as a card on the dashboard that can be hidden.
 *
 * UAT 23 Nov (U43, NC-17). A new owner met the setup wizard, then the product
 * tour, then a six-step "Setting up your company" modal that opened again on
 * every visit to the dashboard. It is one card now, under the greeting, never a
 * modal: what is still to do, and a link to the page that sets each one.
 * "Hide" puts it away for good in this browser; every step is also listed under
 * Settings beside the page it belongs to.
 *
 * ## What is done comes from the server, every time
 *
 * The steps, their wording and their state are `checklistRows(facts)`, the same
 * function the Settings page reads, from the same `GET /setup/checklist`, so the
 * two cannot disagree. Nothing here ticks a step: a card that recorded its own
 * progress would show a company a mark against work nobody did.
 *
 * ## Only where somebody can act, and only while something is left
 *
 * A reader without Change company settings gets nothing: every link would
 * refuse them. A finished company gets nothing: a card congratulating somebody
 * on every load is the kind people learn to scroll past.
 */
export function SetupCard() {
  const canManage = useCan("MANAGE_SETTINGS");
  const { facts, loading } = useSetupChecklist();
  const guide = useSetupGuideState();

  if (!canManage || loading || facts === null || guide.dismissed) return null;

  const rows = checklistRows(facts).filter(
    (row) => row.status !== "optional" && row.status !== "unknown",
  );
  const progress = checklistProgress(rows);
  if (progress.outstanding.length === 0) return null;

  const next = progress.outstanding[0];
  if (!next) return null;

  return (
    <section
      aria-labelledby="setup-card-title"
      className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3"
    >
      <div className="min-w-0 max-sm:basis-full">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 id="setup-card-title" className="font-semibold text-ink">
            Setting up your company
          </h2>
          <span className="tabular text-body-sm text-muted">
            {progress.done} of {progress.total} done
          </span>
        </div>
        <p className="mt-0.5 text-body-sm text-body">{next.detail}</p>
      </div>
      <div className="flex items-center gap-2">
        <ButtonLink
          href={next.href}
          variant="outline"
          size="sm"
          aria-label={`Continue: ${next.title}`}
        >
          Continue
        </ButtonLink>
        <IconButton
          label="Hide setting up your company"
          size="sm"
          onClick={dismissGuide}
        >
          <X aria-hidden="true" className="size-4" />
        </IconButton>
      </div>
    </section>
  );
}
