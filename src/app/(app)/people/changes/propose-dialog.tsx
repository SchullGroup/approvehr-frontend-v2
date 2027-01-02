"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Callout,
  Field,
  Input,
  Modal,
  SearchPicker,
  Select,
  Textarea,
  useToast,
  type PickerOption,
} from "@/components/ui";
import { LinkedQueryField } from "@/components/queries/linked-query";
import { ApiError } from "@/lib/api/client";
import type {
  ApiFieldSnapshot,
  EmploymentChangeBody,
} from "@/lib/api/endpoints";
import { PayField, type PaidPer } from "@/components/people/pay";
import { useEmployee, useEmployeeSearch } from "@/lib/store/employees-api";
import { useDepartments } from "@/lib/store/departments";
import { useFeatures } from "@/lib/store/features";
import { useEmploymentChangeActions } from "@/lib/store/employment-changes";
import { useOrgTimezone } from "@/lib/store/session";
import { money } from "@/lib/pay/flags";
import { todayIn } from "@/lib/time";

export type Kind = EmploymentChangeBody["kind"];

const ALL_KINDS: { id: Kind; label: string; hint: string }[] = [
  {
    id: "PROMOTION",
    label: "Promotion",
    hint: "A new job title, usually with more money.",
  },
  {
    id: "TRANSFER",
    label: "Transfer",
    hint: "Another department, office or manager. No more money implied, a move that also pays more is a promotion.",
  },
  {
    id: "GRADE_CHANGE",
    label: "Grade change",
    hint: "The grade moves and the job title does not. A regrade after a job evaluation is an ordinary act.",
  },
  {
    id: "PAY_CHANGE",
    label: "Pay change",
    hint: "Pay moves and nothing else does. A rise, a market correction, a cut.",
  },
];

/**
 * Propose a promotion, transfer, regrade or pay change.
 *
 * ## Only the fields you fill in are part of the change
 *
 * Every input starts blank and blank means "leave it alone". That is the one
 * thing on this form somebody could get wrong in a way that costs money: a
 * shape where every field carried the current value and was submitted whole
 * would make every proposal a claim about all six, so approving a transfer
 * would also re-affirm a salary nobody discussed. The API stores only what
 * moves, and this form only sends what was typed.
 *
 * ## The effective date leads, and it is the person's to choose
 *
 * `effectiveOn` is the whole feature — the change is written on that day and
 * not before — so it is the second field rather than a detail at the bottom.
 * It starts empty and the form will not save without one. It used to default
 * to the first of next month, which put a pay change a month away without
 * anybody choosing it (Crafwell, 7 Dec 2026): a date nobody picked is a date
 * nobody checked, in either direction.
 *
 * ## Who
 *
 * A search over the whole company, not a select of the directory's first page,
 * which stopped at 25 people (U18). The record page opens it for one person,
 * with the kind of change already chosen, which is how pay, title and
 * department are changed there (U14).
 */
