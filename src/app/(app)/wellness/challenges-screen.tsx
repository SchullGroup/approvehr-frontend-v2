"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, DoorOpen, PencilLine } from "lucide-react";
import {
  Button,
  EmptyState,
  LEDGER_TABLE,
  LoadState,
  RowActions,
  SegmentedControl,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
  type RowActionItem,
} from "@/components/ui";
import { WellnessArt } from "@/components/wellness";
import {
  METRIC_LABEL,
  MODE_LABEL,
  type ApiChallenge,
  type ChallengeStatus,
} from "@/lib/api/wellness";
import { useCan } from "@/lib/permissions";
import { useChallenges } from "@/lib/store/wellness";
import { useToday } from "@/lib/use-today";
import { statusText, windowText } from "@/lib/wellness/format";
import {
  CancelChallengeDialog,
  CreateChallengeDialog,
  EditChallengeDialog,
  JoinDialog,
  LeaveDialog,
} from "./challenge-dialogs";
import { WellnessAction } from "./wellness-shell";

/**
 * Challenges: what is open, and joining one.
 *
 * Nothing on a row counts anybody. The list is open to the whole company and a
 * participant count is the first thing the privacy floor exists to withhold, so
 * a row says whether *you* joined and nothing about how many others did.
 *
 * Creating, editing and cancelling are for whoever holds `MANAGE_SETTINGS`. The
 * numbers an employer may see are on the challenge's own page.
 */

type View = "open" | "joined" | "over";

const VIEWS: { value: View; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "joined", label: "Joined" },
  { value: "over", label: "Over" },
];

const NOTHING: Record<View, string> = {
  open: "No open challenges",
  joined: "You have not joined one yet",
  over: "None have finished yet",
};

type Dialog =
  | {
      kind: "join" | "edit" | "cancel" | "leave";
      challenge: ApiChallenge;
    }
  | { kind: "create" }
  | null;

/** Running first, then what is coming, then what is over; yours before the rest. */
const ORDER: Record<ChallengeStatus, number> = {
  ACTIVE: 0,
  UPCOMING: 1,
  ENDED: 2,
  CANCELLED: 3,
};

const isOpen = (challenge: ApiChallenge) =>
  challenge.status === "ACTIVE" || challenge.status === "UPCOMING";

const inView = (challenge: ApiChallenge, view: View) =>
  view === "joined"
    ? challenge.joined
    : view === "open"
      ? isOpen(challenge)
      : !isOpen(challenge);

const challengeHref = (challenge: ApiChallenge) =>
  `/wellness/challenges/${challenge.id}`;

export function ChallengesScreen() {
  const list = useChallenges();
  const canManage = useCan("MANAGE_SETTINGS");
  const today = useToday();
  const [view, setView] = useState<View>("open");
  const [dialog, setDialog] = useState<Dialog>(null);

  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    list.reload();
  };

  const all = list.data ?? [];
  const rows = all
    .filter((challenge) => inView(challenge, view))
    .sort(
      (a, b) =>
        ORDER[a.status] - ORDER[b.status] ||
        Number(b.joined) - Number(a.joined) ||
        /* What is over reads latest first, the rest soonest first. */
        (isOpen(a)
          ? a.startsOn.localeCompare(b.startsOn)
          : b.endsOn.localeCompare(a.endsOn)),
    );

  return (
    <>
      {canManage && (
        <WellnessAction>
          <Button
            variant="accent"
            onClick={() => setDialog({ kind: "create" })}
          >
            New challenge
          </Button>
        </WellnessAction>
      )}

      <LoadState
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        hasData={list.data !== null}
        subject="the challenges"
        skeleton="table"
      >
        {all.length === 0 ? (
          <EmptyState
            art={<WellnessArt name="cherries" mood="happy" size={112} />}
            title="No challenges yet"
            {...(canManage
              ? { description: "Start one and people can join it." }
              : {})}
          />
        ) : (
          <div className="flex flex-col gap-5">
            <SegmentedControl
              label="Show challenges"
              value={view}
              onChange={setView}
              options={VIEWS}
              className="self-start"
            />
            {rows.length === 0 ? (
              <p className="border-t border-line py-6 text-body-sm text-muted">
                {NOTHING[view]}
              </p>
            ) : (
              <ChallengeTable
                rows={rows}
                today={today}
                canManage={canManage}
                onOpen={(kind, challenge) => setDialog({ kind, challenge })}
              />
            )}
          </div>
        )}
      </LoadState>

      {dialog?.kind === "create" && (
        <CreateChallengeDialog
          onClose={close}
          onCreated={() => {
            /* Where the new one is. */
            setView("open");
            done();
          }}
        />
      )}
      {dialog?.kind === "join" && (
        <JoinDialog
          challenge={dialog.challenge}
          onClose={close}
          onJoined={list.reload}
          boardHref={challengeHref(dialog.challenge)}
        />
      )}
      {dialog?.kind === "edit" && (
        <EditChallengeDialog
          challenge={dialog.challenge}
          onClose={close}
          onSaved={done}
        />
      )}
      {dialog?.kind === "leave" && (
        <LeaveDialog
          challenge={dialog.challenge}
          onClose={close}
          onLeft={done}
        />
      )}
      {dialog?.kind === "cancel" && (
        <CancelChallengeDialog
          challenge={dialog.challenge}
          onClose={close}
          onCancelled={done}
        />
      )}
    </>
  );
}

