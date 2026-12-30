"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from "@/components/ui";
import { LinkedQueryField } from "@/components/queries/linked-query";
import { ApiError } from "@/lib/api/client";
import {
  EXIT_KINDS,
  type ApiExit,
  NON_HR_EXIT_KINDS,
  type ExitKind,
} from "@/lib/api/offboarding";
import { useStartExit } from "@/lib/store/offboarding";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDate } from "@/lib/time";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { useToday } from "@/lib/use-today";
import { useOpenSession } from "@/lib/use-open-session";

/**
 * Who this exit is about, when the caller already knows.
 *
 * `employeeId` alone would be enough to *submit*, and not enough to *render*:
 * the dialog has to say whose exit this is, and an id is not a sentence. So the
 * two travel together, and the union makes the id-without-a-name combination
 * unwriteable rather than something this file has to have a fallback for.
 *
 * The other half of the union is the plain "opened from the exit register" case,
 * where nobody has been chosen and the picker asks.
 */
type Subject =
  | { employeeId: string; employeeName: string }
  | { employeeId?: undefined; employeeName?: undefined };

/**
 * HR recording somebody's exit.
 *
 * Four fields, and every one of them is used: who, what kind, when their last
 * day is, and why. `reason` is required because "why did they leave" is the
 * field every report and every unfair-dismissal question comes back to, and a
 * nullable column collects nulls.
 *
 * The employee themselves gets a shorter form — see `<Resign />`. This one is
 * longer only because it has to name a person and can record a dismissal.
 *
 * ## Arriving from somebody's record
 *
 * Pass `employeeId` and `employeeName` and the dialog stops asking who. Two
 * things follow, and both are the point rather than side effects:
 *
 * 1. **The picker is not rendered, so the directory is never fetched.** It lives
 *    in `<PersonPicker />` below precisely so that the hook inside it does not
 *    run — a record page should not pull two hundred employees to record one
 *    person's exit, and a `<Select>` holding a preselected id with no matching
 *    option yet renders *blank* while the list is in flight, which is a wrong
 *    name on a consequential form.
 * 2. **The person is stated, not offered.** You opened this from their record;
 *    a picker there is a way to start the wrong person's exit from the right
 *    page. Cancel and open the register if it was somebody else.
 *
 * Nothing here pre-checks whether they already have an exit open. The API
 * refuses that by name — "…already has an exit in progress. Open that one
 * instead of starting a second." — and the demo store refuses in the same
 * words, so the refusal is shown rather than guessed at.
 *
 * ## `restrictKinds`
 *
 * A Departmental Lead reaches this same dialog from a report's record page,
 * and the API restricts what they — like a self-service starter — may record
 * to a resignation or a retirement (`offboarding/service.ts#create`). Pass
 * `restrictKinds` so the picker only ever offers what the API would accept,
 * rather than letting somebody choose "We let them go" and find out from a
 * 403 after typing a reason.
 */
export function StartExitDialog(props: StartExitProps) {
  /* A new form each time it opens, keyed by whose exit it is. A query chosen for one person's exit
     must never be left chosen for another's: the link is a note about why, and a wrong one is a
     claim about somebody else's employment. */
  const session = useOpenSession(props.open, props.employeeId ?? null);
  return <StartExitForm key={session} {...props} />;
}

type StartExitProps = {
  open: boolean;
  onClose: () => void;
  onStarted: (exitId: string) => void;
  restrictKinds?: boolean;
} & Subject;

