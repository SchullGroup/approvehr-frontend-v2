"use client";

import { useState } from "react";
import {
  Avatar,
  Button,
  Input,
  Modal,
  Select,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { naira } from "@/lib/api/payroll";
import { koboFrom } from "@/lib/payroll/line-types";
import { NIGERIAN_STATES } from "@/lib/reference/lists";
import { useEmployeeMutations } from "@/lib/store/employees-api";
import { useGrades } from "@/lib/store/grades";
import { usePayrollActions } from "@/lib/store/payroll";

/** The one true sentence for every exclusion this table can create. */
const MISSING_PAY_EXCLUSION_REASON =
  "No monthly pay was on file when this payroll was checked.";

/**
 * Everybody with no pay agreed, in one list with one save.
 *
 * A box left empty is simply not done yet. "Leave off" takes somebody off this
 * payroll, with a reason on the record. The write is the employee record's own,
 * so a figure set here and one set on the record cannot disagree.
 */
export function MissingPayDialog({
  open,
  onClose,
  runId,
  rows,
  disabled,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  runId: string;
  rows: readonly {
    employeeId: string;
    name: string;
    department: string;
    salaryGradeId: string | null;
  }[];
  disabled?: boolean;
  onSaved: () => void;
}) {
  const employees = useEmployeeMutations();
  const actions = usePayrollActions();
  const grades = useGrades({ pageSize: 100 });
  const [pay, setPay] = useState<Record<string, string>>({});
  /* Seeded from the grade each person is already on. */
  const [grade, setGrade] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      rows
        .filter((row) => row.salaryGradeId)
        .map((row) => [row.employeeId, row.salaryGradeId as string]),
    ),
  );
  /* A figure typed by hand is never overwritten by a later grade change. */
  const [typed, setTyped] = useState<ReadonlySet<string>>(new Set());
  const [leftOff, setLeftOff] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountOf = (id: string) => (koboFrom(pay[id] ?? "") ?? 0) / 100;
  const toPay = rows.filter(
    (row) => !leftOff.has(row.employeeId) && amountOf(row.employeeId) > 0,
  );
  const toLeave = rows.filter((row) => leftOff.has(row.employeeId));
  const locked = disabled || saving;

  function pickGrade(employeeId: string, gradeId: string) {
    setGrade((prior) => ({ ...prior, [employeeId]: gradeId }));
    if (typed.has(employeeId)) return;
    const picked = grades.rows.find((g) => g.id === gradeId);
    if (picked) {
      setPay((prior) => ({
        ...prior,
        [employeeId]: String(naira(picked.midGrossKobo)),
      }));
    }
  }

  const toggle = (employeeId: string) =>
    setLeftOff((prior) => {
      const next = new Set(prior);
      if (!next.delete(employeeId)) next.add(employeeId);
      return next;
    });

  async function save() {
    setSaving(true);
    setError(null);
    const failed: string[] = [];
    for (const row of toPay) {
      try {
        await employees.update(row.employeeId, {
          grossMonthly: amountOf(row.employeeId),
          ...(grades.on && grade[row.employeeId]
            ? { salaryGradeId: grade[row.employeeId] }
            : {}),
        });
      } catch {
        failed.push(row.name);
      }
    }
    for (const row of toLeave) {
      try {
        await actions.exclude(runId, {
          employeeId: row.employeeId,
          reason: MISSING_PAY_EXCLUSION_REASON,
        });
      } catch {
        failed.push(row.name);
      }
    }
    setSaving(false);
    if (failed.length > 0) {
      setError(`Not saved for ${failed.join(", ")}. Try again.`);
    }
    onSaved();
    if (failed.length === 0) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={`${rows.length} ${rows.length === 1 ? "person has" : "people have"} no pay set`}
      size="lg"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={disabled || toPay.length + toLeave.length === 0}
            onClick={() => void save()}
          >
            Save
          </Button>
        </>
      }
    >
      <ul className="-my-3 divide-y divide-line">
        {rows.map((row) => {
          const off = leftOff.has(row.employeeId);
          return (
            <li
              key={row.employeeId}
              className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={row.name} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-medium text-ink">
                    {row.name}
                  </p>
                  {row.department && row.department !== "—" && (
                    <p className="text-meta text-muted">{row.department}</p>
                  )}
                </div>
              </div>
              {off ? (
                <p className="text-body-sm text-muted">Left off this payroll</p>
              ) : (
                <div className="flex gap-3">
                  {/* A company with no salary grades is not asked for one. */}
                  {grades.on && grades.rows.length > 0 && (
                    <Select
                      aria-label={`Salary grade for ${row.name}`}
                      className="sm:w-40"
                      value={grade[row.employeeId] ?? ""}
                      disabled={locked}
                      onChange={(event) =>
                        pickGrade(row.employeeId, event.target.value)
                      }
                    >
                      <option value="">No grade</option>
                      {grades.rows.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.code} {g.name}
                        </option>
                      ))}
                    </Select>
                  )}
                  <Input
                    inputMode="decimal"
                    placeholder="₦ a month"
                    aria-label={`Monthly gross for ${row.name}`}
                    className="tabular sm:w-36"
                    value={pay[row.employeeId] ?? ""}
                    disabled={locked}
                    onChange={(event) => {
                      const { value } = event.target;
                      setPay((prior) => ({
                        ...prior,
                        [row.employeeId]: value,
                      }));
                      setTyped((prior) => new Set(prior).add(row.employeeId));
                    }}
                  />
                </div>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="self-start sm:w-20 sm:self-auto"
                disabled={locked}
                onClick={() => toggle(row.employeeId)}
              >
                {off ? "Undo" : "Leave off"}
              </Button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-4 text-body-sm text-danger-text">
          {error}
        </p>
      )}
    </Modal>
  );
}

