"use client";

import { useState, useSyncExternalStore } from "react";
import {
  Card,
  CardBody,
  Checkbox,
  Disclosure,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiCycle } from "@/lib/api/performance";
import {
  GROUP_FIXED,
  groupOf,
  groupSentence,
  listMeta,
  toggled,
} from "@/lib/performance/period-group";
import { useDepartments } from "@/lib/store/departments";
import { useJobRoles } from "@/lib/store/job-roles";
import { useCycleMutations } from "@/lib/store/performance";
import { useTeams } from "@/lib/store/teams";

/**
 * Which of the two lists are open, kept outside the list that is drawn.
 *
 * A tick is a save, a save reads the whole page again, and the page shows its loading state while it does:
 * everything under it is taken away and comes back new. A list that held its own open state came back
 * closed after every tick, so choosing a second job role meant opening the list again. The state lives here
 * because nothing under the page survives that read, and it is keyed by period and list so two periods never
 * share one.
 */
const openLists = new Set<string>();
const watchers = new Set<() => void>();
const watch = (notify: () => void) => {
  watchers.add(notify);
  return () => void watchers.delete(notify);
};
function useRememberedOpen(key: string): [boolean, () => void] {
  const open = useSyncExternalStore(
    watch,
    () => openLists.has(key),
    () => false,
  );
  const toggle = () => {
    if (openLists.has(key)) openLists.delete(key);
    else openLists.add(key);
    watchers.forEach((notify) => notify());
  };
  return [open, toggle];
}
/** Forget every open list. For a test, which shares this module with the one before it. */
export function forgetOpenLists() {
  openLists.clear();
  watchers.forEach((notify) => notify());
}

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
  const [open, toggleOpen] = useRememberedOpen(`${cycleId}:${field}`);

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
      open={open}
      onToggle={toggleOpen}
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

/**
 * Who a period that has started appraises, as it was fixed: the departments, the group it was limited to,
 * and whether the Owner and the HR manager were left out.
 *
 * Read only, with the reason: the API refuses a change once forms were written for the people it covered,
 * and a control whose only outcome is that refusal is not drawn. Nothing on a started period said which
 * group it was for before this, so somebody opening "Managers round" months later saw three people on the
 * People tab and no word about why.
 *
 * Plain text, not a banner: it is a fact about the period beside its other settings. The group row is
 * absent for a server that does not send the group (absent is not "everybody"), and the Owner and HR
 * manager rows are always known.
 */
export function PeriodWhoSummary({ period }: { period: ApiCycle }) {
  const { flat } = useDepartments();
  const roles = useJobRoles();
  const teams = useTeams();
  const group = groupOf(period);
  const said =
    group === null
      ? null
      : groupSentence(group, {
          jobRole: (id) => roles.roles.find((one) => one.id === id)?.title,
          team: (id) => teams.teams.find((one) => one.id === id)?.name,
        });
  const covers =
    period.departmentIds.length === 0
      ? "The whole company"
      : period.departmentIds
          .map(
            (id) => flat.find((one) => one.id === id)?.name ?? "A department",
          )
          .join(", ");
  return (
    <Card>
      <CardBody className="flex flex-col gap-3">
        <p className="text-body-sm font-semibold text-ink">Who is appraised</p>
        <dl className="flex flex-col gap-2 text-body-sm">
          <SummaryRow label="People in" text={covers} />
          {group !== null && (
            <SummaryRow
              label="Limited to"
              text={said ?? "Nobody in particular"}
            />
          )}
          <SummaryRow
            label="The Owner"
            text={period.appraiseOwner ? "Appraised" : "Left out"}
          />
          <SummaryRow
            label="The HR manager"
            text={period.appraiseHrManager ? "Appraised" : "Left out"}
          />
        </dl>
        <p className="text-body-sm text-muted">{GROUP_FIXED}</p>
      </CardBody>
    </Card>
  );
}

function SummaryRow({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="shrink-0 text-muted sm:w-36">{label}</dt>
      <dd className="min-w-0 text-ink">{text}</dd>
    </div>
  );
}