function ChallengeTable({
  rows,
  today,
  canManage,
  onOpen,
}: {
  rows: readonly ApiChallenge[];
  today: string;
  canManage: boolean;
  onOpen: (
    kind: "join" | "edit" | "cancel" | "leave",
    challenge: ApiChallenge,
  ) => void;
}) {
  const router = useRouter();
  return (
    <TableWrap className={LEDGER_TABLE} caption="Challenges">
      <THead>
        <TH>Challenge</TH>
        <TH className="hidden sm:table-cell">When</TH>
        <TH align="right">
          <span className="sr-only">Joining</span>
        </TH>
      </THead>
      <TBody>
        {rows.map((challenge) => {
          const items = challengeActions(challenge, canManage, (kind) =>
            onOpen(kind, challenge),
          );
          const when = (
            <StatusLine
              tone={challenge.status === "ACTIVE" ? "moving" : "quiet"}
            >
              {statusText(challenge, today)}
            </StatusLine>
          );
          return (
            <TR
              key={challenge.id}
              interactive
              onClick={rowClick(() => router.push(challengeHref(challenge)))}
            >
              <TDPrimary
                title={
                  <Link
                    href={challengeHref(challenge)}
                    className="underline-offset-4 [overflow-wrap:anywhere] hover:underline"
                  >
                    {challenge.title}
                  </Link>
                }
                subtitle={
                  <>
                    <span className="block">
                      {METRIC_LABEL[challenge.metric]},{" "}
                      {MODE_LABEL[challenge.mode].toLowerCase()},{" "}
                      {windowText(challenge.startsOn, challenge.endsOn)}
                    </span>
                    <span className="mt-1 block sm:hidden">{when}</span>
                  </>
                }
              />
              <TD className="hidden sm:table-cell">{when}</TD>
              <TD align="right">
                <span className="inline-flex items-center justify-end gap-2">
                  {challenge.joined ? (
                    <span className="text-body-sm text-muted">Joined</span>
                  ) : (
                    isOpen(challenge) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onOpen("join", challenge)}
                        aria-label={`Join ${challenge.title}`}
                      >
                        Join
                      </Button>
                    )
                  )}
                  {items.length > 0 && (
                    <RowActions
                      label={`Actions for ${challenge.title}`}
                      items={items}
                    />
                  )}
                </span>
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}

/**
 * What the menu offers: leaving, for somebody who joined, and what whoever runs
 * challenges may do to this one. The same on the list and on its own page.
 */
export function challengeActions(
  challenge: ApiChallenge,
  canManage: boolean,
  onPick: (kind: "leave" | "edit" | "cancel") => void,
): RowActionItem[] {
  const runs = canManage && challenge.status !== "CANCELLED";
  return [
    ...(challenge.joined
      ? [
          {
            key: "leave",
            label: "Leave challenge",
            icon: <DoorOpen aria-hidden="true" className="size-4" />,
            onSelect: () => onPick("leave"),
          },
        ]
      : []),
    ...(runs
      ? [
          {
            key: "edit",
            label: "Edit",
            icon: <PencilLine aria-hidden="true" className="size-4" />,
            onSelect: () => onPick("edit"),
          },
          {
            key: "cancel",
            label: "Cancel challenge",
            icon: <Ban aria-hidden="true" className="size-4" />,
            tone: "danger" as const,
            onSelect: () => onPick("cancel"),
          },
        ]
      : []),
  ];
}
