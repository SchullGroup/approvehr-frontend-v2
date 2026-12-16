"use client";

import { sourceNote } from "@/lib/demo";
import { useState } from "react";
import Link from "next/link";
import { Check, Plus, UserRoundPlus } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Avatar,
  Badge,
  type BadgeTone,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  ProgressMeter,
  Stat,
  StatGrid,
  TextLink,
  useToast,
  LoadState,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useSession } from "@/lib/store/session";
import { ServerOnboarding } from "./server-onboarding";
import { ApiError } from "@/lib/api/client";
import { useCan } from "@/lib/permissions";
import {
  useEmployeeDirectory,
  useEmployeeMutations,
} from "@/lib/store/employees-api";
import {
  ONBOARDING_STEPS,
  useOnboardingChecklist,
  type ResolvedStep,
} from "@/lib/store/onboarding";
import { shortDate } from "@/lib/today";
import {
  fullName,
  payrollFieldsForDisplay,
  payrollGapsFor,
  type Employee,
} from "@/lib/types";

const OWNER: Record<string, { label: string; tone: BadgeTone }> = {
  employee: { label: "Employee", tone: "info" },
  hr: { label: "HR", tone: "accent" },
  manager: { label: "Manager", tone: "warning" },
  it: { label: "IT", tone: "neutral" },
};

/**
 * New starters.
 *
 * ## Who counts as onboarding
 *
 * Whoever the record says: `status = ONBOARDING`. That is a server-side filter
 * when connected — `GET /employees?status=ONBOARDING` — and the same filter over
 * the local directory offline, so the screen does not care which it got. It is
 * also why somebody disappears from here the moment their status moves to
 * Active: this is a list of people mid-arrival, not a list of recent hires.
 *
 * ## The checklist is half live and half local, and it says which
 *
 * Steps that the employment record can answer — bank account, pension PIN, TIN —
 * are read off the record and cannot be ticked by hand. The rest are somebody
 * doing something off-screen, and there is no onboarding endpoint yet, so those
 * ticks live in this browser. See `lib/store/onboarding.ts`.
 *
 * The API has no onboarding module — `approvehr-api/src/modules/` has one for
 * offboarding and none for arriving — so a checklist stored server-side is not
 * available to invent here. What *is* real in both modes is the record itself,
 * which is why the one action on this screen writes to it.
 *
 * ## Finishing is a button, not a sentence telling you where to go
 *
 * Onboarding ends when somebody's status moves to Active, and that used to be
 * described in the empty state and left for the reader to go and do on the
 * record page. It is one field on a record this screen is already holding, so
 * it is done here. It writes through `useEmployeeMutations`, which means the API
 * when connected and localStorage when not — the same path the record page uses,
 * never a second one.
 */
export function OnboardingScreen() {
  const { isConnected } = useSession();
  if (!isConnected) return <LocalOnboardingScreen />;
  /* Connected, the server's open checklists decide who is here (U16): a new
     starter saved as Active still has one, and Home counts the same list. */
  return (
    <>
      <PageHeader
        title="Onboarding"
        action={
          <ButtonLink href="/people/new" variant="accent" size="sm">
            <Plus aria-hidden="true" className="size-4" />
            Add an employee
          </ButtonLink>
        }
      />
      <PageBody className="flex flex-col gap-6">
        <ServerOnboarding />
      </PageBody>
    </>
  );
}

