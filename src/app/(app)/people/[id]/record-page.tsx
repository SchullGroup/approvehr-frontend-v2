"use client";

import { sourceNote } from "@/lib/demo";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, MessageSquare, RotateCcw, UserRoundX } from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  AttentionMark,
  ConfirmDialog,
  EmptyState,
  Skeleton,
  Spinner,
  useToast,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  useEmployeeLeaveBalances,
  useLeaveRequests,
} from "@/lib/store/leave-api";
import {
  useEmployee,
  useEmployeeDirectory,
  useEmployeeMutations,
  type EmployeePatch,
} from "@/lib/store/employees-api";
import { useCan } from "@/lib/permissions";
import { isUuid } from "@/lib/api/audit";
import { useSession } from "@/lib/store/session";
import { fullName } from "@/lib/types";
import type { ApiCreateInviteOutcome } from "@/lib/api/endpoints";
import { inviteWarningFrom } from "../new/form";
import { EmployeeRecord } from "./record";
import { SendMessageDialog } from "./send-message";

/**
 * What to tell somebody whose record did not load.
 *
 * The API's own sentence wherever it wrote one about this refusal — it names the
 * permission or the field and nothing here can. Otherwise a sentence with an
 * action in it, chosen by the class of failure. Never a status code: the
 * previous version rendered `error.message`, which for anything that did not
 * pass the API's error handler was `Request failed with 502.`
 */
function recordFailureDetail(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return (
      "Something went wrong while opening this record. Try again in a moment; " +
      "if it keeps happening, tell your administrator."
    );
  }
  if (error.status === 0) {
    return (
      "The app cannot reach the server. Check your internet connection, then " +
      "try again."
    );
  }
  if (error.status === 401)
    return "Your session has ended. Sign in again to carry on.";
  if (error.status >= 500) {
    return (
      "Something went wrong on our side, so this record did not open. Try " +
      "again in a moment; if it keeps happening, tell your administrator."
    );
  }
  return error.message;
}

/**
 * Somebody else's record — never your own, which redirects below.
 *
 * ## Why the record is fetched on its own
 *
 * `GET /employees/:id` is a different read from the directory list, and
 * deliberately so: listing your colleagues needs no permission, but this
 * endpoint returns pay, bank details and a pension PIN, so it needs
 * `VIEW_SALARIES` or for the record to be your own. Picking the person out of
 * the directory instead would appear to work and quietly show a record with
 * half of itself missing.
 *
 * The directory *is* still read, once, for two things the detail response cannot
 * give: the manager's job title, and who reports to this person. Connected that
 * is the first 200 employees, the same slice the directory screen works from.
 */

/**
 * Where a query the record page understands lands on `/profile` instead.
 *
 * Best-effort, not exhaustive: record.tsx's `?field=` auto-focus (used by
 * payroll-exception "Fix it now" links) has no equivalent on profile's
 * editing components and is not reproduced here. `employment` has no direct
 * match — `EmploymentCard` on `details` is the closest read-only answer.
 */
const PROFILE_TAB_FOR: Record<string, string> = {
  personal: "details",
  employment: "details",
  pay: "pay",
  leave: "time-off",
  conduct: "conduct",
  history: "history",
};

/**
 * A mistyped address (`/people/leev`) is not a person (L22). Connected, an id
 * that is not an id is answered "No such employee" here, before any of the
 * record's reads run: it used to fire two 400s for that person's leave and
 * say the link came from the demo. Demo ids (`p-08`) still reach the record,
 * which knows what to say about them.
 */
export function EmployeeRecordPage({ id }: { id: string }) {
  const { isConnected } = useSession();
  const canSeeDirectory = useCan("EDIT_RECORDS");
  if (isConnected && !isUuid(id) && !/^p-\d+$/.test(id)) {
    return (
      <PageBody>
        <Card>
          <EmptyState
            plain
            icon={<UserRoundX aria-hidden="true" />}
            title="No such employee"
            description="This record does not exist, or it belongs to another company."
            action={
              <ButtonLink
                href={canSeeDirectory ? "/people" : "/dashboard"}
                variant="accent"
                size="sm"
              >
                {canSeeDirectory ? "Back to directory" : "Back to Home"}
              </ButtonLink>
            }
          />
        </Card>
      </PageBody>
    );
  }
  return <EmployeeRecordReader id={id} />;
}

