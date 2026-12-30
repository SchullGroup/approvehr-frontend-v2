"use client";

import { useState } from "react";
import { Button, Checkbox } from "@/components/ui";
import type { Dictionary } from "@/lib/imports/spec";
import type {
  ImportCheckNotice,
  ImportPrerequisite,
} from "@/lib/imports/surface";
import type { CheckOutcome } from "@/lib/store/imports";
import { CheckNotices } from "./check-notices";
import { lacking, unpayable } from "./missing-details";
import { LineButton, Step } from "./parts";
import { fieldOf, rowsWord, wrongTitle, type Question } from "./questions";

const count = (value: number): string => value.toLocaleString("en-NG");

/**
 * What the button says it will do, in the numbers it will do it in.
 *
 * "Add 486 people and update 12", not "Confirm" and not "Import". It is the last thing somebody reads
 * before five hundred salaries land in a payroll system. And what it will not do: a button that says "Add
 * 47 people" over a file of 50 is true and incomplete, and the three it is silent about are found at the
 * first payroll run.
 */
export function confirmLabel(
  noun: { one: string; many: string },
  toCreate: number,
  toUpdate: number,
  toSkip = 0,
): string {
  const word = (value: number): string => (value === 1 ? noun.one : noun.many);
  const doing =
    toCreate > 0 && toUpdate > 0
      ? `Add ${count(toCreate)} ${word(toCreate)} and update ${count(toUpdate)}`
      : toCreate > 0
        ? `Add ${count(toCreate)} ${word(toCreate)}`
        : toUpdate > 0
          ? `Update ${count(toUpdate)} ${word(toUpdate)}`
          : "Nothing to import";
  return toSkip > 0 ? `${doing}, leave ${count(toSkip)} out` : doing;
}

/** What the check said, from the first row when it is not the same sentence for all of them. */
const remarkOf = (one: Extract<Question, { kind: "wrong" }>): string => {
  const [first] = one.issues;
  if (!first) return "";
  return one.issues.every((issue) => issue.problem === first.problem)
    ? first.problem
    : `Row ${String(first.row)}: ${first.problem}`;
};

/**
 * Everything the file will do, on a few lines, over the one button that does it.
 *
 * A line that can still be changed carries the way to change it. A line that would read nought is not
 * drawn.
 */
