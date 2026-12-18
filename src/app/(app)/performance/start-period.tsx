"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import {
  Button,
  Checkbox,
  Field,
  Input,
  Textarea,
  type ButtonSize,
  type ButtonVariant,
} from "@/components/ui";
import { DueTimeField } from "@/components/performance/due-time-field";
import { BigChoice, WizardShell } from "@/components/performance/wizard-shell";
import {
  PRESETS,
  defaultDueDate,
  presetDates,
  presetName,
  type PresetId,
} from "@/lib/performance/period-presets";
import { DEFAULT_DUE_TIME, isDueTime } from "@/lib/performance/due-time";
import { actionMessage } from "@/lib/use-action";
import { useCan } from "@/lib/permissions";
import { groupOf } from "@/lib/performance/period-group";
import { useDepartments } from "@/lib/store/departments";
import { StartGroupChoices, StartLeftOutChoices } from "./start-group";
import { useFeatures } from "@/lib/store/features";
import { useAssistantAvailable } from "@/lib/store/ai";
import { useAppraisals, useCycleMutations } from "@/lib/store/performance";
import {
  COMMENTS_SETTING,
  COMMENT_NEVER_SCORED,
} from "@/lib/performance/answer-comments";
import { useOrgTimezone } from "@/lib/store/session";
import { todayIn } from "@/lib/time";

/**
 * Starting an appraisal period, from wherever somebody had the thought.
 *
 * One wizard, several buttons: the act is one component and the entries are
 * many, so the one somebody finds is always the one that was fixed.
 * `StartPeriodButton` renders nothing when appraisals are off or the reader
 * cannot run one.
 *
 * ## One question to a screen
 *
 * Which period, when it is due, whether it is the whole company, whether to
 * remind people, whether managers may add questions. Everything else has a sensible
 * default and lives in the period's own Settings. Nothing is written until the
 * last answer, and the period is created, not started: the questions are asked
 * of everybody the moment it starts, so starting is its own deliberate step on
 * the period page.
 *
 * ## "Period", not "cycle"
 *
 * `ReviewCycle` is the model's name. An appraisal period is what it is called to
 * a person.
 */

/**
 * The questions a period is made with. One more, "Allow commenting with answers?", is asked only where the
 * server says it has the setting (`asksComments` below), so a server that predates it is asked six.
 */
const BASE_STEPS = 6;

