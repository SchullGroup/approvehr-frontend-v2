"use client";

import { useState } from "react";
import { Button, Select } from "@/components/ui";
import type { Dictionary } from "@/lib/imports/spec";
import { normalizeKey } from "@/lib/imports/spec";
import type { ImportPrerequisite } from "@/lib/imports/surface";
import { useCan } from "@/lib/permissions";
import { useDepartments } from "@/lib/store/departments";
import { AnswerRow, FixInput, Step } from "./parts";
import { rowsWord, type Question, type UnknownName } from "./questions";

type Unknown = Extract<Question, { kind: "unknown" }>;

/** Not a department's name: a name cannot be blank or hold a slash of this kind. */
const ADD = "\u0000add";
const NONE = "\u0000none";

type Props = {
  dictionary: Dictionary<string>;
  question: Unknown;
  prerequisite: ImportPrerequisite | undefined;
  fixes: Readonly<Record<string, string>>;
  onFix: (row: number, heading: string, value: string) => void;
  onRecheck: () => Promise<boolean>;
  after: string | undefined;
  back: { label: string; onSelect: () => void };
  busy: boolean;
  error: string | null;
  /** `true` when something was added outside the file, so the check has to run again. */
  onSettle: (changed?: boolean) => void;
};

/**
 * Names in the file the company does not have.
 *
 * One answer for a name, however many rows use it. A department can be made here, because a name is all
 * it is; it can also be one that exists under another spelling, or left off. The rest are made on their
 * own screens, which open beside this one so the import is still here afterwards.
 */
export function AskUnknown(props: Props) {
  const canAdd = useCan("MANAGE_SETTINGS");
  return props.question.about === "departments" && canAdd ? (
    <NewDepartments {...props} />
  ) : (
    <OtherNames {...props} />
  );
}

const titleFor = (
  names: readonly UnknownName[],
  prerequisite: ImportPrerequisite | undefined,
): string => {
  const [only] = names;
  if (!prerequisite)
    return `${String(names.length)} ${names.length === 1 ? "name is" : "names are"} not known`;
  return names.length === 1 && only
    ? `1 ${prerequisite.one}`
    : `${String(names.length)} ${prerequisite.many}`;
};

const usedBy = (dictionary: Dictionary<string>, one: UnknownName): string => {
  const rows = new Set(one.issues.map((issue) => issue.row));
  const [first] = one.issues;
  if (rows.size === 0) return "";
  if (rows.size === 1 && first) return first.who;
  return `${String(rows.size)} ${dictionary.noun.many}`;
};

/** Gives every row that used the name the same new one, or takes the change back. */
const spread = (
  one: UnknownName,
  onFix: Props["onFix"],
  value: string,
): void => {
  for (const issue of one.issues) onFix(issue.row, issue.field, value);
};

const fixOf = (one: UnknownName, fixes: Props["fixes"]): string => {
  const [first] = one.issues;
  return first ? (fixes[`${String(first.row)}:${first.field}`] ?? "") : "";
};

