"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Checkbox,
  Field,
  FieldRow,
  FieldSet,
  Input,
  Modal,
  Select,
  Switch,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  STATUTORY,
  validateSettings,
  type PayrollSettings,
  type PensionComponent,
} from "@/lib/payroll/settings";
import type { DeductionKey } from "@/lib/payroll/use-settings";
import { TakeHomeLine } from "./take-home";

/** Everything about pay that is a rule and not an allowance or a deduction. */
export type Rule = "paye" | "pension" | "nhf" | "split" | "days" | "checks";

const PARTS: readonly PensionComponent[] = ["basic", "housing", "transport"];
export const PART_NAME: Record<PensionComponent, string> = {
  basic: "Basic",
  housing: "Housing",
  transport: "Transport",
};

/**
 * The three statutory deductions, each asked as a question a business owner can
 * answer from memory. `off` says what the answer means for the payslip.
 */
const DEDUCTED = {
  paye: {
    key: "payeEnabled",
    title: "PAYE",
    question: "Deduct PAYE",
    on: "Income tax comes off every salary and goes to the state tax office each month.",
    off: "Nobody's pay has tax taken off it, and payslips show no PAYE line.",
  },
  pension: {
    key: "pensionEnabled",
    title: "Pension",
    question: "Run a pension scheme",
    on: "Staff pay in from their salary and the company adds its own share on top.",
    off: "Nothing is deducted, nothing is added on top, and there is no pension schedule to file.",
  },
  nhf: {
    key: "nhfEnabled",
    title: "National Housing Fund",
    question: "Deduct the National Housing Fund",
    on: "It comes off pay and goes to the Federal Mortgage Bank.",
    off: "Nothing is deducted, and staff cannot draw on the fund for a mortgage.",
  },
} as const satisfies Record<
  "paye" | "pension" | "nhf",
  {
    key: DeductionKey;
    title: string;
    question: string;
    on: string;
    off: string;
  }
>;

const TITLE: Record<Rule, string> = {
  paye: DEDUCTED.paye.title,
  pension: DEDUCTED.pension.title,
  nhf: DEDUCTED.nhf.title,
  split: "How salary is split",
  days: "Working days in a month",
  checks: "Checks before paying",
};

/** Which of the problems `validateSettings` names belong to this rule. */
const OWNS: Record<Rule, (field: string) => boolean> = {
  paye: () => false,
  pension: (field) => field.startsWith("pension."),
  nhf: (field) => field.startsWith("nhf."),
  split: (field) => field.startsWith("salarySplit"),
  days: (field) => field === "workingDaysPerMonth",
  checks: (field) => field.startsWith("exceptions."),
};

/** A fraction as somebody types it: 0.075 is "7.5". */
const typed = (rate: number): string => String(+(rate * 100).toFixed(2));
const digits = (text: string): string => text.replace(/[^\d.]/g, "");

/**
 * One rule about pay, changed and saved on its own.
 *
 * Whether a deduction is made at all saves through `saveDeduction` and the
 * numbers through `save`, which never touches those three: each is sent only
 * when it changed, and in that order, so the numbers are never saved for a
 * deduction the server refused to switch on.
 */