export function ProposeChangeDialog({
  onClose,
  person: fixedPerson,
  kind: initialKind = "PROMOTION",
}: {
  onClose: () => void;
  /** Opened from somebody's record: the person is not chosen here. */
  person?: { id: string; name: string };
  kind?: Kind;
}) {
  const { propose, readOnly } = useEmploymentChangeActions();
  const search = useEmployeeSearch();
  const departments = useDepartments();
  const toast = useToast();
  const timeZone = useOrgTimezone();

  const [chosen, setChosen] = useState<PickerOption | null>(
    fixedPerson ? { value: fixedPerson.id, label: fixedPerson.name } : null,
  );
  const employeeId = chosen?.value ?? "";
  const [kind, setKind] = useState<Kind>(initialKind);
  /* Empty on purpose: the date is the person's to choose, not the form's. */
  const [effectiveOn, setEffectiveOn] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [pay, setPay] = useState("");
  const [paidPer, setPaidPer] = useState<PaidPer | null>(null);
  const [departmentId, setDepartmentId] = useState("");
  const [note, setNote] = useState("");
  const [queryId, setQueryId] = useState("");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  /* The full record, for what they are paid and called now. The search
     answers with names only. */
  const person = useEmployee(employeeId).employee;

  /* As they are paid now, until somebody says otherwise. */
  const per = paidPer ?? (person?.dailyRate != null ? "day" : "month");
  const paidNow =
    person?.dailyRate != null
      ? `Currently ${money(Math.round(person.dailyRate * 100))} a day.`
      : person?.grossMonthly
        ? `Currently ${money(Math.round(person.grossMonthly * 100))} a month.`
        : "In naira.";

  /* No grade change where the company does not use salary grades. */
  const { grades } = useFeatures();
  const KINDS = ALL_KINDS.filter((k) => grades || k.id !== "GRADE_CHANGE");
  const kindHint = KINDS.find((k) => k.id === kind)?.hint ?? "";

  /* Built once, read twice — for the submit guard and for the summary. A
     second copy assembled at submit time is how a form comes to send something
     other than what it showed. */
  const to = useMemo<ApiFieldSnapshot>(() => {
    const next: ApiFieldSnapshot = {};
    if (jobTitle.trim()) next.jobTitle = jobTitle.trim();
    if (pay.trim()) {
      const naira = Number(pay);
      if (Number.isFinite(naira) && naira >= 0) {
        /* Kobo, and rounded once. Typing 450000.005 is not a salary, and a
           float reaching the API would be the one money bug this codebase has
           already paid for twice. */
        const kobo = Math.round(naira * 100);
        if (per === "day") next.dailyRateKobo = kobo;
        else next.grossMonthlyKobo = kobo;
      }
    }
    if (departmentId) next.departmentId = departmentId;
    return next;
  }, [jobTitle, pay, per, departmentId]);

  const movesSomething = Object.keys(to).length > 0;
  /* A query is never linked to a change of pay, whatever the change is called: pay as a penalty
     needs counsel's advice first, so the server does not offer it and says so. Said here before
     the press rather than after it, in the server's own sentence. */
  const movesPay =
    to.grossMonthlyKobo !== undefined || to.dailyRateKobo !== undefined;
  const canSave =
    !saving &&
    !readOnly &&
    employeeId !== "" &&
    effectiveOn !== "" &&
    movesSomething &&
    note.trim() !== "";

  async function save() {
    setSaving(true);
    setFailure(null);
    try {
      await propose({
        employeeId,
        kind,
        effectiveOn,
        to,
        note: note.trim(),
        ...(queryId !== "" && !movesPay ? { queryId } : {}),
      });
      toast.push({
        tone: "success",
        title: `Proposed for ${chosen?.label ?? "them"}`,
        detail:
          "It is waiting for somebody who can approve employment changes.",
      });
      onClose();
    } catch (error) {
      setFailure(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Something went wrong. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Propose an employment change"
      description="It goes to somebody who can approve it, and is written on the date you set, not before."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!canSave}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : "Send for approval"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {fixedPerson ? (
          <div>
            <p className="text-meta text-muted">Who</p>
            <p className="mt-0.5 text-body-sm text-ink">{fixedPerson.name}</p>
          </div>
        ) : (
          <Field label="Who" required>
            <SearchPicker
              selected={chosen}
              onSelect={setChosen}
              onQueryChange={search.search}
              options={search.options}
              pending={search.pending}
              failed={search.failed}
              onRetry={search.retry}
              more={search.more}
              placeholder="Search for somebody"
              aria-label="Who"
            />
          </Field>
        )}

        <Field label="What kind of change" help={kindHint}>
          <Select
            value={kind}
            onChange={(e) => setKind(e.currentTarget.value as Kind)}
          >
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Takes effect on"
          required
          help="Their record is written on this day and not before. Today or later: payslips already issued were worked out on the old figures."
        >
          <Input
            type="date"
            min={todayIn(timeZone)}
            value={effectiveOn}
            onChange={(e) => setEffectiveOn(e.currentTarget.value)}
          />
        </Field>

        <Field
          label="New job title"
          {...(person ? { help: `Currently ${person.jobTitle}.` } : {})}
          optional
        >
          <Input
            value={jobTitle}
            onChange={(e) => setJobTitle(e.currentTarget.value)}
            placeholder="Leave blank to keep it"
          />
        </Field>

        <PayField
          label="New pay"
          per={per}
          onPer={setPaidPer}
          optional
          help={paidNow}
          type="number"
          min={0}
          step="0.01"
          value={pay}
          onChange={(e) => setPay(e.currentTarget.value)}
          placeholder="Leave blank to keep it"
        />

        <Field label="New department" optional>
          <Select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.currentTarget.value)}
          >
            <option value="">Leave it as it is</option>
            {departments.flat.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Why"
          required
          help="This is the part somebody reads back in a dispute years later."
        >
          <Textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
          />
        </Field>

        {/* A note that this followed a query about the same person. Nothing for somebody who does
            not work queries or when there is none to link; for a change of pay, the reason it is
            not offered. */}
        {movesPay ? (
          employeeId !== "" && (
            <p className="text-body-sm text-muted">
              A query cannot be linked to a change of pay. Pay as a penalty
              needs counsel&apos;s advice first, so it is not offered.
            </p>
          )
        ) : (
          <LinkedQueryField
            subjectId={employeeId}
            value={queryId}
            onChange={setQueryId}
          />
        )}

        {!movesSomething && employeeId !== "" && (
          <Callout tone="warning" title="Nothing is being changed">
            Fill in at least one of the three boxes above, or there is nothing
            for anybody to approve.
          </Callout>
        )}

        {failure && <Callout tone="danger">{failure}</Callout>}
      </div>
    </Modal>
  );
}
