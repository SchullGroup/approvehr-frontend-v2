"use client";

import { useState } from "react";
import { UserRoundPlus } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  Field,
  LoadState,
  Modal,
  Textarea,
  useToast,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import { onboardingApi, type ApiOnboardingTask } from "@/lib/api/onboarding";
import { useCan } from "@/lib/permissions";
import { useFetched } from "@/lib/use-fetched";
import { useHeld } from "@/lib/use-held";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDate } from "@/lib/time";
import { StarterList, type Starter, type StarterStep } from "./starters";

/* Module-level, so `useFetched` sees the same loader on every render. */
const loadOpen = (signal: AbortSignal) =>
  onboardingApi.list({ state: "open", pageSize: 100 }, signal);

const said = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

/**
 * Onboarding from the server's own checklists (U16, HR-2, HR-19).
 *
 * The page listed people whose status was Onboarding, and the add form saves
 * people as Active, so new starters never appeared, Home counted five where the
 * page showed two, and the ticks lived in one browser. The server opens a
 * checklist for every new starter whatever their status, so this lists the
 * open ones (`GET /onboarding?state=open`), ticks through the API, and closes
 * a checklist through the API, which says in its own words what is in the way.
 */
export function ServerOnboarding() {
  const { isConnected } = useSession();
  const canEdit = useCan("EDIT_RECORDS");
  const timeZone = useOrgTimezone();
  const toast = useToast();
  const read = useFetched("onboarding-open", isConnected, loadOpen);
  /* Kept while it is read again, so a tick does not close the panel it was made in. */
  const listed = useHeld(read.data, read.data !== null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ id: string; text: string } | null>(
    null,
  );
  const sending = useOpened<{ starter: Starter; step: StarterStep }>();

  const starters: Starter[] = (listed?.data ?? []).map((row) => ({
    id: row.id,
    employeeId: row.employee.id,
    name: row.employee.name,
    role: [row.employee.jobTitle, row.employee.departmentName]
      .filter(Boolean)
      .join(" · "),
    started: formatDate(row.employee.startDate.slice(0, 10), timeZone),
    steps: [...row.tasks]
      .sort((a, b) => a.order - b.order)
      .map((task) => ({
        id: task.id,
        label: task.label,
        done: task.completed,
        fromRecord: task.derived,
        ...noteFor(task),
        canSendBack:
          task.derivedFrom === "PROFILE_COMPLETE" && !task.sentBackAt,
      })),
  }));

  async function toggle(starter: Starter, step: StarterStep, done: boolean) {
    setBusyStep(step.id);
    setRefusal(null);
    try {
      await onboardingApi.updateTask(step.id, { completed: done });
      read.reload();
    } catch (caught) {
      setRefusal({ id: starter.id, text: said(caught) });
    } finally {
      setBusyStep(null);
    }
  }

  async function finish(starter: Starter) {
    setFinishing(starter.id);
    setRefusal(null);
    try {
      await onboardingApi.complete(starter.id);
      toast.push({
        title: `${starter.name} has finished onboarding`,
        tone: "success",
      });
      read.reload();
    } catch (caught) {
      setRefusal({ id: starter.id, text: said(caught) });
    } finally {
      setFinishing(null);
    }
  }

  return (
    <>
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the onboarding checklists"
        onRetry={read.reload}
        skeleton="table"
        hasData={starters.length > 0}
      >
        {starters.length === 0 ? (
          <EmptyState
            icon={<UserRoundPlus aria-hidden="true" />}
            title="Nobody is onboarding right now"
            action={
              <ButtonLink href="/people/new" variant="outline" size="sm">
                Add an employee
              </ButtonLink>
            }
          />
        ) : (
          <StarterList
            starters={starters}
            canEdit={canEdit}
            busyStep={busyStep}
            finishing={finishing}
            refusal={refusal}
            onToggle={(starter, step, done) => void toggle(starter, step, done)}
            onFinish={(starter) => void finish(starter)}
            onSendBack={(starter, step) => sending.show({ starter, step })}
          />
        )}
      </LoadState>
      {sending.about && (
        <SendBack
          key={sending.key}
          open={sending.open}
          name={sending.about.starter.name}
          taskId={sending.about.step.id}
          onClose={sending.close}
          onSent={() => {
            sending.close();
            read.reload();
          }}
        />
      )}
    </>
  );
}

/** What a line says under its name: only what somebody would act on. */
function noteFor(task: ApiOnboardingTask): { note?: string } {
  if (task.sentBackAt) {
    const said = task.sentBackNote?.trim();
    return { note: said ? `Sent back: ${said}` : "Sent back to them" };
  }
  if (task.completed) return {};
  const left = task.missing ?? [];
  if (left.length > 0)
    return { note: `Still to add: ${left.map((one) => one.label).join(", ")}` };
  return task.derived
    ? { note: "Ticks itself when it is on their record" }
    : {};
}

/** HR's note to the new starter about their profile. Their own words, and optional. */
function SendBack({
  open,
  name,
  taskId,
  onClose,
  onSent,
}: {
  open: boolean;
  name: string;
  taskId: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const first = name.split(" ")[0] ?? name;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function send() {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      await onboardingApi.sendBack(taskId, note.trim());
      onSent();
    } catch (caught) {
      setRefused(said(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={`Send ${first}'s profile back?`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void send()}>
            Send back
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Field label="What should they change?" optional>
          <Textarea
            rows={3}
            maxLength={1000}
            value={note}
            autoFocus
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {refused && (
          <p role="alert" className="mt-4 text-body-sm font-medium text-ink">
            {refused}
          </p>
        )}
      </form>
    </Modal>
  );
}
