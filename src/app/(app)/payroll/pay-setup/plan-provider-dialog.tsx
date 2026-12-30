"use client";

import { useState } from "react";
import { Button, Callout, Field, Input, Modal } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiBenefitPlan } from "@/lib/api/benefits";
import { useBenefitMutations } from "@/lib/store/benefits";

/**
 * Change who a plan is with.
 *
 * Deliberately **only** the provider: the prices and the before-tax switch
 * decide what comes off a payslip, and repricing a plan is a heavier act that
 * does not belong beside a spelling fix. An emptied box takes the provider off.
 */
export function PlanProviderDialog({
  open,
  plan,
  onClose,
  onDone,
}: {
  open: boolean;
  plan: ApiBenefitPlan;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useBenefitMutations();
  const [draft, setDraft] = useState(plan.provider ?? "");
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const submit = async () => {
    setSaving(true);
    setRefused(null);
    try {
      const next = draft.trim();
      await mutations.updatePlan(plan.id, {
        provider: next === "" ? null : next,
      });
      onDone();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={`Who is ${plan.name} with?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            onClick={() => void submit()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <Field optional label="Provider">
          <Input
            value={draft}
            maxLength={160}
            placeholder="Name of the HMO"
            onChange={(event) => setDraft(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
