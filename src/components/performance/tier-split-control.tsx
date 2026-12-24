"use client";

import { useId, useState } from "react";
import { Button, Checkbox, Input, Modal } from "@/components/ui";
import { evenWeights } from "@/lib/api/performance";
import { totalOffWords } from "@/lib/performance/structure-wording";
import {
  TIER_LABEL,
  TIERS,
  splitProblem,
  type ApiTierSplit,
  type Tier,
} from "@/lib/api/appraiser-tiers";
import {
  WEIGHT_STEP,
  bpToText,
  toBp,
  weightTextProblem,
} from "@/lib/performance/weight-text";
import { useOpenSession } from "@/lib/use-open-session";

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  /** What the button that takes the split away says: it is a different act for a section and for a question. */
  removeLabel: string;
  split: ApiTierSplit | null;
  /** Resolves `null` when it went in, and the server's own sentence where it was refused. */
  onSave: (split: ApiTierSplit | null) => Promise<string | null>;
};

/**
 * How a section's or a question's score is split across the tiers of appraiser: tick the
 * tiers that count, give each a share, and save the whole.
 *
 * It decides nothing. What is saved, and every refusal, are the server's; the only rule
 * written here is the sum (`splitProblem`). The total speaks only when it is off, as the
 * weights' does, and Save can always be pressed: with something wrong it goes there, and says
 * what where the total does not. It starts again each time it opens (`useOpenSession`).
 */
export function TierSplitDialog(props: DialogProps) {
  const session = useOpenSession(props.open);
  return <TierSplitDialogForm key={session} {...props} />;
}

const WHOLE_BP = 10_000;

type Ticked = Record<Tier, boolean>;
type Typed = Record<Tier, string>;

function TierSplitDialogForm({
  open,
  onClose,
  title,
  description,
  removeLabel,
  split,
  onSave,
}: DialogProps) {
  const [ticked, setTicked] = useState<Ticked>(() => ({
    MANAGER: split?.MANAGER !== undefined,
    TEAM_LEAD: split?.TEAM_LEAD !== undefined,
    MANAGEMENT: split?.MANAGEMENT !== undefined,
  }));
  const [typed, setTyped] = useState<Typed>(() => ({
    MANAGER: split?.MANAGER !== undefined ? bpToText(split.MANAGER) : "",
    TEAM_LEAD: split?.TEAM_LEAD !== undefined ? bpToText(split.TEAM_LEAD) : "",
    MANAGEMENT:
      split?.MANAGEMENT !== undefined ? bpToText(split.MANAGEMENT) : "",
  }));
  const id = useId();
  const [marked, setMarked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const kept = TIERS.filter((tier) => ticked[tier]);
  /* A box that is not a share is a problem to fix, never a zero. */
  const badBox = kept.some((tier) => weightTextProblem(typed[tier]) !== null);
  const built: ApiTierSplit = {};
  if (!badBox) for (const tier of kept) built[tier] = toBp(typed[tier]);
  const total = badBox
    ? null
    : kept.reduce((sum, tier) => sum + toBp(typed[tier]), 0);
  const wrong = badBox
    ? "Give each ticked tier a share from 0 to 100."
    : splitProblem(built);
  const left = total === null || kept.length === 0 ? 0 : WHOLE_BP - total;
  /* What is wrong once Save was pressed, unless the total line says it already. */
  const unsaid = marked && left === 0 ? wrong : null;
  const unchanged =
    split !== null &&
    kept.length === TIERS.filter((tier) => split[tier] !== undefined).length &&
    kept.every((tier) => !badBox && split[tier] === toBp(typed[tier]));
  const spreadEvenly = () => {
    const shares = evenWeights(kept.length);
    setTyped((current) => {
      const next = { ...current };
      kept.forEach((tier, index) => {
        next[tier] = bpToText(shares[index] as number);
      });
      return next;
    });
  };

  const press = (event: React.FormEvent) => {
    event.preventDefault();
    if (unchanged) return onClose();
    if (wrong === null) return void submit(built);
    setMarked(true);
    const form = event.currentTarget;
    requestAnimationFrame(() =>
      (
        form.querySelector<HTMLElement>('[aria-invalid="true"]') ??
        form.querySelector<HTMLElement>('input[type="number"]') ??
        form.querySelector<HTMLElement>("input")
      )?.focus(),
    );
  };

  const submit = async (value: ApiTierSplit | null) => {
    if (saving) return;
    setSaving(true);
    setRefusal(null);
    try {
      setRefusal(await onSave(value));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={title}
      description={description}
      footer={
        <>
          {split !== null && (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={saving}
              onClick={() => void submit(null)}
            >
              {removeLabel}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="accent" type="submit" form={id} loading={saving}>
            Save split
          </Button>
        </>
      }
    >
      <form id={id} noValidate onSubmit={press} className="flex flex-col gap-4">
        <ul className="divide-y divide-line border-y border-line">
          {TIERS.map((tier) => (
            <li
              key={tier}
              className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 py-1.5"
            >
              <Checkbox
                label={TIER_LABEL[tier]}
                checked={ticked[tier]}
                onChange={(event) =>
                  setTicked((current) => ({
                    ...current,
                    [tier]: event.target.checked,
                  }))
                }
              />
              {ticked[tier] && (
                <div className="w-28">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={WEIGHT_STEP}
                    suffix="%"
                    aria-label={`Share for ${TIER_LABEL[tier]}`}
                    aria-invalid={
                      marked && weightTextProblem(typed[tier]) !== null
                        ? true
                        : undefined
                    }
                    value={typed[tier]}
                    onChange={(event) => {
                      const value = event.target.value;
                      setTyped((current) => ({ ...current, [tier]: value }));
                    }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p role="status" className="tabular text-body-sm font-medium">
            {left !== 0 && (
              <span className="text-ink">
                {totalOffWords({ where: null, leftBp: left })}
              </span>
            )}
          </p>
          {kept.length > 1 && (
            <button
              type="button"
              onClick={spreadEvenly}
              className="cursor-pointer text-body-sm font-medium text-accent-text underline-offset-4 hover:underline"
            >
              Split evenly
            </button>
          )}
        </div>
        {(refusal ?? unsaid) !== null && (
          <p role="alert" className="text-body-sm text-ink">
            {refusal ?? unsaid}
          </p>
        )}
      </form>
    </Modal>
  );
}