export function StartPeriodDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  /** The new period. The caller decides what to show next. */
  onCreated: (period: {
    id: string;
    name: string;
    /** Where to go next: the questions wizard, or the period itself once its questions are in. */
    next: "questions" | "period";
  }) => void;
}) {
  const periods = useCycleMutations();
  const appraisals = useAppraisals();
  /* The latest earlier period that already has questions, to offer as a start. */
  const earlier =
    appraisals.cycles.find((one) => one.questionCount > 0) ?? null;
  const [source, setSource] = useState<"earlier" | "standard" | "write" | null>(
    null,
  );
  const questionsFrom = source ?? (earlier ? "earlier" : "write");
  const assistant = useAssistantAvailable();
  const departments = useDepartments();
  /* A server that sends the setting on any period has it. One that sends it on none, or a company with no
     period yet, is not asked: a question whose answer a server may drop would look saved and change nothing.
     It is still set on the period once it exists. */
  const asksComments = appraisals.cycles.some(
    (one) => typeof one.allowAnswerComments === "boolean",
  );
  const STEPS = BASE_STEPS + (asksComments ? 1 : 0);
  /* Same rule as the comments setting: a server that sends the group on any period has it. One that sends it
     on none, or a company with no period yet, is not asked here, because a choice a server may drop would look
     saved and change nothing. It can still be set on the draft once the period exists. */
  const asksWho = appraisals.cycles.some((one) => groupOf(one) !== null);

  const timeZone = useOrgTimezone();
  const today = () => todayIn(timeZone);
  const [step, setStep] = useState(0);
  const [year, setYear] = useState(() => Number(todayIn(timeZone).slice(0, 4)));
  const [preset, setPreset] = useState<PresetId | null>(null);
  const [custom, setCustom] = useState(false);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [name, setName] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState(DEFAULT_DUE_TIME);
  const [message, setMessage] = useState("");
  const [wholeCompany, setWholeCompany] = useState(true);
  const [scope, setScope] = useState<string[]>([]);
  /* The rest of who it is for, beside the departments. See `StartGroupChoices`. */
  const [managersOnly, setManagersOnly] = useState(false);
  const [jobRoleIds, setJobRoleIds] = useState<string[]>([]);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  /* The two people a period leaves out of its own appraisal unless told otherwise. A round for the HR team
     needs the HR manager in it, so the choice is here and not only on the draft. */
  const [appraiseOwner, setAppraiseOwner] = useState(false);
  const [appraiseHrManager, setAppraiseHrManager] = useState(false);
  /* Whether "only some people" has anything chosen. After the state it reads. */
  const narrows =
    scope.length > 0 ||
    (asksWho && (managersOnly || jobRoleIds.length > 0 || teamIds.length > 0));
  const [remind, setRemind] = useState(false);
  const [managersAdd, setManagersAdd] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = (id: PresetId, forYear: number) => {
    const dates = presetDates(id, forYear);
    setPreset(id);
    setYear(forYear);
    setPeriodStart(dates.start);
    setPeriodEnd(dates.end);
    setName(presetName(id, forYear));
    setDueDate(defaultDueDate(dates.end, today()));
  };

  const datesOk =
    periodStart !== "" && periodEnd !== "" && periodStart <= periodEnd;
  const canNext =
    step === 0
      ? datesOk && name.trim().length >= 3
      : step === 2
        ? wholeCompany || narrows
        : true;

  /* Why Continue is off, in words. It is off until the page has what it needs,
     and a disabled button is skipped by Tab and says nothing itself. */
  const whyNot =
    step === 0
      ? periodStart !== "" && periodEnd !== "" && periodStart > periodEnd
        ? "The end date has to be on or after the start date."
        : !datesOk
          ? "Choose a quarter, or set both dates, to continue."
          : name.trim().length < 3
            ? "Give the period a name of at least 3 characters to continue."
            : null
      : step === 2 && !wholeCompany && !narrows
        ? asksWho
          ? "Choose who it is for, or switch to the whole company."
          : "Choose at least one department, or switch to the whole company."
        : null;

  const create = async () => {
    setSaving(true);
    setError(null);
    try {
      const created = await periods.createCycle(
        name.trim(),
        dueDate || undefined,
        {
          periodStart,
          periodEnd,
          /* Left at the end of the day, the server uses its own default and nothing is sent. */
          ...(dueDate && isDueTime(dueTime) && dueTime !== DEFAULT_DUE_TIME
            ? { dueTime }
            : {}),
          ...(!wholeCompany && scope.length > 0
            ? { departmentIds: scope }
            : {}),
          ...(!wholeCompany && asksWho && managersOnly
            ? { appraiseManagersOnly: true }
            : {}),
          ...(!wholeCompany && asksWho && jobRoleIds.length > 0
            ? { jobRoleIds }
            : {}),
          ...(!wholeCompany && appraiseOwner ? { appraiseOwner: true } : {}),
          ...(!wholeCompany && appraiseHrManager
            ? { appraiseHrManager: true }
            : {}),
          ...(!wholeCompany && asksWho && teamIds.length > 0
            ? { teamIds }
            : {}),
          ...(remind ? { remindDaysBefore: 3 } : {}),
          ...(managersAdd ? { managersCanAddQuestions: true } : {}),
          ...(asksComments && commenting ? { allowAnswerComments: true } : {}),
          ...(message.trim() ? { instructions: message.trim() } : {}),
        },
      );
      /* Questions chosen in the wizard go in now, so the person is not left to
         find the next step. A failure here does not undo the period: it opens on
         its questions, where they can be added by hand. */
      let next: "questions" | "period" = "questions";
      try {
        if (questionsFrom === "earlier" && earlier) {
          await periods.copyQuestions(created.id, earlier.id);
          next = "period";
        } else if (questionsFrom === "standard") {
          await periods.addStandardQuestions(created.id);
          next = "period";
        }
      } catch {
        next = "period";
      }
      onCreated({ id: created.id, name: created.name, next });
    } catch (caught) {
      setError(actionMessage(caught, "the period"));
    } finally {
      setSaving(false);
    }
  };

  const next = () => (step === STEPS - 1 ? void create() : setStep(step + 1));
  const answer = (set: () => void) => {
    set();
    setStep((current) => current + 1);
  };

  const titles = [
    "Which period is this for?",
    "When should reviews be in by?",
    "Is this for the whole company?",
    "Remind people who haven't finished?",
    "Can managers add their own questions?",
    ...(asksComments ? [`${COMMENTS_SETTING}?`] : []),
    "What should people be asked?",
  ];
  const questionsStep = STEPS - 1;

  return (
    <WizardShell
      open={open}
      onClose={onClose}
      step={step}
      total={STEPS}
      title={titles[step] ?? ""}
      onBack={() => setStep(step - 1)}
      onNext={next}
      canNext={canNext}
      whyNot={whyNot}
      busy={saving}
      error={error}
      nextLabel={step === STEPS - 1 ? "Create period" : "Continue"}
      hideNext={step === 3 || (step === 2 && wholeCompany) || false}
    >
      {step === 0 && (
        <>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous year"
              onClick={() =>
                preset ? pick(preset, year - 1) : setYear(year - 1)
              }
              className="inline-flex size-9 items-center justify-center rounded-md text-muted hover:text-ink"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </button>
            <span className="min-w-12 text-center text-body-md font-medium text-ink">
              {year}
            </span>
            <button
              type="button"
              aria-label="Next year"
              onClick={() =>
                preset ? pick(preset, year + 1) : setYear(year + 1)
              }
              className="inline-flex size-9 items-center justify-center rounded-md text-muted hover:text-ink"
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((one) => (
              <button
                key={one.id}
                type="button"
                aria-pressed={!custom && preset === one.id}
                onClick={() => {
                  setCustom(false);
                  pick(one.id, year);
                }}
                className={
                  "rounded-full border px-4 py-2 text-body-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 " +
                  (!custom && preset === one.id
                    ? "border-accent bg-accent-soft text-accent-text"
                    : "border-line bg-surface text-ink hover:border-accent")
                }
              >
                {one.label}
              </button>
            ))}
          </div>
          <Checkbox
            label="Use custom dates"
            checked={custom}
            onChange={(event) => setCustom(event.target.checked)}
          />
          {custom && (
            <div
              role="group"
              aria-label="Period dates"
              className="flex items-center gap-2"
            >
              <Input
                type="date"
                aria-label="From"
                value={periodStart}
                onChange={(event) => setPeriodStart(event.target.value)}
              />
              <span aria-hidden="true" className="text-muted">
                –
              </span>
              <Input
                type="date"
                aria-label="To"
                value={periodEnd}
                onChange={(event) => {
                  setPeriodEnd(event.target.value);
                  if (periodStart && !dueDate) {
                    setDueDate(defaultDueDate(event.target.value, today()));
                  }
                }}
              />
            </div>
          )}
          <Field label="Name">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Q4 2026 appraisal"
            />
          </Field>
          {assistant.available && (
            <Link
              href="/performance/periods/new"
              className="inline-flex items-center gap-1 self-start text-body-sm text-accent-text hover:underline"
            >
              <Sparkles aria-hidden="true" className="size-3.5" />
              Draft it from a description
            </Link>
          )}
        </>
      )}

      {step === 1 && (
        <>
          <Field label="Due date">
            <Input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </Field>
          <DueTimeField
            value={dueTime}
            onChange={setDueTime}
            disabled={!dueDate}
          />
          <Field label="Message to staff (optional)">
            <Textarea
              rows={3}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Shown above the first question"
            />
          </Field>
        </>
      )}

      {step === 2 && (
        <>
          <div className="flex gap-3">
            <BigChoice
              selected={wholeCompany}
              onClick={() => {
                setWholeCompany(true);
                setScope([]);
                setManagersOnly(false);
                setJobRoleIds([]);
                setTeamIds([]);
                setAppraiseOwner(false);
                setAppraiseHrManager(false);
                setStep(3);
              }}
            >
              Yes
            </BigChoice>
            <BigChoice
              selected={!wholeCompany}
              onClick={() => setWholeCompany(false)}
            >
              {asksWho ? "No, only some people" : "No, some departments"}
            </BigChoice>
          </div>
          {!wholeCompany && asksWho && (
            <p className="text-body-sm font-medium text-ink">Departments</p>
          )}
          {!wholeCompany && (
            <div className="flex flex-col gap-2">
              {departments.flat.map((department) => (
                <Checkbox
                  key={department.id}
                  label={department.name}
                  checked={scope.includes(department.id)}
                  onChange={(event) =>
                    setScope(
                      event.target.checked
                        ? [...scope, department.id]
                        : scope.filter((id) => id !== department.id),
                    )
                  }
                />
              ))}
            </div>
          )}
          {!wholeCompany && asksWho && (
            <StartGroupChoices
              managersOnly={managersOnly}
              jobRoleIds={jobRoleIds}
              teamIds={teamIds}
              onManagersOnly={setManagersOnly}
              onJobRoles={setJobRoleIds}
              onTeams={setTeamIds}
            />
          )}
          {!wholeCompany && (
            <StartLeftOutChoices
              appraiseOwner={appraiseOwner}
              appraiseHrManager={appraiseHrManager}
              onOwner={setAppraiseOwner}
              onHrManager={setAppraiseHrManager}
            />
          )}
        </>
      )}

      {step === 3 && (
        <div className="flex gap-3">
          <BigChoice
            selected={remind}
            onClick={() => answer(() => setRemind(true))}
          >
            Yes
          </BigChoice>
          <BigChoice
            selected={!remind}
            onClick={() => answer(() => setRemind(false))}
          >
            No
          </BigChoice>
        </div>
      )}

      {step === 4 && (
        <div className="flex gap-3">
          <BigChoice
            selected={managersAdd}
            onClick={() => setManagersAdd(true)}
          >
            Yes
          </BigChoice>
          <BigChoice
            selected={!managersAdd}
            onClick={() => setManagersAdd(false)}
          >
            No
          </BigChoice>
        </div>
      )}

      {asksComments && step === 5 && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <BigChoice
              selected={commenting}
              onClick={() => setCommenting(true)}
            >
              Yes
            </BigChoice>
            <BigChoice
              selected={!commenting}
              onClick={() => setCommenting(false)}
            >
              No
            </BigChoice>
          </div>
          <p className="text-center text-body-sm text-muted">
            {COMMENT_NEVER_SCORED}
          </p>
        </div>
      )}

      {step === questionsStep && (
        <div className="flex flex-col gap-3">
          {earlier && (
            <BigChoice
              selected={questionsFrom === "earlier"}
              onClick={() => setSource("earlier")}
            >
              Use the questions from {earlier.name}
            </BigChoice>
          )}
          <BigChoice
            selected={questionsFrom === "standard"}
            onClick={() => setSource("standard")}
          >
            Use our standard questions
          </BigChoice>
          <BigChoice
            selected={questionsFrom === "write"}
            onClick={() => setSource("write")}
          >
            Write our own questions
          </BigChoice>
          {questionsFrom === "write" && (
            <p className="text-center text-body-sm text-muted">
              You write them from the period&apos;s page, once it is created.
            </p>
          )}
        </div>
      )}
    </WizardShell>
  );
}

