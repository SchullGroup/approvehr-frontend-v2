"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Button,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  APPRAISER_ROLES,
  APPRAISER_ROLE_HELP,
  APPRAISER_ROLE_LABEL,
  FULL_WEIGHT_BP,
  evenWeights,
  weightLabel,
  weightProblem,
  type ApiAppraiserEntry,
  type AppraiserRole,
} from "@/lib/api/performance";
import { SharedProjectOptions } from "@/components/performance/shared-project-options";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useFeatureSettings } from "@/lib/store/features";
import type { SharedColleague } from "@/lib/api/shared-projects";
import { useSharedProjects } from "@/lib/store/shared-projects";
import { useHeldWhileOpen } from "@/lib/use-held-while-open";

/**
 * One set of appraisers, replaced whole: the dialog behind a period's row, a person's own setting and a
 * group's rule.
 *
 * ## Why the dialog sends the set and not one appraiser
 *
 * Because "the weights make 100%" is only checkable against a set. An endpoint that added one appraiser at a
 * time would leave the first of three sitting at 34%, so either the rule is checked at some later moment
 * nothing can see, or it is not a rule. The API takes a `PUT` of the whole set for exactly that reason, and
 * this dialog is shaped to match it rather than the other way round.
 *
 * ## Adding a row re-splits the weights
 *
 * `evenWeights` splits in whole basis points that sum to exactly 10000: three ways is 33.34/33.33/33.33, not
 * three 33.33s that make 99.99. Somebody who wants an uneven split types over it; somebody who just wants
 * three appraisers never has to think about the arithmetic. This is the entire reason weights are integer
 * basis points rather than percentages.
 *
 * ## One dialog, three owners
 *
 * It was `AppraisersDialog` in `appraiser-map.tsx`, written for one person in one period. A person's own
 * setting and a team's rule are the same act on a different record, so a second copy would drift on the one
 * thing here that has a rule (the weights), and it is this file instead. What differs is passed in: who the
 * set is for (so they are not offered as their own appraiser), who cannot be taken off, and what to say when
 * it is empty.
 */

type DraftRow = {
  appraiserId: string;
  role: AppraiserRole;
  /** Percent as typed. Converted to whole basis points on save, once. */
  weightPct: string;
  note: string;
};

const bpOf = (pct: string): number => Math.round(Number(pct || "0") * 100);

export type AppraiserSetSeed = {
  appraiserId: string;
  role: AppraiserRole;
  weightBp: number;
  note: string | null;
};