function NewDepartments({
  dictionary,
  question,
  prerequisite,
  fixes,
  onFix,
  onRecheck,
  after,
  back,
  busy,
  error,
  onSettle,
}: Props) {
  const departments = useDepartments();
  const [choice, setChoice] = useState<Readonly<Record<string, string>>>({});
  const [adding, setAdding] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const chosen = (one: UnknownName): string =>
    choice[one.name] ?? (fixOf(one, fixes) || ADD);
  const toAdd = question.names.filter((one) => chosen(one) === ADD);

  async function carryOn() {
    setRefused(null);
    if (toAdd.length === 0) {
      onSettle();
      return;
    }
    setAdding(true);
    /* One refusal does not stop the others: somebody else may have just added that one. */
    const results = await Promise.allSettled(
      toAdd.map((one) => departments.create({ name: one.name })),
    );
    const failed = results.filter((one) => one.status === "rejected").length;
    setAdding(false);
    if (failed === 0) {
      onSettle(true);
      return;
    }
    setRefused(
      failed === toAdd.length
        ? "That did not work. Try again, or add them from Departments."
        : `${String(toAdd.length - failed)} of ${String(toAdd.length)} were added. Try the rest again.`,
    );
    await onRecheck();
  }

  return (
    <Step
      title={titleFor(question.names, prerequisite)}
      after={after}
      back={back}
      error={refused ?? error}
      actions={
        <Button
          variant="accent"
          loading={busy || adding}
          onClick={() => void carryOn()}
        >
          {toAdd.length > 0
            ? `Add ${String(toAdd.length)} ${toAdd.length === 1 ? "department" : "departments"}`
            : "Carry on"}
        </Button>
      }
    >
      <ul className="border-t border-line">
        {question.names.map((one) => (
          <AnswerRow
            key={one.name}
            title={one.name}
            detail={usedBy(dictionary, one)}
          >
            <Select
              aria-label={`What to do about ${one.name}`}
              value={chosen(one)}
              onChange={(event) => {
                const next = event.target.value;
                setChoice((was) => ({ ...was, [one.name]: next }));
                spread(one, onFix, next === ADD || next === NONE ? "" : next);
              }}
            >
              <option value={ADD}>Add it</option>
              <option value={NONE}>
                {question.blocking
                  ? one.issues.length > 1
                    ? "Leave those rows out"
                    : "Leave that row out"
                  : "Leave it empty"}
              </option>
              {departments.flat.length > 0 && (
                <optgroup label="Use one you have">
                  {departments.flat.map((department) => (
                    <option key={department.id} value={department.name}>
                      {department.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </AnswerRow>
        ))}
      </ul>
    </Step>
  );
}

function OtherNames({
  dictionary,
  question,
  prerequisite,
  fixes,
  onFix,
  onRecheck,
  after,
  back,
  busy,
  error,
  onSettle,
}: Props) {
  const rows = new Set(
    question.names.flatMap((one) => one.issues.map((issue) => issue.row)),
  );
  const changed = question.names.some((one) => {
    const fix = fixOf(one, fixes);
    return fix !== "" && normalizeKey(fix) !== normalizeKey(one.name);
  });

  return (
    <Step
      title={titleFor(question.names, prerequisite)}
      line={
        prerequisite && (
          <>
            {prerequisite.otherwise}{" "}
            {prerequisite.action && (
              <a
                href={prerequisite.action.href}
                target="_blank"
                rel="noreferrer"
                className="font-medium whitespace-nowrap text-accent-text underline-offset-4 hover:underline"
              >
                {prerequisite.action.label}
              </a>
            )}
          </>
        )
      }
      after={after}
      back={back}
      error={error}
      actions={
        <>
          {/* Never greyed out: the name may have just been added on its own screen, in the other tab. */}
          <Button
            variant={question.blocking || changed ? "accent" : "secondary"}
            className={question.blocking || changed ? "" : "order-2"}
            loading={busy}
            onClick={() => void onRecheck()}
          >
            Check again
          </Button>
          {(question.blocking || !changed) && (
            <Button
              variant={question.blocking ? "secondary" : "accent"}
              disabled={busy}
              onClick={() => {
                onSettle();
              }}
            >
              {question.blocking
                ? `Leave ${rowsWord(rows.size)} out`
                : "Carry on"}
            </Button>
          )}
        </>
      }
    >
      <ul className="border-t border-line">
        {question.names.map((one) => {
          const [first] = one.issues;
          return (
            <AnswerRow
              key={one.name}
              title={one.name}
              detail={usedBy(dictionary, one)}
            >
              {first && first.field !== "" && (
                <FixInput
                  dictionary={dictionary}
                  heading={first.field}
                  label={`Instead of ${one.name}`}
                  value={fixOf(one, fixes)}
                  onFix={(value) => {
                    spread(one, onFix, value);
                  }}
                />
              )}
            </AnswerRow>
          );
        })}
      </ul>
    </Step>
  );
}
