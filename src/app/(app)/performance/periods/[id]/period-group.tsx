"use client";

import { useState } from "react";
import { Checkbox, Disclosure, useToast } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { listMeta, toggled } from "@/lib/performance/period-group";
import { useCycleMutations } from "@/lib/store/performance";

/**
 * One list of a draft period's group: the job roles it covers, or the teams.
 *
 * Closed until opened, because most periods name neither and a reveal that holds a long list
 * should not push the page down. What is chosen is on its header ("2 chosen", or the default).
 * Every tick is its own save, sending the **whole** list (the API replaces it, and an empty list
 * clears it), the way the page's other switches save the moment they are flipped. A refusal is the
 * API's own sentence, and the list goes back to what the period holds.
 *
 * An id the catalogue does not list (a role archived since it was chosen) is shown, ticked and
 * named as not listed, so it can be unticked: a period never reads as covering fewer people than
 * it holds.
 *
 * Only on a draft. Once a period starts the API refuses a change, and a control whose only outcome
 * is a refusal is not drawn.
 */
export function GroupPicker({
  cycleId,
  field,
  title,
  any,
  options,
  selected,
  unlisted,
  onChanged,
}: {
  cycleId: string;
  field: "jobRoleIds" | "teamIds";
  title: string;
  /** What an empty list means, in words: "Any job role". */
  any: string;
  options: readonly { id: string; label: string }[];
  /** What the period holds. */
  selected: readonly string[];
  /** The label for a chosen id the catalogue no longer lists. */
  unlisted: string;
  onChanged: () => void;
}) {
  const periods = useCycleMutations();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const known = new Set(options.map((one) => one.id));
  const orphans = selected.filter((id) => !known.has(id));
  if (options.length === 0 && orphans.length === 0) return null;

  const set = async (id: string, on: boolean) => {
    setBusy(true);
    try {
      await periods.updateCycle(cycleId, {
        [field]: toggled(selected, id, on),
      });
      onChanged();
    } catch (caught) {
      toast.push({
        title: "That did not save",
        tone: "danger",
        detail:
          caught instanceof ApiError
            ? caught.message
            : "Could not change that.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Disclosure
      title={title}
      meta={
        <span className="text-body-sm text-muted">
          {listMeta(selected.length, any)}
        </span>
      }
      level={4}
      dense
    >
      <div className="flex flex-col gap-2">
        {options.map((one) => (
          <Checkbox
            key={one.id}
            label={one.label}
            checked={selected.includes(one.id)}
            disabled={busy}
            onChange={(event) => void set(one.id, event.target.checked)}
          />
        ))}
        {orphans.map((id) => (
          <Checkbox
            key={id}
            label={unlisted}
            checked
            disabled={busy}
            onChange={() => void set(id, false)}
          />
        ))}
      </div>
    </Disclosure>
  );
}