function EmployeeRecordReader({ id }: { id: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const record = useEmployee(id);
  const mutations = useEmployeeMutations();
  const directory = useEmployeeDirectory({ pageSize: 200 });
  const { employeeId: me } = useSession();
  const isSelf = me !== null && me === id;
  /* Both leave reads are scoped to this person and go through the leave store,
     which picks its own source. `GET /leave/balances/:id` and
     `GET /leave/requests?employeeId=` need `VIEW_SALARIES` or the record to be
     your own — the same rule as the record read above, so if this page opened
     at all these will answer. */
  const leave = useLeaveRequests({ employeeId: id });
  const balances = useEmployeeLeaveBalances(id);
  const [confirming, setConfirming] = useState(false);
  /* Why the API refused the archive, kept in the dialog so it is read there. */
  const [archiveBlock, setArchiveBlock] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [messaging, setMessaging] = useState(false);
  /* Messages are noticeboard posts, so they need what posting needs, and a
     live API: demo mode has nowhere to send them. */
  const canPost = useCan("MANAGE_SETTINGS");
  /* The directory refuses everybody without it, so a refused record must not
     send them there (UAT 23 Nov, SELF-12). */
  const canSeeDirectory = useCan("EDIT_RECORDS");
  const canMessage = canPost && record.connected;

  const employee = record.employee;

  const report = (title: string, error: unknown) =>
    toast.push({
      title,
      tone: "danger",
      detail:
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
    });

  /* This page is the HR-facing view of somebody else's record — `/profile`
     is the one place your own is actually editable, and the account menu no
     longer offers this page as a second door onto yourself. Redirect rather
     than render, so a self-view (a stale bookmark, a typed URL, the back
     button) never lands here at all, whatever permission the signed-in
     account holds. Checked before every loading/error branch below, so nothing
     of this page flashes first. */
  useEffect(() => {
    if (!isSelf) return;
    const tab = PROFILE_TAB_FOR[searchParams.get("tab") ?? ""];
    router.replace(tab ? `/profile?tab=${tab}` : "/profile");
  }, [isSelf, router, searchParams]);

  if (isSelf) {
    return (
      <PageBody className="flex items-center justify-center py-24">
        <Spinner />
        <span className="sr-only">Taking you to your profile</span>
      </PageBody>
    );
  }

  if (record.loading) {
    return (
      <PageBody className="flex flex-col gap-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
        <span className="sr-only">Loading this record</span>
      </PageBody>
    );
  }

  if (!employee) {
    /* Four different things went wrong and they need four different sentences.
       "You cannot see this" is not "this does not exist", and neither of them is
       "that link came from the demo". */
    const failure = record.forbidden
      ? {
          title: "You cannot open this record",
          detail:
            "A full record carries pay and bank details, so it opens for the person themselves or for somebody who can see salaries. Ask whoever manages access if you need it.",
        }
      : record.demoId
        ? {
            title: "That link is from the demo",
            detail:
              "You are signed in to the real system, and this address belongs to a demo record. Find the person in the directory instead.",
          }
        : record.error && !record.notFound
          ? {
              title: "This record did not load",
              /* The API's own sentence where it wrote one about this refusal;
                 otherwise a sentence saying what to do. Same rule as
                 `components/portal/load-failure.tsx`, which cannot be used here
                 because this screen renders an EmptyState rather than a
                 Callout — there is no partial page to put a banner on. */
              detail: recordFailureDetail(record.error),
            }
          : {
              title: "No such employee",
              detail:
                record.connected || !DEMO_ENABLED
                  ? "This record does not exist, or it belongs to another company."
                  : "This record does not exist, or it was created in another browser: demo data is not shared between devices.",
            };

    return (
      <PageBody>
        <Card>
          <EmptyState
            plain
            icon={<UserRoundX aria-hidden="true" />}
            title={failure.title}
            description={failure.detail}
            action={
              <ButtonLink
                href={canSeeDirectory ? "/people" : "/dashboard"}
                variant="accent"
                size="sm"
              >
                {canSeeDirectory ? "Back to directory" : "Back to Home"}
              </ButtonLink>
            }
          />
        </Card>
      </PageBody>
    );
  }

  const name = fullName(employee);
  const archived = record.archived;
  const manager = employee.managerId
    ? (directory.employees.find((e) => e.id === employee.managerId) ?? null)
    : null;
  const reports = directory.employees.filter(
    (e) => e.managerId === employee.id,
  );

  /* Rethrows on purpose. The editable sections put the API's field-level
     messages on the inputs they belong to, and swallowing here would leave
     somebody looking at a form that says nothing and saved nothing. */
  const save = async (patch: EmployeePatch) => {
    const saved = (await mutations.update(employee.id, patch)) as
      { invited?: ApiCreateInviteOutcome } | undefined;
    record.reload();
    const note = inviteWarningFrom(saved?.invited);
    if (saved?.invited && saved.invited.sent > 0) {
      toast.push({
        title: `Invitation sent to ${patch.email ?? "their email"}`,
        tone: "success",
        detail: "They can set a password from the link in the email.",
      });
    } else if (note && saved?.invited?.noEmail === 0) {
      toast.push({
        title: "Saved, but not invited",
        tone: "info",
        detail: note,
      });
    }
  };

  const archive = async () => {
    setBusy(true);
    setArchiveBlock(null);
    try {
      await mutations.archive(employee.id);
      setConfirming(false);
      toast.push({
        title: `${name} archived`,
        tone: "info",
        detail: "Removed from the directory and the next payroll.",
      });
      router.push("/people");
    } catch (error) {
      /* The API refuses while they are on an open run, and says which one.
         That sentence is the useful part: it stays in the dialog, where the
         person who clicked is still looking, and not in a toast after it. */
      if (error instanceof ApiError && error.status === 409) {
        setArchiveBlock(error.message);
      } else {
        report(`${name} was not archived`, error);
      }
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    try {
      await mutations.restore(employee.id);
      record.reload();
      toast.push({
        title: `${name} restored`,
        tone: "success",
        detail: "They are back in the directory and in payroll.",
      });
    } catch (error) {
      report(`${name} was not restored`, error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/people", label: "Employees" },
          { href: `/people/${employee.id}`, label: name },
        ]}
        title={name}
        meta={
          <>
            <Badge tone="neutral" size="sm">
              {employee.employeeNo}
            </Badge>
            {/* Which source this record came from, stated rather than implied. */}
            {sourceNote(record.connected) && (
              <Badge tone="warning" size="sm" dot>
                {sourceNote(record.connected)}
              </Badge>
            )}
            {archived && (
              <>
                <Badge tone="danger" size="sm" dot>
                  Archived
                </Badge>
                <AttentionMark
                  text={[
                    "This record is archived.",
                    "They are excluded from the directory and from payroll runs. Past payslips and approvals still resolve, so nothing in the history breaks.",
                  ]}
                />
              </>
            )}
          </>
        }
        action={
          archived ? (
            <Button
              variant="approve"
              size="sm"
              loading={busy}
              onClick={() => void restore()}
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              Restore
            </Button>
          ) : isSelf ? null : (
            <div className="flex flex-wrap gap-2">
              {canMessage && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMessaging(true)}
                >
                  <MessageSquare aria-hidden="true" className="size-3.5" />
                  Send message
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setConfirming(true)}
              >
                <Archive aria-hidden="true" className="size-3.5" />
                Archive
              </Button>
            </div>
          )
        }
      />

      <PageBody className="flex flex-col gap-5">
        {/* The record itself is on screen; it is the directory read behind it
            that failed, so this says what is missing from the page rather than
            standing in for the page. */}
        <LoadFailure
          subject="the rest of the directory"
          error={directory.error}
          onRetry={directory.reload}
        >
          Their manager and direct reports may be missing below.
        </LoadFailure>

        <EmployeeRecord
          employee={employee}
          connected={record.connected}
          manager={manager}
          managerName={record.managerName}
          reports={reports}
          companyDirectory={directory.employees}
          /* Live in both modes. Connected these are the leave module's own
             figures, so a decision made in the approvals inbox has already
             moved them; offline they come from the same local store the leave
             screen writes to. Either way there is one place the arithmetic
             happens. */
          balances={balances.balances}
          leaveRequests={leave.requests}
          leaveLoading={leave.loading || balances.loading}
          onSave={save}
        />
      </PageBody>

      {canMessage && (
        <SendMessageDialog
          open={messaging}
          onClose={() => setMessaging(false)}
          employeeId={employee.id}
          name={name}
          access={employee.access}
        />
      )}

      <ConfirmDialog
        open={confirming}
        onClose={() => {
          setConfirming(false);
          setArchiveBlock(null);
        }}
        onConfirm={() => void archive()}
        loading={busy}
        notice={archiveBlock}
        confirmDisabled={archiveBlock !== null}
        title={`Archive ${name}?`}
        confirmLabel="Archive record"
        tone="danger"
        body={
          <div className="flex flex-col gap-3 text-body-sm text-body">
            <p>
              They drop out of the directory and will not be included in the
              next payroll run.
            </p>
            <p>
              Nothing is deleted. An employment record is a legal document, and
              past payslips have to keep pointing at something: you can restore
              them at any time.
            </p>
          </div>
        }
      />
    </>
  );
}