/**
 * What the two settings add up to, in the words the checkboxes use.
 *
 * Read by the surfaces that show who is appraised, so the summary and the
 * controls under it cannot come to describe different states.
 */
export function appraiserSummary(
  owner: boolean,
  hr: boolean,
): string | undefined {
  if (owner && hr) return "Both";
  if (owner) return "Owner only";
  if (hr) return "HR manager only";
  return undefined;
}

/**
 * The button, wherever it is wanted.
 *
 * `variant` defaults to secondary on purpose: on a person's record or the
 * dashboard it is one of several things somebody might do. After the period is
 * made, a success moment offers to open it or to close.
 */
export function StartPeriodButton({
  variant = "secondary",
  size = "sm",
  block = false,
  label = "New appraisal period",
  withIcon = false,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  label?: string;
  withIcon?: boolean;
}) {
  const features = useFeatures();
  const canManage = useCan("MANAGE_SETTINGS");
  const router = useRouter();

  const [open, setOpen] = useState(false);

  /* Absent, not disabled. A company that has not turned appraisals on has no
     business being shown the door to them, and somebody who cannot run one
     would only find out by clicking. */
  if (features.loading || !features.appraisals || !canManage) return null;

  return (
    <>
      <Button
        variant={variant}
        size={size}
        block={block}
        onClick={() => setOpen(true)}
      >
        {withIcon && <CalendarRange aria-hidden="true" className="size-3.5" />}
        {label}
      </Button>

      {open && (
        <StartPeriodDialog
          open
          onClose={() => setOpen(false)}
          onCreated={(period) => {
            setOpen(false);
            /* The wizard goes on: to the questions when they still need
               writing, to the period once they are in. */
            router.push(
              period.next === "questions"
                ? `/performance/periods/${period.id}/questions`
                : `/performance/periods/${period.id}`,
            );
          }}
        />
      )}
    </>
  );
}