/**
 * PAYE state for everybody who has none. It never stops a payroll: the tax is
 * right either way, and only the state filing needs it.
 */
export function MissingTaxStateDialog({
  open,
  onClose,
  rows,
  disabled,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  rows: readonly { employeeId: string; name: string; department: string }[];
  disabled?: boolean;
  onSaved: () => void;
}) {
  const employees = useEmployeeMutations();
  const [state, setState] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filled = rows.filter((row) => state[row.employeeId]);

  async function save() {
    setSaving(true);
    setError(null);
    const failed: string[] = [];
    for (const row of filled) {
      try {
        await employees.update(row.employeeId, {
          taxState: state[row.employeeId],
        });
      } catch {
        failed.push(row.name);
      }
    }
    setSaving(false);
    if (failed.length > 0) {
      setError(
        `Everybody else went through. This did not: ${failed.join(", ")}. Try them again.`,
      );
    } else {
      setState({});
      onClose();
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={`${rows.length} ${rows.length === 1 ? "person has" : "people have"} no PAYE state`}
      size="lg"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Close
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={disabled || filled.length === 0}
            onClick={() => void save()}
          >
            Save
          </Button>
        </>
      }
    >
      <TableWrap>
        <THead>
          <TH>Name</TH>
          <TH className="w-56">PAYE state</TH>
        </THead>
        <TBody>
          {rows.map((row) => (
            <TR key={row.employeeId}>
              <TDPrimary
                avatar={row.name}
                title={row.name}
                subtitle={row.department}
              />
              <TD>
                <Select
                  aria-label={`PAYE state for ${row.name}`}
                  placeholder="Not set"
                  value={state[row.employeeId] ?? ""}
                  disabled={disabled || saving}
                  onChange={(event) =>
                    setState((prior) => ({
                      ...prior,
                      [row.employeeId]: event.target.value,
                    }))
                  }
                >
                  {NIGERIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>
      {error && <p className="mt-3 text-meta text-danger-text">{error}</p>}
    </Modal>
  );
}