function StartExitForm({
  open,
  onClose,
  onStarted,
  restrictKinds = false,
  employeeId: fixedId,
  employeeName: fixedName,
}: StartExitProps) {
  const router = useRouter();
  const toast = useToast();
  const { start } = useStartExit();
  const today = useToday();
  const timeZone = useOrgTimezone();

  const [chosenId, setChosenId] = useState("");
  const [kind, setKind] = useState<ExitKind>("RESIGNATION");
  const [lastWorkingDay, setLastWorkingDay] = useState("");
  const [reason, setReason] = useState("");
  const [queryId, setQueryId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* The fixed subject wins outright. It is a prop, so it cannot be edited into
     disagreement with what the picker last held. */
  const employeeId = fixedId ?? chosenId;

  const ready =
    employeeId !== "" && lastWorkingDay !== "" && reason.trim().length >= 3;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const started = await start({
        employeeId,
        kind,
        reason: reason.trim(),
        lastWorkingDay,
        /* Only a termination can follow a query; the server refuses any other kind. */
        ...(kind === "TERMINATION" && queryId !== "" ? { queryId } : {}),
      });
      /* A toast and not a moment, deliberately. The page this lands on already
         says what is next — "{manager} has to release them", or "HR has to
         approve this next" — in its own words and in the place somebody acts
         on it, so a second screen here would only say it twice. What the page
         cannot say is that the exit now exists, for whom, and how big the
         checklist behind it is. */
      toast.push({
        title: `Exit started for ${started.employee.name}`,
        tone: "success",
        detail: startedDetail(started),
      });
      onStarted(started.id);
      router.push(`/people/offboarding/${started.id}`);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "That did not work. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start an exit"
      description="This builds their leaving checklist straight away."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!ready || busy}
            onClick={() => void submit()}
          >
            {busy ? "Starting…" : "Start the checklist"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <p className="text-body-sm text-danger-text">{error}</p>}

        {fixedName === undefined ? (
          <PersonPicker value={chosenId} onChange={setChosenId} />
        ) : (
          /* Not a `<Field>`: it renders a `<label htmlFor>` against an id it
             generates, and with no control to carry that id the label points at
             nothing — the same defect the employee wizard had on six labels.
             There is nothing to fill in here, so there is nothing to label. */
          <div className="flex flex-col gap-1.5">
            <p className="text-body-sm font-medium text-ink">Who is leaving</p>
            <p className="rounded-md border border-line bg-canvas px-3 py-2 text-ink">
              {fixedName}
            </p>
          </div>
        )}

        <Field label="What happened" required>
          <Select
            value={kind}
            onChange={(e) => setKind(e.target.value as ExitKind)}
          >
            {EXIT_KINDS.filter(
              (option) =>
                !restrictKinds || NON_HR_EXIT_KINDS.includes(option.value),
            ).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Last working day"
          required
          help={`Their final day on the payroll. Today is ${formatDate(today, timeZone)}.`}
        >
          <Input
            type="date"
            value={lastWorkingDay}
            onChange={(e) => setLastWorkingDay(e.target.value)}
          />
        </Field>

        <Field label="Why" required help="A line is enough.">
          <Textarea
            rows={3}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Resigned to join another company."
          />
        </Field>

        {/* A note that a termination followed a query. Only for a termination, and only for
            somebody who works queries; a query never opens an exit, and this opens nothing in it. */}
        {kind === "TERMINATION" && (
          <LinkedQueryField
            subjectId={employeeId}
            value={queryId}
            onChange={setQueryId}
          />
        )}
      </div>
    </Modal>
  );
}

/**
 * Who has to act next, and how long the checklist is.
 *
 * The first sentence is the exit page's own wording for the same state, so the
 * toast and the page cannot disagree about whose turn it is. With a manager on
 * the record it is theirs, then HR's; with none it goes straight to HR — the
 * API decides which, and `status` is its answer.
 */
function startedDetail(exit: ApiExit): string {
  const first = exit.employee.name.split(" ")[0] ?? exit.employee.name;
  const manager = exit.manager?.name ?? "Their manager";
  const next =
    exit.status === "AWAITING_MANAGER"
      ? `${manager} has to release ${first}, then HR approves.`
      : exit.status !== "IN_PROGRESS"
        ? "HR has to approve it."
        : exit.awaitingRelease
          ? `${manager} has to release ${first} before it can be closed.`
          : "";
  const items = exit.progress.total;
  if (items === 0) return next;
  return `${next} ${items} ${items === 1 ? "item is" : "items are"} on the checklist.`.trim();
}

/**
 * The directory, as a picker.
 *
 * Its own component so that the fetch inside it is *not made* when the caller
 * already knows who is leaving — a hook cannot be called conditionally, but a
 * component can go unmounted. See the note on `StartExitDialog`.
 */
function PersonPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { employees, loading } = useEmployeeDirectory({ pageSize: 200 });

  return (
    <Field label="Who is leaving" required>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">
          {loading ? "Loading people…" : "Choose somebody"}
        </option>
        {employees.map((person) => (
          <option key={person.id} value={person.id}>
            {person.firstName} {person.lastName} · {person.jobTitle}
          </option>
        ))}
      </Select>
    </Field>
  );
}
