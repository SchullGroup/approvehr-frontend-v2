"use client";

import { useState } from "react";
import { Button, LoadState, RowActions, StatusLine } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { WellnessArt, artFor } from "@/components/wellness";
import {
  METRIC_LABEL,
  MODE_LABEL,
  type ApiChallengeDetail,
} from "@/lib/api/wellness";
import { useCan } from "@/lib/permissions";
import { useChallengeBoard, useChallengeDetail } from "@/lib/store/wellness";
import { useToday } from "@/lib/use-today";
import { statusText, windowText } from "@/lib/wellness/format";
import { BoardView } from "./board";
import {
  CancelChallengeDialog,
  EditChallengeDialog,
  JoinDialog,
  LeaveDialog,
} from "./challenge-dialogs";
import { challengeActions } from "./challenges-screen";
import { Results } from "./results";

/**
 * One challenge: what it is, joining it, and (for people who joined) its board.
 *
 * ## The one door to the board
 *
 * The board is on this page only for somebody who joined: the page never asks
 * for it otherwise, so a refusal is not a state anybody sees. Whoever runs the
 * programme sees Results under it, which are counts and never a person, whether
 * or not they joined.
 */

const CRUMBS = [{ href: "/wellness/challenges", label: "Challenges" }];

export function ChallengeScreen({ id }: { id: string }) {
  const detail = useChallengeDetail(id);
  const d = detail.data;

  if (d) return <Challenge challenge={d} onChanged={detail.reload} />;
  return (
    <>
      <PageHeader title="Challenge" breadcrumb={CRUMBS} />
      <PageBody>
        <LoadState
          loading={detail.loading}
          error={detail.error}
          onRetry={detail.reload}
          hasData={false}
          subject="this challenge"
          skeleton="detail"
        >
          {null}
        </LoadState>
      </PageBody>
    </>
  );
}

function Challenge({
  challenge,
  onChanged,
}: {
  challenge: ApiChallengeDetail;
  onChanged: () => void;
}) {
  const today = useToday();
  const canManage = useCan("MANAGE_SETTINGS");
  const [dialog, setDialog] = useState<
    "join" | "leave" | "edit" | "cancel" | null
  >(null);

  const open = challenge.status === "UPCOMING" || challenge.status === "ACTIVE";
  const cancelled = challenge.status === "CANCELLED";
  const items = challengeActions(challenge, canManage, setDialog);
  const canJoin = open && !challenge.joined;

  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    onChanged();
  };

  return (
    <>
      <PageHeader
        title={challenge.title}
        breadcrumb={CRUMBS}
        subline={
          /* Narrow on a phone, so the menu keeps its place beside the name. */
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 max-sm:max-w-60">
            <StatusLine
              tone={challenge.status === "ACTIVE" ? "moving" : "quiet"}
              className="text-meta text-muted"
            >
              {statusText(challenge, today)}
            </StatusLine>
            <span>{windowText(challenge.startsOn, challenge.endsOn)}</span>
            <span>
              {METRIC_LABEL[challenge.metric]},{" "}
              {MODE_LABEL[challenge.mode].toLowerCase()}
            </span>
          </span>
        }
        action={
          canJoin || items.length > 0 ? (
            <>
              {canJoin && (
                <Button variant="accent" onClick={() => setDialog("join")}>
                  Join challenge
                </Button>
              )}
              {items.length > 0 && (
                <RowActions
                  label={`Actions for ${challenge.title}`}
                  items={items}
                />
              )}
            </>
          ) : undefined
        }
      />
      <PageBody className="flex flex-col gap-10">
        {challenge.description && (
          <p className="max-w-prose text-body-md whitespace-pre-line text-body">
            {challenge.description}
          </p>
        )}

        {cancelled ? (
          <p className="text-body-sm text-muted">
            This challenge was cancelled.
          </p>
        ) : challenge.joined ? (
          <Board challenge={challenge} />
        ) : open ? (
          <NotIn challenge={challenge} />
        ) : (
          <p className="text-body-sm text-muted">
            This challenge has ended, so it can no longer be joined.
          </p>
        )}

        {canManage && <Results challenge={challenge} />}
      </PageBody>

      {dialog === "join" && (
        <JoinDialog
          challenge={challenge}
          onClose={close}
          onJoined={onChanged}
        />
      )}
      {dialog === "leave" && (
        <LeaveDialog challenge={challenge} onClose={close} onLeft={done} />
      )}
      {dialog === "edit" && (
        <EditChallengeDialog
          challenge={challenge}
          onClose={close}
          onSaved={done}
        />
      )}
      {dialog === "cancel" && (
        <CancelChallengeDialog
          challenge={challenge}
          onClose={close}
          onCancelled={done}
        />
      )}
    </>
  );
}

/** What somebody who has not joined is told, before anything about joining. */
function NotIn({ challenge }: { challenge: ApiChallengeDetail }) {
  return (
    <div className="flex items-center gap-5">
      <WellnessArt name={artFor(challenge)} mood="happy" size={92} />
      <div className="min-w-0 max-w-prose">
        <h2 className="text-body-md font-semibold text-ink">
          The board is for people taking part
        </h2>
        <p className="mt-1 text-body-sm text-body">
          {challenge.mode === "TEAM"
            ? "Join for a team of yours and you will see how the teams are doing. Nobody sees anyone else's own number."
            : "Join and you will see who else is in and where you stand. They see you too."}
        </p>
      </div>
    </div>
  );
}

function Board({ challenge }: { challenge: ApiChallengeDetail }) {
  const board = useChallengeBoard(challenge.id);
  return (
    <LoadState
      loading={board.loading}
      error={board.error}
      onRetry={board.reload}
      hasData={board.data !== null}
      subject="the board"
      skeleton="list"
    >
      {board.data && <BoardView board={board.data} challenge={challenge} />}
    </LoadState>
  );
}
