"use client";

import { useState } from "react";
import {
  Button,
  Field,
  Input,
  LedgerSection,
  Select,
  Skeleton,
  Switch,
  TextLink,
  useToast,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LoadFailure } from "@/components/portal/load-failure";
import { ApiError } from "@/lib/api/client";
import { whyNotSent } from "@/lib/hiring/comms/why-not-sent";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import {
  UNITS,
  draftOf,
  durationWords,
  fieldOfPath,
  hoursWords,
  sameDraft,
  settingsFromDraft,
  type BeforeDraft,
  type ReminderSettingsView,
  type SettingsDraft,
  type SettingsField,
  type Unit,
} from "@/lib/hiring/interviews/reminders";
import { useLoaded } from "@/lib/use-loaded";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { HiringSettingsShell, SaveBar } from "../settings-shell";

/**
 * When people are reminded about an interview, and when a scorecard is chased.
 *
 * ## These are defaults, and they only ever follow an invitation that was sent
 *
 * Nothing on this page sends anything. An interview booked without an invitation has no
 * reminders, whatever is set here, and the page says so once.
 *
 * ## What a change here reaches
 *
 * What is chosen here decides what is planned **when an invitation is sent**. Reminders
 * already planned keep the times they were planned with; one switched off here is not
 * sent when its time comes.
 *
 * ## Saved on purpose, checked against the server's own limits
 *
 * What is typed is checked against the limits the server gave and put under its box
 * before anything is sent, and a refusal from the server lands under the same box with
 * what was typed kept.
 */

type Slot = {
  key: "candidateEarly" | "candidateLate" | "panelistEarly" | "panelistLate";
  field: SettingsField;
  label: string;
  range: "earlyMinutes" | "lateMinutes";
};

const SECTIONS: { title: string; slots: Slot[] }[] = [
  {
    title: "Reminders to the candidate",
    slots: [
      {
        key: "candidateEarly",
        field: "candidate.early",
        label: "Earlier reminder",
        range: "earlyMinutes",
      },
      {
        key: "candidateLate",
        field: "candidate.late",
        label: "Later reminder",
        range: "lateMinutes",
      },
    ],
  },
  {
    title: "Reminders to the panel",
    slots: [
      {
        key: "panelistEarly",
        field: "panelist.early",
        label: "Earlier reminder",
        range: "earlyMinutes",
      },
      {
        key: "panelistLate",
        field: "panelist.late",
        label: "Later reminder",
        range: "lateMinutes",
      },
    ],
  },
];

/** One reminder: on or off, and how long before while it is on. */
function Before({
  slot,
  box,
  view,
  error,
  disabled,
  onChange,
}: {
  slot: Slot;
  box: BeforeDraft;
  view: ReminderSettingsView;
  error: string | undefined;
  disabled: boolean;
  onChange: (next: BeforeDraft) => void;
}) {
  const range = view.bounds[slot.range];
  return (
    <div className="flex flex-col gap-3">
      <Switch
        label={slot.label}
        checked={box.enabled}
        disabled={disabled}
        onChange={(event) =>
          onChange({ ...box, enabled: event.currentTarget.checked })
        }
      />
      {/* A time that is refused is shown even for one that is off: it is saved either
          way, and a reason with no box to fix would be a dead end. */}
      {(box.enabled || error) && (
        <Field label="How long before" hideLabel {...(error ? { error } : {})}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-20">
              <Input
                inputMode="decimal"
                value={box.amount}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...box, amount: event.currentTarget.value })
                }
              />
            </div>
            <Field label="Unit" hideLabel className="w-32">
              <Select
                value={box.unit}
                disabled={disabled}
                onChange={(event) =>
                  onChange({ ...box, unit: event.currentTarget.value as Unit })
                }
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </Select>
            </Field>
            <span className="flex items-center gap-1.5 text-body-sm text-body">
              before
              <InfoTooltip
                id={`${slot.key}-range`}
                label="How early it can go"
                text={`From ${durationWords(range.min)} to ${durationWords(range.max)} before the interview.`}
              />
            </span>
          </div>
        </Field>
      )}
    </div>
  );
}

