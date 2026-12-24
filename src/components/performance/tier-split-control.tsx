"use client";

import { useState } from "react";
import { Badge, Button, Checkbox, Input, Modal } from "@/components/ui";
import { evenWeights, weightLabel } from "@/lib/api/performance";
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
 * written here is the sum (`splitProblem`), in the server's own words, so a total is said
 * while somebody is typing. It starts again each time it opens (`useOpenSession`).
 */
export function TierSplitDialog(props: DialogProps) {
  const session = useOpenSession(props.open);
  return <TierSplitDialogForm key={session} {...props} />;
}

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
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const kept = TIERS.filter((tier) => ticked[tier]);
  /* A box that is not a share is a problem to fix, never a zero. */
  const badBox = kept.some((tier) => weightTextProblem(typed[tier]) !== null);
  const built: ApiTierSplit = {};
  if (!badBox) for (const tier of kept) built[tier] = toBp(typed[tier]);
  const problem = kept.length === 0 || badBox ? null : splitProblem(built);
  const total = badBox
    ? null
    : kept.reduce((sum, tier) => sum + toBp(typed[tier]), 0);
  const unchanged =
    split !== null &&
    kept.length === TIERS.filter((tier) => split[tier] !== undefined).length &&
    kept.every((tier) => !badBox && split[tier] === toBp(typed[tier]));
  const canSave = kept.length > 0 && !badBox && problem === null && !unchanged;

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

  const submit = async (value: ApiTierSplit | null) => {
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
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={!canSave}
            onClick={() => void submit(built)}
          >
            Save split
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {refusal && (
          <p role="alert" className="text-body-sm text-ink">
            {refusal}
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {TIERS.map((tier) => (
            <li
              key={tier}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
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
                <div className="w-32">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={WEIGHT_STEP}
                    suffix="%"
                    aria-label={`Share for ${TIER_LABEL[tier]}`}
                    aria-invalid={
                      weightTextProblem(typed[tier]) !== null ? true : undefined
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
        <div className="flex flex-wrap items-center gap-3">
          {total !== null && kept.length > 0 && (
            <Badge>Total {weightLabel(total)}</Badge>
          )}
          {kept.length > 1 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={spreadEvenly}
            >
              Split evenly
            </Button>
          )}
        </div>
        {problem && (
          <p role="status" className="text-body-sm text-danger-text">
            {problem}
          </p>
        )}
        {kept.length === 0 && split === null && (
          <p className="text-meta text-muted">
            Choose at least one tier, or leave it as it is.
          </p>
        )}
      </div>
    </Modal>
  );
}