export function AppraiserSetDialog({
  title,
  description,
  subjectId,
  initial,
  startWith,
  locked = [],
  emptyNote,
  saveLabel = "Save",
  blocked = null,
  onSave,
  onSaved,
  onClose,
  children,
}: {
  title: string;
  description: string;
  /**
   * The person the set is for, who is not offered as their own appraiser and whose shared projects are
   * listed first where the company asked for that. Null for a group: nobody is excluded here (the server
   * does not apply a rule to somebody it names), and there is no one person to ask about.
   */
  subjectId: string | null;
  /** What is saved now. */
  initial: readonly AppraiserSetSeed[];
  /** The obvious first row when nothing is saved: their line manager. Null for a group. */
  startWith: string | null;
  /** People who have already sent their review: they can change weight and cannot be taken off. */
  locked?: readonly { id: string; name: string }[];
  /** What to say when the set is empty, which is how a mapping, a setting or a rule is removed. */
  emptyNote: { title: string; body: string };
  saveLabel?: string;
  /** Something the caller needs first (a group chosen). Said when Save is pressed without it. */
  blocked?: string | null;
  onSave: (entries: ApiAppraiserEntry[]) => Promise<unknown>;
  onSaved: () => void;
  onClose: () => void;
  /** Fields the caller needs above the rows (which group a rule is for). */
  children?: ReactNode;
}) {
  const { employees } = useEmployeeDirectory({ pageSize: 200 });
  /* The people who shared a project with the person, listed first, where the company asked for it. */
  const { workInAnswers } = useFeatureSettings();
  const shared = useSharedProjects(subjectId, workInAnswers === true);

  const [rows, setRows] = useState<DraftRow[]>(() =>
    initial.length > 0
      ? initial.map((one) => ({
          appraiserId: one.appraiserId,
          role: one.role,
          weightPct: String(one.weightBp / 100),
          note: one.note ?? "",
        }))
      : /* The obvious starting point: their line manager, all of it. Not an empty row: the ordinary answer
           should need no typing.

           With no line manager it is still one row rather than none, and that is a click removed: opening
           on an empty list meant pressing "Add an appraiser" before there was anything to choose from, on a
           dialog whose entire purpose is to choose one. An untouched blank row is filtered out of
           `entries`, so "nobody assigned" still reads as nobody assigned and saving an empty set still
           undoes a mapping. */
        [
          {
            appraiserId: startWith ?? "",
            role: "LINE_MANAGER" as AppraiserRole,
            weightPct: "100",
            note: "",
          },
        ],
  );
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /* Save has been pressed on a set that cannot be sent: from then on what is wrong with it is said, and
     follows the rows as they change. */
  const [tried, setTried] = useState(false);

  /** Everybody but the subject: the API refuses a self-appraisal outright. */
  const candidates = useMemo(
    () =>
      employees
        .filter((person) => person.id !== subjectId)
        .map((person) => ({
          id: person.id,
          name: `${person.firstName} ${person.lastName}`,
          jobTitle: person.jobTitle,
        })),
    [employees, subjectId],
  );

  /* Somebody who has already sent their review cannot be dropped: the API refuses it, because a submitted
     mark counting for nothing with no record of why is worse than a stale mapping. Their row is shown, and
     locked. */
  const lockedIds = new Set(locked.map((one) => one.id));

  const entries: ApiAppraiserEntry[] = rows
    .filter((draft) => draft.appraiserId !== "")
    .map((draft) => ({
      appraiserId: draft.appraiserId,
      role: draft.role,
      weightBp: bpOf(draft.weightPct),
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    }));

  const weightIssue = weightProblem(entries);
  const duplicated =
    new Set(entries.map((entry) => entry.appraiserId)).size !== entries.length;
  const lineManagers = entries.filter(
    (entry) => entry.role === "LINE_MANAGER",
  ).length;
  const missingSubmitted = locked.filter(
    (one) => !entries.some((entry) => entry.appraiserId === one.id),
  );

  /* Every one of these is the API's rule, checked here so it lands while the row is still on screen. The
     server is where each of them is real. */
  const localProblem =
    blocked ??
    (duplicated
      ? "The same person is listed twice. Each appraiser should appear once, with one role."
      : lineManagers > 1
        ? "Only one person can be the line manager. Make the others functional managers or project leads."
        : missingSubmitted.length > 0
          ? `${missingSubmitted
              .map((one) => one.name)
              .join(
                ", ",
              )} already sent their appraisal. Change their share instead of taking them off.`
          : entries.some((entry) => entry.weightBp < 1)
            ? "An appraiser needs some share. Remove them instead."
            : weightIssue);

  const setRow = (index: number, patch: Partial<DraftRow>) =>
    setRows((current) =>
      current.map((draft, at) =>
        at === index ? { ...draft, ...patch } : draft,
      ),
    );

  const resplit = (next: DraftRow[]): DraftRow[] => {
    const split = evenWeights(next.length);
    return next.map((draft, at) => ({
      ...draft,
      weightPct: String((split[at] ?? 0) / 100),
    }));
  };

  const addRow = () =>
    setRows((current) =>
      resplit([
        ...current,
        {
          appraiserId: "",
          role: "FUNCTIONAL_MANAGER" as AppraiserRole,
          weightPct: "0",
          note: "",
        },
      ]),
    );

  const removeRow = (index: number) =>
    setRows((current) => {
      const next = current.filter((_, at) => at !== index);
      return next.length === 0 ? next : resplit(next);
    });

  const splitEvenly = () => setRows((current) => resplit(current));

  const save = () => {
    if (localProblem !== null) {
      setTried(true);
      return;
    }
    setFailed(null);
    setBusy(true);
    void (async () => {
      try {
        await onSave(entries);
        onSaved();
      } catch (caught) {
        setFailed(
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
        );
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={description}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p
            className={cn(
              "tabular text-body-sm",
              entries.length > 0 && weightIssue
                ? "text-warning-text"
                : "text-muted",
            )}
          >
            {entries.length === 0
              ? "Nobody assigned"
              : `${weightLabel(entries.reduce((sum, entry) => sum + entry.weightBp, 0))} of ${weightLabel(FULL_WEIGHT_BP)}`}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="accent" loading={busy} onClick={save}>
              {saveLabel}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {(failed ?? (tried ? localProblem : null)) !== null && (
          <p role="alert" className="text-body-sm text-ink">
            {failed ?? localProblem}
          </p>
        )}

        {children}

        {rows.length === 0 ? (
          <div className="border-y border-line py-4">
            <p className="text-body-sm font-medium text-ink">
              {emptyNote.title}
            </p>
            <p className="mt-1 text-body-sm text-muted">{emptyNote.body}</p>
          </div>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((draft, index) => {
              const isLocked = lockedIds.has(draft.appraiserId);
              return (
                <li key={index} className="flex flex-col gap-2 py-4">
                  <div className="grid gap-3 sm:grid-cols-[2fr_1.4fr_5.5rem_auto]">
                    <Field label="Appraiser" required>
                      <AppraiserSelect
                        value={draft.appraiserId}
                        onChange={(value) =>
                          setRow(index, { appraiserId: value })
                        }
                        candidates={candidates}
                        colleagues={shared.colleagues}
                      />
                    </Field>

                    <Field
                      label="As their"
                      help={APPRAISER_ROLE_HELP[draft.role]}
                    >
                      <Select
                        value={draft.role}
                        onChange={(event) => {
                          const value = event.target.value as AppraiserRole;
                          setRow(index, { role: value });
                        }}
                      >
                        {APPRAISER_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {APPRAISER_ROLE_LABEL[role]}
                          </option>
                        ))}
                      </Select>
                    </Field>

                    <Field label="Share %" required>
                      <Input
                        type="number"
                        min="0.01"
                        max="100"
                        step="0.01"
                        value={draft.weightPct}
                        onChange={(event) => {
                          const value = event.target.value;
                          setRow(index, { weightPct: value });
                        }}
                      />
                    </Field>

                    {/* `note` has no input: it stays on the draft and is still sent, so that editing a set does
                        not wipe one that was written before the field went. */}
                    <IconButton
                      label="Remove this appraiser"
                      variant="ghost"
                      disabled={isLocked}
                      onClick={() => removeRow(index)}
                      className="justify-self-end sm:mt-7"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </IconButton>
                  </div>

                  {isLocked && (
                    <p className="text-meta text-muted">
                      Already sent this appraisal, so they cannot be taken off.
                      Their share can change.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={addRow}>
            <Plus aria-hidden="true" className="size-4" />
            Add an appraiser
          </Button>
          {rows.length > 1 && (
            <Button variant="ghost" onClick={splitEvenly}>
              Split evenly
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/**
 * One appraiser's list in the dialog that shares the mark. The answer about who shared a project arrives
 * when the dialog opens and can land while somebody already has this list open, so it is held while it is
 * open: see `useHeldWhileOpen`.
 */
function AppraiserSelect({
  value,
  onChange,
  candidates,
  colleagues,
}: {
  value: string;
  onChange: (value: string) => void;
  candidates: { id: string; name: string; jobTitle: string }[];
  colleagues: SharedColleague[] | null;
}) {
  const held = useHeldWhileOpen(colleagues);
  return (
    <Select
      value={value}
      onFocus={held.hold}
      onMouseDown={held.press}
      onKeyDown={held.hold}
      onBlur={held.release}
      onChange={(event) => {
        held.release();
        onChange(event.target.value);
      }}
    >
      <option value="">Choose somebody</option>
      <SharedProjectOptions
        people={candidates}
        colleagues={held.shown}
        text={(person) => `${person.name}, ${person.jobTitle}`}
      />
    </Select>
  );
}
