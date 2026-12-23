"use client";

import { useState } from "react";
import { Radio, Skeleton, useToast } from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import type { OnOfferAccepted } from "@/lib/hiring/hired/model";
import { useHiredSettings } from "@/lib/hiring/hired/use-hired";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { HiringSettingsShell, SaveBar } from "../settings-shell";

/**
 * What happens when somebody accepts an offer.
 *
 * Core HR decides what is possible: a company without it has nowhere to make an employee,
 * so the second choice is off for it with the reason beside it. It is never a setting that
 * quietly does nothing.
 */

const OPTIONS: {
  value: OnOfferAccepted;
  label: string;
  description: string;
}[] = [
  {
    value: "HIRED_LIST_ONLY",
    label: "Add them to Hired",
    description:
      "You make their employee record from there when you are ready, for one person or for many.",
  },
  {
    value: "CREATE_EMPLOYEE",
    label: "Add them to Hired and make their employee record at once",
    description: "With the pay and start date from the offer.",
  },
];

export function AcceptedOffersScreen() {
  return (
    <HiringSettingsShell title="When an offer is accepted">
      <Choice />
    </HiringSettingsShell>
  );
}

function Choice() {
  const store = useHiredSettings();
  const toast = useToast();
  const [choice, setChoice] = useState<OnOfferAccepted | null>(null);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const settings = store.settings;
  const current = choice ?? settings?.onOfferAccepted ?? "HIRED_LIST_ONLY";
  const dirty = settings !== null && current !== settings.onOfferAccepted;
  useUnsavedGuard(dirty);

  async function save() {
    setSaving(true);
    setRefused(null);
    try {
      await store.save(current);
      setChoice(null);
      toast.push({ title: "Saved", tone: "success" });
    } catch (error) {
      setRefused(sentenceOf(error));
    } finally {
      setSaving(false);
    }
  }

  if (store.loading) return <Skeleton className="h-40 w-full" />;
  if (store.error || !settings)
    return (
      <LoadFailure
        subject="this setting"
        error={store.error}
        onRetry={store.reload}
        missingMeans="module"
      />
    );

  return (
    <>
      <div
        role="radiogroup"
        aria-label="When an offer is accepted"
        className="flex flex-col gap-5"
      >
        {OPTIONS.map((option) => {
          /* Whether a choice is on offer, and why not, is the API's to say. */
          const said = settings.options?.find(
            (entry) => entry.value === option.value,
          );
          const unavailable = said
            ? !said.available
            : option.value === "CREATE_EMPLOYEE" && !settings.coreHr;
          const why =
            said?.unavailableReason ??
            "Off for your company, because it does not use Core HR.";
          return (
            <Radio
              key={option.value}
              name="on-offer-accepted"
              label={option.label}
              description={
                unavailable
                  ? `${option.description} ${why}`
                  : option.description
              }
              checked={current === option.value}
              disabled={unavailable || !settings.canChange}
              onChange={() => setChoice(option.value)}
            />
          );
        })}
      </div>
      {settings.onOfferAccepted === "CREATE_EMPLOYEE" &&
        settings.effective === "HIRED_LIST_ONLY" && (
          <p className="text-body-sm text-body">
            Your plan no longer includes Core HR, so for now people are only
            added to Hired.
          </p>
        )}
      {!settings.canChange && (
        <p className="text-body-sm text-muted">
          You can read this but not change it. Ask whoever manages your company
          settings.
        </p>
      )}
      <SaveBar
        dirty={dirty}
        saving={saving}
        refused={refused}
        onSave={() => void save()}
        onDiscard={() => {
          setChoice(null);
          setRefused(null);
        }}
      />
    </>
  );
}