export function RuleDialog({
  open,
  rule,
  settings,
  onClose,
  saveDeduction,
  save,
}: {
  open: boolean;
  rule: Rule;
  settings: PayrollSettings;
  onClose: () => void;
  saveDeduction: (key: DeductionKey, value: boolean) => Promise<void>;
  save: (next: PayrollSettings) => Promise<void> | void;
}) {
  const [draft, setDraft] = useState(() => structuredClone(settings));
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const change = (edit: (next: PayrollSettings) => void) =>
    setDraft((was) => {
      const next = structuredClone(was);
      edit(next);
      return next;
    });

  const problems = validateSettings(draft).filter((issue) =>
    OWNS[rule](issue.field),
  );
  const at = (field: string) =>
    problems.find((issue) => issue.field === field)?.message;
  const error = (field: string) => {
    const message = at(field);
    return message ? { error: message } : {};
  };

  const deducted =
    rule === "paye" || rule === "pension" || rule === "nhf"
      ? DEDUCTED[rule]
      : null;
  const on =
    rule === "paye" || rule === "pension" || rule === "nhf"
      ? draft[rule].enabled
      : true;

  const switched =
    draft.paye.enabled !== settings.paye.enabled ||
    draft.pension.enabled !== settings.pension.enabled ||
    draft.nhf.enabled !== settings.nhf.enabled;
  const numbers = (value: PayrollSettings) =>
    JSON.stringify({
      days: value.workingDaysPerMonth,
      split: value.salarySplit,
      pension: { ...value.pension, enabled: null },
      nhf: { ...value.nhf, enabled: null },
      checks: value.exceptions,
    });
  const edited = numbers(draft) !== numbers(settings);

  async function submit() {
    setBusy(true);
    setRefused(null);
    try {
      if (deducted && switched) await saveDeduction(deducted.key, on);
      if (edited) await save(draft);
      onClose();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError || caught instanceof Error
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={rule === "checks" || rule === "pension" ? "md" : "sm"}
      title={TITLE[rule]}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={problems.length > 0 || !(switched || edited)}
            onClick={() => void submit()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}

        {deducted && (
          <Switch
            label={deducted.question}
            description={on ? deducted.on : deducted.off}
            checked={on}
            onChange={(event) => {
              const next = event.target.checked;
              change((value) => {
                if (rule === "paye") value.paye.enabled = next;
                if (rule === "pension") value.pension.enabled = next;
                if (rule === "nhf") value.nhf.enabled = next;
              });
            }}
          />
        )}

        {rule === "pension" && on && (
          <>
            <FieldRow phone="pair">
              <Field label="Staff pay" {...error("pension.employeeRate")}>
                <Rate
                  value={draft.pension.employeeRate}
                  onChange={(rate) =>
                    change((value) => {
                      value.pension.employeeRate = rate;
                    })
                  }
                />
              </Field>
              <Field label="Company adds" {...error("pension.employerRate")}>
                <Rate
                  value={draft.pension.employerRate}
                  onChange={(rate) =>
                    change((value) => {
                      value.pension.employerRate = rate;
                    })
                  }
                />
              </Field>
            </FieldRow>
            <p className="-mt-2 text-meta text-muted">
              {`By law, at least ${String(STATUTORY.pensionEmployeeMin * 100)}% and ${String(STATUTORY.pensionEmployerMin * 100)}%.`}
            </p>
            <FieldSet legend="Worked out on" {...error("pension.basis")}>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                {PARTS.map((part) => (
                  <Checkbox
                    key={part}
                    label={PART_NAME[part]}
                    checked={draft.pension.basis.includes(part)}
                    onChange={(event) => {
                      const ticked = event.target.checked;
                      change((value) => {
                        value.pension.basis = ticked
                          ? [...value.pension.basis, part]
                          : value.pension.basis.filter((one) => one !== part);
                      });
                    }}
                  />
                ))}
              </div>
            </FieldSet>
          </>
        )}

        {rule === "nhf" && on && (
          <FieldRow phone="pair">
            <Field label="Staff pay" {...error("nhf.rate")}>
              <Rate
                value={draft.nhf.rate}
                onChange={(rate) =>
                  change((value) => {
                    value.nhf.rate = rate;
                  })
                }
              />
            </Field>
            <Field label="Worked out on">
              <Select
                value={draft.nhf.basis}
                onChange={(event) => {
                  const basis = event.target.value as "basic" | "gross";
                  change((value) => {
                    value.nhf.basis = basis;
                  });
                }}
              >
                <option value="basic">Basic salary</option>
                <option value="gross">Gross pay</option>
              </Select>
            </Field>
          </FieldRow>
        )}

        {rule === "split" && (
          <>
            <div className="grid grid-cols-3 gap-3 [&>*]:min-w-0">
              {PARTS.map((part) => (
                <Field
                  key={part}
                  label={PART_NAME[part]}
                  {...error(`salarySplit.${part}`)}
                >
                  <Rate
                    value={draft.salarySplit[part]}
                    onChange={(rate) =>
                      change((value) => {
                        value.salarySplit[part] = rate;
                      })
                    }
                  />
                </Field>
              ))}
            </div>
            {at("salarySplit") && (
              <p role="alert" className="-mt-2 text-body-sm text-danger-text">
                {at("salarySplit")}
              </p>
            )}
          </>
        )}

        {rule === "days" && (
          <Field
            label="Days"
            {...(draft.workingDaysPerMonth > 0
              ? {
                  help: `One day of unpaid leave takes off 1/${String(draft.workingDaysPerMonth)} of a month's pay.`,
                }
              : {})}
            {...error("workingDaysPerMonth")}
          >
            <Input
              inputMode="numeric"
              className="tabular w-28"
              value={draft.workingDaysPerMonth || ""}
              onChange={(event) => {
                const days = Number(event.target.value.replace(/\D/g, ""));
                change((value) => {
                  value.workingDaysPerMonth = days;
                });
              }}
            />
          </Field>
        )}

        {rule === "checks" && (
          <>
            <FieldSet legend="Stop the payroll when">
              <div className="flex flex-col gap-3">
                {(
                  [
                    ["requireBankAccount", "Somebody has no bank account"],
                    ["requirePensionPin", "Somebody has no pension PIN"],
                    [
                      "blockNegativeNet",
                      "Somebody's take-home is zero or less",
                    ],
                  ] as const
                ).map(([key, label]) => (
                  <Checkbox
                    key={key}
                    label={label}
                    checked={draft.exceptions[key]}
                    onChange={(event) => {
                      const ticked = event.target.checked;
                      change((value) => {
                        value.exceptions[key] = ticked;
                      });
                    }}
                  />
                ))}
              </div>
            </FieldSet>
            <Field
              label="Point out take-home that moved by more than"
              {...error("exceptions.netSwingThreshold")}
            >
              <Rate
                className="w-28"
                value={draft.exceptions.netSwingThreshold}
                onChange={(rate) =>
                  change((value) => {
                    value.exceptions.netSwingThreshold = rate;
                  })
                }
              />
            </Field>
          </>
        )}

        {rule !== "days" && rule !== "checks" && (
          <TakeHomeLine settings={draft} valid={problems.length === 0} />
        )}
      </div>
    </Modal>
  );
}

/**
 * A percentage. It holds its own text while somebody types, because "7." on the
 * way to 7.5 is not a number yet and must not be turned back into 7.
 */
function Rate({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (rate: number) => void;
  className?: string;
}) {
  const [text, setText] = useState(() => typed(value));
  const box = (
    <Input
      inputMode="decimal"
      autoComplete="off"
      suffix="%"
      value={text}
      onChange={(event) => {
        const next = digits(event.target.value);
        setText(next);
        onChange((Number(next) || 0) / 100);
      }}
    />
  );
  return className ? <div className={className}>{box}</div> : box;
}
