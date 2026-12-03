"use client";

import { useState } from "react";
import { Badge, Button, Checkbox, Input, Modal } from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { evenWeights, weightLabel } from "@/lib/api/performance";
import {
  TIER_LABEL,
  TIERS,
  splitProblem,
  splitWords,
  type ApiTierSplit,
  type Tier,
} from "@/lib/api/appraiser-tiers";
import {
  WEIGHT_STEP,
  bpToText,
  toBp,
  weightTextProblem,
} from "@/lib/performance/weight-text";
import { useTierSplits } from "@/lib/store/appraiser-tiers";
import { useOpenSession } from "@/lib/use-open-session";

/**
 * How one section's score is split across the tiers of appraiser: one button that says it, and a small dialog
 * to change it.
 *
 * It decides nothing. Whether a section can have a split (`askedOfManager`), what is saved, and every refusal are
 * the server's; the only rule written here is the sum (`splitProblem`), in the server's own words, so a total is
 * said while somebody is typing. The server checks it as well and its sentence is what is shown when it refuses.
 *
 * ## Absent is not "not split"
 *
 * Nothing is drawn until the company's splits have been read, and nothing for a server that has none: a button
 * that says **Not split** over a server that cannot split would claim a setting that does not exist.
 *
 * ## A new form every time it opens
 *
 * The dialog holds what was ticked and typed, and starts again each time it opens (`useOpenSession`).
 */
export function TierSplitControl({
  sectionId,
  name,
}: {
  sectionId: string;
  name: string;
}) {
  const splits = useTierSplits();
  const state = splits.sectionOf(sectionId);
  const [open, setOpen] = useState(false);
  if (splits.view === null || state === null) return null;

  if (!state.askedOfManager) {
    return (
      <span className="text-meta text-muted">
        Not asked of the manager, so it has no tiers.
      </span>
    );
  }
  const words = state.split === null ? "Not split" : splitWords(state.split);
  if (!splits.view.editable) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-body-sm text-ink">{words}</span>
        <span className="text-meta text-muted">
          Changing it needs permission to manage settings.
        </span>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      {/* The name begins with the words drawn on the button, then says whose they are, because there is one
          of these on every section. */}
      {/* The words are the split itself, so they can be long (three tiers with their shares). A button does not
          wrap by default, so on a phone it ran out of its card: it may wrap and may not be wider than the row. */}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-auto min-h-8 max-w-full whitespace-normal py-1.5 text-left"
        aria-label={`${words}, appraiser tiers for ${name}`}
        onClick={() => setOpen(true)}
      >
        {words}
      </Button>
      <InfoTooltip
        label={`About appraiser tiers for ${name}`}
        text="A section's score can be split across the manager, the team lead and management. A tier with nobody in it, or nobody who has answered, counts for nothing and its share is spread over the others."
      />
      <TierSplitDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Appraiser tiers for ${name}`}
        description="Choose which tiers count for this section and how much each counts for. A tier left out does not count."
        removeLabel="Remove split"
        split={state.split}
        onSave={async (split) => {
          try {
            await splits.save(sectionId, split);
            setOpen(false);
            return null;
          } catch (caught) {
            return caught instanceof Error
              ? caught.message
              : "That did not save. Try again.";
          }
        }}
      />
    </span>
  );
}

/**
 * The same control as a labelled row of a section's settings (`Appraiser tiers`), for the framework editor's
 * grid: nothing at all, label included, until there is something true to say.
 */
export function TierSplitRow({
  sectionId,
  name,
}: {
  sectionId: string;
  name: string;
}) {
  const splits = useTierSplits();
  if (splits.view === null || splits.sectionOf(sectionId) === null) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="flex w-32 shrink-0 items-center gap-1 whitespace-nowrap text-body-sm font-medium text-ink">
        Appraiser tiers
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <TierSplitControl sectionId={sectionId} name={name} />
      </div>
    </div>
  );
}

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

/** The split editor: tick the tiers that count, give each a share, and save the whole. Exported for a question's own split. */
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
          <Button variant="secondary" onClick={onClose} disabled={saving}>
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
          <p role="alert" className="text-body-sm text-danger-text">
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
              variant="secondary"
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