/** One reminder about a scorecard: so many hours after the interview ends. */
function After({
  id,
  label,
  value,
  limit,
  error,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  limit: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} hideLabel {...(error ? { error } : {})}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-20">
          <Input
            inputMode="numeric"
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
        </div>
        <span className="flex items-center gap-1.5 text-body-sm text-body">
          hours after the interview ends
          <InfoTooltip id={id} label="How late it can go" text={limit} />
        </span>
      </div>
    </Field>
  );
}

export function InterviewRemindersScreen() {
  const gateway = useInterviewsGateway();
  const toast = useToast();
  const loaded = useLoaded(
    `reminder-settings-page:${gateway.mode}`,
    true,
    (signal) => gateway.reminderSettings(signal),
  );
  const [edited, setEdited] = useState<SettingsDraft | null>(null);
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<{
    fields: Partial<Record<SettingsField, string>>;
    general: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const view = loaded.data;
  const saved = view ? draftOf(view.values) : null;
  const draft = edited ?? saved;
  const dirty = draft !== null && saved !== null && !sameDraft(draft, saved);
  const checked = view && draft ? settingsFromDraft(draft, view.bounds) : null;
  const problemOf = (field: SettingsField): string | undefined =>
    refused?.fields[field] ??
    (tried
      ? checked?.problems.find((p) => p.field === field)?.message
      : undefined);
  const standard = view ? draftOf(view.defaults) : null;
  const isStandard =
    draft !== null && standard !== null && sameDraft(draft, standard);

  async function save() {
    if (!view || !draft || !checked) return;
    setTried(true);
    setRefused(null);
    if (!checked.values) return;
    setBusy(true);
    try {
      await gateway.saveReminderSettings(checked.values);
      setEdited(null);
      setTried(false);
      loaded.reload();
      toast.push({ title: "Interview reminders saved", tone: "success" });
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors.length > 0) {
        const fields: Partial<Record<SettingsField, string>> = {};
        let general: string | null = null;
        for (const detail of error.fieldErrors) {
          const field = fieldOfPath(detail.field);
          if (field) fields[field] = fields[field] ?? detail.message;
          else general = general ?? detail.message;
        }
        setRefused({ fields, general });
      } else {
        setRefused({
          fields: {},
          general:
            error instanceof ApiError
              ? error.message
              : "Something went wrong. Try again.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  useUnsavedGuard(dirty);

  const update = (next: SettingsDraft) => {
    setEdited(next);
    setRefused(null);
  };

  const mail = view
    ? whyNotSent({ blockedBy: view.willSend === false ? view.blockedBy : [] })
    : null;

  /* Said only when there is something to say, and never beside the line above it that
     already says nothing can go. */
  const usage =
    view?.usage &&
    !mail &&
    (view.usage.sentLast24Hours > 0 || view.usage.waiting > 0)
      ? view.usage
      : null;

  return (
    <HiringSettingsShell title="Interview reminders">
      {loaded.loading ? (
        <>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only-focusable">Loading the reminders</span>
        </>
      ) : loaded.error ? (
        <LoadFailure
          subject="interview reminders"
          error={loaded.error}
          onRetry={loaded.reload}
          missingMeans="module"
        />
      ) : !view || !draft ? (
        <p className="text-body-sm text-body">
          This server does not keep reminder settings yet, so there is nothing
          to change here.
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2 text-body-sm text-body">
            <p>
              An interview booked without an invitation has no reminders.
              Reminders already planned keep their times. One you switch off is
              not sent when its time comes.
            </p>
            {mail && (
              <p>
                For now no reminder is sent. {mail.text}{" "}
                {mail.fix && (
                  <>
                    <TextLink href={mail.fix.href}>{mail.fix.label}</TextLink>
                    .{" "}
                  </>
                )}
                Each one is recorded as skipped, with the reason.
              </p>
            )}
            {DEMO_ENABLED && gateway.mode === "demo" && (
              <p>
                This is a practice workspace: nothing is sent, and these choices
                stay in this browser.
              </p>
            )}
          </div>

          {SECTIONS.map((section) => (
            <LedgerSection key={section.title} title={section.title}>
              <div className="flex flex-col gap-6">
                {section.slots.map((slot) => (
                  <Before
                    key={slot.key}
                    slot={slot}
                    box={draft[slot.key]}
                    view={view}
                    error={problemOf(slot.field)}
                    disabled={busy}
                    onChange={(next) => update({ ...draft, [slot.key]: next })}
                  />
                ))}
              </div>
            </LedgerSection>
          ))}

          <LedgerSection title="Missing scorecards">
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-3">
                <Switch
                  label="Remind a panelist whose scorecard is not in"
                  checked={draft.nudge.enabled}
                  disabled={busy}
                  onChange={(event) =>
                    update({
                      ...draft,
                      nudge: {
                        ...draft.nudge,
                        enabled: event.currentTarget.checked,
                      },
                    })
                  }
                />
                {(draft.nudge.enabled || problemOf("nudge.first")) && (
                  <After
                    id="nudge-first-range"
                    label="First reminder, hours after the interview ends"
                    value={draft.nudge.first}
                    limit={`From ${hoursWords(view.bounds.nudgeFirstHours.min)} to ${hoursWords(view.bounds.nudgeFirstHours.max)}.`}
                    error={problemOf("nudge.first")}
                    disabled={busy}
                    onChange={(first) =>
                      update({ ...draft, nudge: { ...draft.nudge, first } })
                    }
                  />
                )}
              </div>
              {(draft.nudge.enabled || problemOf("nudge.second")) && (
                <div className="flex flex-col gap-3">
                  <Switch
                    label="Remind them once more"
                    checked={draft.nudge.secondOn}
                    disabled={busy}
                    onChange={(event) =>
                      update({
                        ...draft,
                        nudge: {
                          ...draft.nudge,
                          secondOn: event.currentTarget.checked,
                        },
                      })
                    }
                  />
                  {draft.nudge.secondOn && (
                    <After
                      id="nudge-second-range"
                      label="Second reminder, hours after the interview ends"
                      value={draft.nudge.second}
                      limit={`After the first, and at most ${hoursWords(view.bounds.nudgeSecondHours.max)}.`}
                      error={problemOf("nudge.second")}
                      disabled={busy}
                      onChange={(second) =>
                        update({ ...draft, nudge: { ...draft.nudge, second } })
                      }
                    />
                  )}
                </div>
              )}
            </div>
          </LedgerSection>

          {(usage || (!isStandard && standard)) && (
            <div className="flex flex-col items-start gap-3 border-t border-line pt-4 text-body-sm text-muted">
              {!isStandard && standard && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    update(standard);
                    setTried(false);
                  }}
                >
                  Use the standard times
                </Button>
              )}
              {usage && (
                <p>
                  {usage.sentLast24Hours.toLocaleString("en-NG")} of the{" "}
                  {usage.dailyLimit.toLocaleString("en-NG")} hiring emails your
                  company may send in a day have gone in the last 24 hours.
                  {usage.waiting > 0 &&
                    ` ${usage.waiting.toLocaleString("en-NG")} waiting to go${usage.remindersPlanned > 0 ? `, ${usage.remindersPlanned.toLocaleString("en-NG")} of them reminders planned for later` : ""}.`}
                  {usage.dueNow > 0 &&
                    ` ${usage.dueNow.toLocaleString("en-NG")} ${usage.dueNow === 1 ? "is" : "are"} due now and held back, by the daily limit or because mail is down.`}
                </p>
              )}
            </div>
          )}

          <SaveBar
            dirty={dirty}
            saving={busy}
            refused={refused?.general ?? null}
            onSave={() => void save()}
            onDiscard={() => {
              setEdited(null);
              setTried(false);
              setRefused(null);
            }}
          />
        </>
      )}
    </HiringSettingsShell>
  );
}
