"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  Disclosure,
  Field,
  LedgerSection,
  RowActions,
  Select,
  Skeleton,
  StatusLine,
  Switch,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { formatDateShort } from "@/lib/time";
import { useOrgTimezone } from "@/lib/store/session";
import { useLoaded } from "@/lib/use-loaded";
import {
  ROLE_LABEL,
  SCORE_VISIBILITY_LABEL,
  type AccessMember,
  type PendingInvite,
  type ScoreVisibility,
} from "@/lib/hiring/access/model";
import {
  accessChanged,
  useAccessGateway,
} from "@/lib/hiring/access/use-access";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import { InviteDialog } from "./invite-dialog";

/**
 * Who can see one job, and what they can see of it.
 *
 * ## What it is for
 *
 * A job's applicants are strangers' CVs, contact details and answers. By default
 * everybody who can see applicants in Hiring sees them. **Restricting** a job narrows
 * that to the people listed here, the hiring manager named on the role and whoever holds
 * the Restricted jobs permission, so a sensitive
 * role, a confidential replacement, an internal move, is not an open book. Collaborators
 * the company invites to interview see only the jobs they are on, and what they can see
 * of a person is narrow.
 *
 * ## What it will not do
 *
 * - **Write the consequence itself.** Who always keeps sight of a restricted job is the
 *   API's sentence, shown as written.
 * - **Change who can see a score without saying so.** Scores are advice for a person,
 *   not a verdict, and who may see them on this job is one explicit choice.
 * - **Act without asking where it narrows or widens.** Restricting, opening and
 *   taking somebody off each say what changes before it does.
 */

type Asking =
  | { kind: "restrict"; restricted: boolean }
  | { kind: "revoke"; member: AccessMember }
  | { kind: "cancel"; invite: PendingInvite };