export function Summary({
  dictionary,
  prerequisites,
  check,
  questions,
  notices,
  leftOut,
  decisions,
  onOpen,
  onAskAgain,
  onUnpaid,
  onOptional,
  onColumns,
  onDownload,
  back,
  error,
  refusal,
  recheck,
  onConfirm,
  confirming,
}: {
  dictionary: Dictionary<string>;
  prerequisites: Readonly<Record<string, ImportPrerequisite>>;
  check: CheckOutcome;
  questions: readonly Question[];
  notices: readonly ImportCheckNotice[];
  leftOut: readonly string[];
  decisions: Readonly<Record<number, "skip" | "update">>;
  onOpen: (question: string) => void;
  /** Asks these again from the first, as they were asked before. */
  onAskAgain: (questions: readonly string[]) => void;
  onUnpaid: () => void;
  onOptional: () => void;
  onColumns: () => void;
  onDownload: () => void;
  back: { label: string; onSelect: () => void };
  error: string | null;
  /** Why nothing can be imported from here, in demo mode. */
  refusal: string | null;
  /** The button that checks again, while something typed has not been checked. */
  recheck: React.ReactNode;
  onConfirm: (options: { sendInvitations: boolean }) => void;
  confirming: boolean;
}) {
  const [sendInvitations, setSendInvitations] = useState(true);
  const { noun } = dictionary;
  const people = (n: number): string =>
    `${count(n)} ${n === 1 ? noun.one : noun.many}`;

  const invites = check.toInvite ?? 0;
  const willImport = check.toCreate + check.toUpdate;
  const hasDuplicates = questions.some((one) => one.kind === "duplicates");
  /* Somebody chose to leave these alone. Nothing is wrong with them. */
  const leftAlone = check.problems.filter(
    (row) => row.duplicate !== null && decisions[row.row] === "skip",
  ).length;
  const broken = Math.max(0, check.toSkip - leftAlone);
  const stops = questions.filter(
    (one) =>
      (one.kind === "wrong" && one.blocking) ||
      (one.kind === "unknown" && one.blocking),
  );
  const unknown = questions.flatMap((one) =>
    one.kind === "unknown" && !one.blocking ? [one] : [],
  );
  /* A notice says it better, so its rows are not a line as well. */
  const noticed = new Set(notices.flatMap((one) => one.field ?? []));
  const warned = questions.flatMap((one) =>
    one.kind === "wrong" && !one.blocking ? [one] : [],
  );
  const lines = warned.filter(
    (one) => !noticed.has(fieldOf(dictionary, one.field) ?? ""),
  );
  const noPay = unpayable(check.problems);
  const optional = lacking(check.problems).length;

  return (
    <Step
      title={
        willImport > 0 ? "Ready to import" : "There is nothing to import yet"
      }
      line={
        check.rowsChecked < check.totalRows
          ? `The ${rowsWord(check.rowsChecked)} that did not go in last time`
          : undefined
      }
      back={back}
      error={error}
      actions={
        recheck ??
        (refusal === null ? (
          <Button
            variant="accent"
            loading={confirming}
            disabled={willImport === 0 || !check.authoritative}
            onClick={() => {
              onConfirm({ sendInvitations: invites === 0 || sendInvitations });
            }}
          >
            {willImport === 0
              ? "Nothing to import"
              : confirmLabel(
                  noun,
                  check.toCreate,
                  check.toUpdate,
                  check.toSkip,
                )}
          </Button>
        ) : (
          <p className="max-w-prose text-body-sm text-muted">{refusal}</p>
        ))
      }
    >
      <ul className="border-t border-line">
        {check.toCreate > 0 && (
          <Line>
            {people(check.toCreate)}{" "}
            {check.authoritative ? "to add" : "to read"}
          </Line>
        )}
        {check.toUpdate > 0 && (
          <Line
            {...(hasDuplicates
              ? {
                  action: "Change",
                  onAction: () => {
                    onOpen("duplicates");
                  },
                }
              : {})}
          >
            {people(check.toUpdate)} to update
          </Line>
        )}
        {broken > 0 && (
          <Line
            {...(stops.length > 0
              ? {
                  action: "Fix",
                  onAction: () => {
                    onAskAgain(stops.map((one) => one.key));
                  },
                }
              : {})}
            also="Download"
            onAlso={onDownload}
          >
            {rowsWord(broken)} left out
          </Line>
        )}
        {leftAlone > 0 && (
          <Line
            action="Change"
            onAction={() => {
              onOpen("duplicates");
            }}
          >
            {people(leftAlone)} left alone, already on your list
          </Line>
        )}
        {unknown.map((one) => {
          const about = prerequisites[one.about];
          return (
            <Line
              key={one.key}
              action="Change"
              onAction={() => {
                onOpen(one.key);
              }}
              {...(about ? { detail: about.otherwise } : {})}
            >
              {about
                ? `${String(one.names.length)} ${one.names.length === 1 ? about.one : about.many}`
                : one.names.map((name) => name.name).join(", ")}
            </Line>
          );
        })}
        <CheckNotices
          notices={notices}
          onOpen={(notice) => {
            const about = warned.find(
              (one) =>
                notice.field !== undefined &&
                fieldOf(dictionary, one.field) === notice.field,
            );
            return about
              ? () => {
                  onOpen(about.key);
                }
              : null;
          }}
        />
        {noPay.length > 0 && (
          <Line action="See who" onAction={onUnpaid}>
            {people(noPay.length)} cannot be paid until their{" "}
            {[
              ...new Set(
                noPay.flatMap((row) =>
                  row.missing
                    .filter((item) => item.important)
                    .map((item) => item.column),
                ),
              ),
            ].join(" and ")}{" "}
            is on record
          </Line>
        )}
        {lines.map((one) => (
          <Line
            key={one.key}
            action="Look"
            onAction={() => {
              onOpen(one.key);
            }}
            detail={remarkOf(one)}
          >
            {wrongTitle(one.column, one.reason, new Set(one.items).size, false)}
          </Line>
        ))}
        {optional > 0 && (
          <Line action="Fill in" onAction={onOptional}>
            {people(optional)} missing an optional detail
          </Line>
        )}
        {/* One fact about the company and not one sentence a row. Tax is worked out the same either way. */}
        {check.missingOrgTaxState && (
          <Line
            href="/settings/company"
            action="Set it"
            detail="Tax is still deducted correctly. Only where it is filed waits for this."
          >
            Your company has no default PAYE state
          </Line>
        )}
        {leftOut.length > 0 && (
          <Line
            action="Change"
            onAction={onColumns}
            detail={
              leftOut.length > 6
                ? `${leftOut.slice(0, 6).join(", ")} and ${String(leftOut.length - 6)} more`
                : leftOut.join(", ")
            }
          >
            {leftOut.length === 1
              ? "1 column left out"
              : `${String(leftOut.length)} columns left out`}
          </Line>
        )}
      </ul>

      {/* How many people this emails, said before it happens, with a way to add them without (U54). */}
      {recheck === null && refusal === null && invites > 0 && (
        <div className="mt-5">
          <Checkbox
            checked={sendInvitations}
            onChange={(event) => {
              setSendInvitations(event.target.checked);
            }}
            label={`Send invitations now (${count(invites)} ${invites === 1 ? "email" : "emails"})`}
          />
        </div>
      )}
    </Step>
  );
}

function Line({
  children,
  detail,
  action,
  onAction,
  href,
  also,
  onAlso,
}: {
  children: React.ReactNode;
  detail?: React.ReactNode;
  action?: string;
  onAction?: () => void;
  /** Opens beside the import, which stays where it is. */
  href?: string;
  also?: string;
  onAlso?: () => void;
}) {
  return (
    <li className="flex items-start justify-between gap-6 border-b border-line py-3 text-body-sm">
      <div className="min-w-0 pt-1">
        <p className="text-ink">{children}</p>
        {detail && <p className="text-muted">{detail}</p>}
      </div>
      <div className="flex shrink-0 gap-5">
        {also && <LineButton onClick={onAlso}>{also}</LineButton>}
        {action &&
          (href ? (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-8 items-center font-medium text-accent-text underline-offset-4 hover:underline"
            >
              {action}
            </a>
          ) : (
            <LineButton onClick={onAction}>{action}</LineButton>
          ))}
      </div>
    </li>
  );
}