/** Demo mode: who the local records say is Onboarding, ticks in this browser. */
function LocalOnboardingScreen() {
  const { employees, loading, connected, error, reload } = useEmployeeDirectory(
    {
      status: "ONBOARDING",
      pageSize: 100,
    },
  );
  const checklist = useOnboardingChecklist();
  const mutations = useEmployeeMutations();
  const canEdit = useCan("EDIT_RECORDS");
  const toast = useToast();
  /** The id being moved, so only that card's button spins. */
  const [finishing, setFinishing] = useState<string | null>(null);

  const finish = async (employee: Employee) => {
    const name = fullName(employee);
    setFinishing(employee.id);
    try {
      await mutations.update(employee.id, { status: "active" });
      /* Connected this refetches the filtered list, so they drop off it. In
         demo mode the local store is the subscription behind `employees` and
         has already re-rendered. */
      reload();
      toast.push({
        title: `${name} is now active`,
        tone: "success",
        detail: payrollGapsFor(payrollFieldsForDisplay(employee)).some(
          (g) => g.blocking,
        )
          ? "Their record is still missing what payroll needs, so the next run will leave them out."
          : "They are off this list and in the next payroll run.",
      });
    } catch (err) {
      toast.push({
        title: `${name} was not moved`,
        tone: "danger",
        detail:
          err instanceof ApiError
            ? err.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setFinishing(null);
    }
  };

  const stepCount = employees.length * ONBOARDING_STEPS.length;
  const stepsDone = employees.reduce(
    (sum, e) => sum + checklist.stepsFor(e).filter((s) => s.done).length,
    0,
  );
  /* A starter with no bank account is the one that actually costs money —
     they miss the run and get paid late. A missing pension PIN or TIN is
     worth completing too, but neither holds back a payslip — see
     `payrollGapsFor` — so neither belongs in this count. */
  const blocked = employees.filter((e) =>
    payrollGapsFor(payrollFieldsForDisplay(e)).some((g) => g.blocking),
  );

  return (
    <>
      <PageHeader
        title="Onboarding"
        action={
          <ButtonLink href="/people/new" variant="accent" size="sm">
            <Plus aria-hidden="true" className="size-4" />
            Add an employee
          </ButtonLink>
        }
      />

      <PageBody className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2">
          {sourceNote(connected) && (
            <Badge tone="warning" size="sm" dot>
              {sourceNote(connected)}
            </Badge>
          )}
          {!connected && (
            <Badge
              tone="neutral"
              size="sm"
              className="max-w-full whitespace-normal"
            >
              Ticks you make here are saved in this browser
            </Badge>
          )}
        </div>

        {/* The one loading and failure rule, over the counts and the cards
            together. "In onboarding 0" and "Nobody is onboarding right now"
            were printed while the directory was still being read and after it
            could not be, which tells somebody with new starters that they have
            none. */}
        <LoadState
          loading={loading}
          error={error}
          subject="the onboarding checklists"
          onRetry={reload}
          skeleton="page"
          hasData={employees.length > 0}
        >
          {employees.length > 0 && (
            <StatGrid columns={3}>
              <Stat label="In onboarding" value={String(employees.length)} />
              <Stat
                label="Steps complete"
                value={stepCount === 0 ? "—" : `${stepsDone} of ${stepCount}`}
                {...(stepCount === 0
                  ? {}
                  : {
                      hint: `${Math.round((stepsDone / stepCount) * 100)}% done`,
                    })}
              />
              {/* Clickable, like the identical stat on the directory.
                -------------------------------------------------------
                `Stat` has no `href`, so the directory wraps it in a `Link` and
                this screen did not — leaving the population most likely to be
                blocked, new starters, with a count and no way through. Wrapped
                only when there is something to open: a link to an empty list is
                worse than none. */}
              {blocked.length > 0 ? (
                <Link
                  href="/people/incomplete"
                  /* `min-w-0` because this link is the GRID ITEM and `Stat` inside it is
                   not. A `1fr` track floors at the widest item's min-content, and a
                   grid track is shared — so this one wrapper without the class made
                   all four stat cards 489px wide inside a 335px row and gave the
                   whole page a sideways scroll at 375px. The three bare `Stat`s
                   beside it already carried it; only the clickable one did not. */
                  className="block h-full min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                >
                  <Stat
                    label="Cannot be paid yet"
                    value={String(blocked.length)}
                    hint="missing a bank account. Open the list"
                    className="h-full transition-colors hover:border-accent-line"
                    trend={{
                      direction: "down" as const,
                      label: "Will miss this month's pay",
                    }}
                  />
                </Link>
              ) : (
                <Stat
                  label="Cannot be paid yet"
                  value={String(blocked.length)}
                  hint="missing a bank account"
                />
              )}
            </StatGrid>
          )}

          {employees.length === 0 ? (
            <Card>
              <EmptyState
                icon={<UserRoundPlus aria-hidden="true" />}
                title="Nobody is onboarding right now"
                action={
                  <ButtonLink href="/people/new" variant="accent" size="sm">
                    Add an employee
                  </ButtonLink>
                }
              />
            </Card>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {employees.map((employee) => (
                <StarterCard
                  key={employee.id}
                  employee={employee}
                  steps={checklist.stepsFor(employee)}
                  onToggle={(stepId) => checklist.toggle(employee.id, stepId)}
                  canFinish={canEdit}
                  finishing={finishing === employee.id}
                  onFinish={() => void finish(employee)}
                />
              ))}
            </div>
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

function StarterCard({
  employee,
  steps,
  onToggle,
  canFinish,
  finishing,
  onFinish,
}: {
  employee: Employee;
  steps: ResolvedStep[];
  onToggle: (stepId: string) => void;
  /** `EDIT_RECORDS`. Without it there is no finish button, rather than a dead one. */
  canFinish: boolean;
  finishing: boolean;
  onFinish: () => void;
}) {
  const name = fullName(employee);
  const gaps = payrollGapsFor(payrollFieldsForDisplay(employee));
  const blocking = gaps.filter((g) => g.blocking);
  const complete = steps.filter((s) => s.done).length;
  const outstanding = steps.length - complete;

  return (
    <Card>
      <CardHeader
        title={<TextLink href={`/people/${employee.id}`}>{name}</TextLink>}
        description={`${employee.jobTitle} · started ${employee.startDate}`}
        action={
          /* Only a missing bank account is actually "blocking" — a missing
             pension PIN or TIN is recommended, not something the run refuses
             over, so it gets a neutral badge rather than the same red one. */
          blocking.length > 0 ? (
            <Badge tone="danger" size="sm" dot>
              {blocking.length} blocking
            </Badge>
          ) : gaps.length > 0 ? (
            <Badge tone="warning" size="sm" dot>
              {gaps.length} recommended
            </Badge>
          ) : (
            <Badge tone="success" size="sm" dot>
              Payroll ready
            </Badge>
          )
        }
      />
      <CardBody className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={name} size="md" tone="accent" />
          <div className="min-w-0 flex-1">
            <ProgressMeter
              value={complete}
              max={steps.length}
              label={`${complete} of ${steps.length} steps`}
              size="sm"
              tone={complete === steps.length ? "success" : "accent"}
            />
          </div>
        </div>

        <ul className="flex flex-col gap-1.5">
          {steps.map((resolved) => (
            <StepRow
              key={resolved.step.id}
              resolved={resolved}
              employeeId={employee.id}
              onToggle={() => onToggle(resolved.step.id)}
            />
          ))}
        </ul>

        <div className="flex flex-col gap-2">
          {gaps.length > 0 && (
            <ButtonLink
              href={`/people/${employee.id}`}
              variant="secondary"
              size="sm"
              block
            >
              Complete their record
            </ButtonLink>
          )}

          {/* Available with steps still outstanding on purpose. Somebody can
              be settled in the job before their pension PIN has arrived, and
              refusing to finish them would be this screen inventing a rule the
              payroll run does not have — the run blocks on the record, not on
              a tick. The toast says what is still missing instead. */}
          {canFinish && (
            <Button
              variant={outstanding === 0 ? "approve" : "secondary"}
              size="sm"
              block
              loading={finishing}
              onClick={onFinish}
            >
              {!finishing && <Check aria-hidden="true" className="size-3.5" />}
              Finish onboarding
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

/**
 * One step.
 *
 * A derived step gets a marker rather than a checkbox, because there is nothing
 * to click: the answer is the record's, and the way to change it is to change
 * the record. That is what the link is for when it is outstanding.
 */
function StepRow({
  resolved,
  employeeId,
  onToggle,
}: {
  resolved: ResolvedStep;
  employeeId: string;
  onToggle: () => void;
}) {
  const { step, done, derived, due, overdue } = resolved;

  return (
    <li
      className={cn(
        "flex items-center gap-2.5 rounded-md border px-2.5 py-2",
        overdue ? "border-danger-line" : "border-line",
      )}
    >
      {derived ? (
        <>
          <span
            aria-hidden="true"
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full",
              done
                ? "bg-success text-fill-strong"
                : "border border-line-strong",
            )}
          >
            {done && (
              <Check aria-hidden="true" className="size-2.5" strokeWidth={3} />
            )}
          </span>
          <span
            className={cn(
              /* `relative`: the screen-reader suffix inside is absolutely
                 positioned, and only a positioned ancestor clips it — without
                 one it sat past the end of a long label and widened the page. */
              "relative min-w-0 flex-1 truncate text-body-sm",
              done ? "text-muted line-through" : "text-ink",
            )}
          >
            {done ? (
              step.label
            ) : (
              <TextLink href={`/people/${employeeId}`}>{step.label}</TextLink>
            )}
            <span className="sr-only">
              {done
                ? ", done, from their record"
                : ", outstanding on their record"}
            </span>
          </span>
          <Badge tone="neutral" size="sm" className="shrink-0">
            Their record
          </Badge>
        </>
      ) : (
        <>
          <Checkbox
            className="min-w-0 flex-1"
            checked={done}
            onChange={onToggle}
            label={
              <span
                className={cn(
                  "block truncate text-body-sm",
                  done ? "text-muted line-through" : "text-ink",
                )}
              >
                {step.label}
              </span>
            }
          />
          <Badge
            tone={OWNER[step.owner]?.tone ?? "neutral"}
            size="sm"
            className="shrink-0"
          >
            {OWNER[step.owner]?.label ?? step.owner}
          </Badge>
        </>
      )}
      <span
        className={cn(
          "shrink-0 text-meta tabular",
          overdue ? "font-medium text-warning-text" : "text-faint",
        )}
      >
        {shortDate(due)}
      </span>
    </li>
  );
}