export function JobAccessCard({
  requisitionId,
  canManage,
}: {
  requisitionId: string;
  /** The viewer may change who has access: `MANAGE_HIRING`. */
  canManage: boolean;
}) {
  const gateway = useAccessGateway();
  const toast = useToast();
  const timeZone = useOrgTimezone();
  const base = `access:${gateway.mode}:${requisitionId}`;

  const access = useLoaded(base, true, (signal) =>
    gateway.get(requisitionId, signal),
  );
  const events = useLoaded(`${base}:events`, true, (signal) =>
    gateway.events(requisitionId, signal),
  );
  const options = useLoaded(
    `access-options:${gateway.mode}`,
    canManage,
    (signal) => gateway.invites.options(signal),
  );

  const [inviting, setInviting] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);

  const reloadAll = () => {
    access.reload();
    events.reload();
    /* A panel's picker offers who is on the job: it asks again. */
    accessChanged();
  };

  async function run(work: () => Promise<void>, failed: string) {
    setBusy(true);
    try {
      await work();
      setAsking(null);
      reloadAll();
    } catch (error) {
      toast.push({
        title: failed,
        tone: "danger",
        detail: sentenceOf(error),
      });
      setAsking(null);
    } finally {
      setBusy(false);
    }
  }

  const heading = {
    title: "Who can see this job",
    action: canManage ? (
      <Button
        variant="outline"
        size="sm"
        className="max-sm:h-11"
        onClick={() => setInviting(true)}
        disabled={access.data === null}
      >
        Invite
      </Button>
    ) : undefined,
  };

  if (access.loading) {
    return (
      <LedgerSection {...heading}>
        <Skeleton className="h-32 w-full" />
        <span className="sr-only-focusable">Loading who can see this job</span>
      </LedgerSection>
    );
  }

  if (access.error || !access.data) {
    return (
      <LedgerSection {...heading}>
        <LoadFailure
          subject="who can see this job"
          error={access.error}
          onRetry={access.reload}
          missingMeans="module"
        />
      </LedgerSection>
    );
  }

  const data = access.data;
  const mayManage = canManage && data.canManage;
  const invites = data.pending;
  const trail = events.data;
  const nobody =
    data.members.length + invites.length + data.alsoReach.length === 0;

  return (
    <LedgerSection {...heading}>
      <div className="flex flex-col gap-5 border-t border-line pt-4">
        <Switch
          label="Only the people listed here"
          description={
            data.restricted
              ? data.alwaysOpen.length > 0
                ? `Nobody else is told this job exists, except ${data.alwaysOpen.join(", ")}.`
                : "Nobody else is told this job exists."
              : "Off: everybody who works in Recruitment can see it."
          }
          checked={data.restricted}
          disabled={!mayManage || busy}
          onChange={(event) =>
            setAsking({ kind: "restrict", restricted: event.target.checked })
          }
        />

        <Field label="Who can see fit scores" className="max-w-sm">
          <Select
            value={data.scoreVisibility}
            disabled={!mayManage || busy}
            onChange={(event) =>
              void run(async () => {
                const next = event.target.value as ScoreVisibility;
                await gateway.setScoreVisibility(requisitionId, next);
                toast.push({
                  title: `${SCORE_VISIBILITY_LABEL[next]} can see fit scores`,
                  tone: "success",
                });
              }, "That was not changed")
            }
          >
            {(Object.keys(SCORE_VISIBILITY_LABEL) as ScoreVisibility[]).map(
              (value) => (
                <option key={value} value={value}>
                  {SCORE_VISIBILITY_LABEL[value]}
                </option>
              ),
            )}
          </Select>
        </Field>

        {nobody ? (
          <p className="text-body-sm text-muted">
            Nobody has been added to this job.
          </p>
        ) : (
          <ul
            aria-label="People on this job"
            className="divide-y divide-line border-y border-line"
          >
            {data.members.map((member) => (
              <PersonRow
                key={member.id}
                name={member.name}
                detail={[
                  ROLE_LABEL[member.role],
                  member.seats.stages.length > 0
                    ? `interviews at ${member.seats.stages.join(", ")}`
                    : null,
                  member.kind === "ACCOUNT" ? "not on staff" : null,
                ]}
                email={member.email}
                status={
                  member.status === "ACTIVE" ? undefined : (
                    <StatusLine tone="waiting">Not signed in yet</StatusLine>
                  )
                }
                note={
                  mayManage && !member.canRevoke.allowed
                    ? member.canRevoke.reason
                    : undefined
                }
                menu={
                  mayManage && member.canRevoke.allowed
                    ? [
                        {
                          label: "Take off this job",
                          tone: "danger",
                          onSelect: () => setAsking({ kind: "revoke", member }),
                        },
                      ]
                    : []
                }
                disabled={busy}
              />
            ))}
            {data.alsoReach.map((person) => (
              <PersonRow
                key={`${person.name}:${person.via.join(",")}`}
                name={person.name}
                detail={person.via}
                menu={[]}
              />
            ))}
            {invites.map((invite) => (
              <PersonRow
                key={invite.id}
                name={invite.name}
                detail={[
                  ROLE_LABEL[invite.role],
                  `invited ${formatDateShort(invite.invitedAt, timeZone)}`,
                ]}
                email={invite.email}
                status={
                  <StatusLine tone={invite.expired ? "quiet" : "waiting"}>
                    {invite.expired ? "Invitation expired" : "Invited"}
                  </StatusLine>
                }
                menu={
                  mayManage
                    ? [
                        {
                          label: "Send the invitation again",
                          onSelect: () =>
                            void run(async () => {
                              const outcome = await gateway.invites.resend(
                                requisitionId,
                                invite,
                              );
                              toast.push({
                                title: outcome.delivered
                                  ? `Invitation sent again to ${invite.email}`
                                  : `No email was sent to ${invite.email}`,
                                tone: outcome.delivered ? "success" : "danger",
                                detail: outcome.said,
                              });
                            }, `The invitation to ${invite.name} was not sent again`),
                        },
                        "separator",
                        {
                          label: "Cancel the invitation",
                          tone: "danger",
                          onSelect: () => setAsking({ kind: "cancel", invite }),
                        },
                      ]
                    : []
                }
                disabled={busy}
              />
            ))}
          </ul>
        )}

        {trail && trail.length > 0 && (
          <Disclosure title="Who changed this, and when">
            <ul
              aria-label="Changes to who can see this job"
              className="flex flex-col gap-2"
            >
              {trail.map((event) => (
                <li key={event.id} className="text-body-sm text-body">
                  <span className="text-muted">
                    {formatDateShort(event.at, timeZone)}
                    {event.by ? `, ${event.by}` : ""}:
                  </span>{" "}
                  {event.text}
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </div>

      <ConfirmDialog
        open={asking?.kind === "restrict"}
        onClose={() => setAsking(null)}
        title={
          asking?.kind === "restrict" && !asking.restricted
            ? "Open this job to everybody in Recruitment?"
            : "Restrict this job to the people listed?"
        }
        body={
          asking?.kind === "restrict" && !asking.restricted
            ? "They will see its applicants again, listed here or not."
            : "Only the people listed, the hiring manager and whoever holds the Restricted jobs permission will see it. Everybody else, including people who manage hiring, stops being told it exists. You are added if you would lose it."
        }
        confirmLabel={
          asking?.kind === "restrict" && !asking.restricted
            ? "Open the job"
            : "Restrict the job"
        }
        tone="primary"
        loading={busy}
        onConfirm={() => {
          if (asking?.kind !== "restrict") return;
          const restricted = asking.restricted;
          void run(async () => {
            const changed = await gateway.setRestricted(
              requisitionId,
              restricted,
            );
            toast.push({
              title: restricted ? "The job is restricted" : "The job is open",
              tone: "success",
              ...(changed.addedYou
                ? {
                    detail:
                      "You were put on the list as a recruiter, so you keep access to what you just restricted.",
                  }
                : {}),
            });
          }, "The job's access was not changed");
        }}
      />

      <ConfirmDialog
        open={asking?.kind === "revoke"}
        onClose={() => setAsking(null)}
        title={
          asking?.kind === "revoke"
            ? `Take ${asking.member.name} off this job?`
            : "Take them off this job?"
        }
        body="They can no longer see this job, its applicants or its interviews. Anything they have already done on it, scorecards included, stays."
        confirmLabel="Take off"
        loading={busy}
        onConfirm={() => {
          if (asking?.kind !== "revoke") return;
          const member = asking.member;
          void run(async () => {
            await gateway.revoke(requisitionId, member);
            toast.push({
              title: `${member.name} is off this job`,
              tone: "success",
            });
          }, `${member.name} was not taken off`);
        }}
      />

      <ConfirmDialog
        open={asking?.kind === "cancel"}
        onClose={() => setAsking(null)}
        title={
          asking?.kind === "cancel"
            ? `Cancel the invitation to ${asking.invite.name}?`
            : "Cancel the invitation?"
        }
        body="The link in their email stops working. They can be invited again later."
        confirmLabel="Cancel invitation"
        loading={busy}
        onConfirm={() => {
          if (asking?.kind !== "cancel") return;
          const invite = asking.invite;
          void run(async () => {
            await gateway.invites.cancel(requisitionId, invite);
            toast.push({
              title: `The invitation to ${invite.name} is cancelled`,
              tone: "success",
            });
          }, `The invitation to ${invite.name} was not cancelled`);
        }}
      />

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        requisitionId={requisitionId}
        gateway={gateway}
        options={options.data}
        optionsLoading={options.loading}
        optionsError={options.error}
        onDone={(result) => {
          toast.push({
            title:
              result.emailLeft === false
                ? "Invited, but no email was sent"
                : "Done",
            tone: result.emailLeft === false ? "warning" : "success",
            detail: result.said,
          });
          reloadAll();
        }}
      />
    </LedgerSection>
  );
}

function PersonRow({
  name,
  detail,
  email,
  status,
  note,
  menu,
  disabled = false,
}: {
  name: string;
  detail: readonly (string | null)[];
  email?: string | null | undefined;
  status?: React.ReactNode;
  /** Why they cannot be taken off, where that is so. */
  note?: string | null | undefined;
  menu: RowActionItem[];
  disabled?: boolean;
}) {
  const line = detail.filter(Boolean).join(", ");
  return (
    <li className="flex min-h-13 items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-body-sm font-medium text-ink">{name}</p>
        <p className="text-body-sm break-words text-muted">
          {[line, email].filter(Boolean).join(" · ")}
        </p>
        {note && <p className="text-meta text-muted">{note}</p>}
      </div>
      <span className="flex shrink-0 items-center gap-2">
        {status}
        {menu.length > 0 && (
          <RowActions
            label={`Actions for ${name}`}
            items={menu}
            disabled={disabled}
          />
        )}
      </span>
    </li>
  );
}
