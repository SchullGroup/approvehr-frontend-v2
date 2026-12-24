"use client";

import { useState } from "react";
import { Button, RowActions } from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { dayOf } from "@/lib/api/performance";
import type { ApiReviewRounds, ApiRound } from "@/lib/api/review-rounds";
import { useRoundActions } from "@/lib/store/review-rounds";
import { actionMessage } from "@/lib/use-action";
import {
  CloseRoundDialog,
  ForwardRoundDialog,
  SendRoundDialog,
} from "./round-dialogs";
import { RoundFileList } from "./round-files";

/**
 * Every time a manager's appraisal was sent to the person it is about, newest first, and what HR may do
 * next with the one that is open. This is the tab on the review page; it reads as HR reads it, and
 * as the review's author reads what HR forwarded to them.
 *
 * ## The server says who is reading, and what they may do
 *
 * `rounds.reader` is the server's answer, and each round arrives with only the fields that reader may
 * see: HR gets everything, the author gets a forwarded round, HR's note to them and, only if HR chose,
 * the response. A field that is absent is not drawn and is never replaced by a guess. The buttons are
 * `rounds.can`, which is the server's list and is `null` for anybody who is not HR.
 *
 * ## The words are the server's, and so are its sentences
 *
 * A round's status, and the sentence that says the score is held, arrive written. This draws labels
 * for what it shows (a note, a response, a decision) and the dates, and never writes a sentence about a
 * rule. A refusal to send, forward or close is shown as the server wrote it, in the dialog that asked,
 * with what was typed still there.
 *
 * ## A name stays in its row
 *
 * A file's name is the person's own and is drawn in the file list (`RoundFileList`) and nowhere else.
 */

type Names = {
  subjectName: string;
  ratingWords: (level: number | null | undefined) => string | null;
};

export function RoundsPanel({
  rounds,
  subjectName,
  ratingLabelNow,
  ratingWords,
  onChanged,
}: {
  rounds: ApiReviewRounds;
  subjectName: string;
  /** The manager's overall rating as it reads now, or `null` when the review has none. */
  ratingLabelNow: string | null;
  ratingWords: (level: number | null | undefined) => string | null;
  /** Read the review and its rounds again after something was decided. */
  onChanged: () => void;
}) {
  const reader = rounds.reader;
  if (rounds.rounds.length === 0) return null;
  return (
    <div className="flex flex-col gap-10">
      {rounds.rounds.map((round) => (
        <RoundCard
          key={round.id}
          round={round}
          reader={reader}
          rounds={rounds}
          names={{ subjectName, ratingWords }}
          ratingLabelNow={ratingLabelNow}
          onChanged={onChanged}
        />
      ))}
    </div>
  );
}

function RoundCard({
  round,
  reader,
  rounds,
  names,
  ratingLabelNow,
  onChanged,
}: {
  round: ApiRound;
  reader: ApiReviewRounds["reader"];
  rounds: ApiReviewRounds;
  names: Names;
  ratingLabelNow: string | null;
  onChanged: () => void;
}) {
  const first = names.subjectName.split(" ")[0] ?? names.subjectName;
  const isHr = reader === "HR";
  /* Only the open round has anything to do: the server's `can` is about the review's current round. */
  const mayDecide =
    isHr && rounds.can !== null && rounds.openRoundId === round.id;
  const can = mayDecide ? rounds.can : null;
  const decision =
    round.decision !== null ? (
      <Decision round={round} reader={reader} first={first} />
    ) : null;

  /* Who sent it, and whether the person saw the manager's rating: HR's facts. */
  const facts = !isHr
    ? []
    : [
        round.sentAt !== null
          ? `Sent ${dayOf(round.sentAt)}${round.sentByName ? ` by ${round.sentByName}` : ""}`
          : null,
        round.showRating === true && round.rating !== null
          ? `${first} saw the manager's rating, ${names.ratingWords(round.rating) ?? ""}`
          : `${first} did not see the manager's rating`,
      ].filter((fact): fact is string => fact !== null);

  return (
    <LedgerSection
      title={`Request ${String(round.number)}`}
      action={
        <StatusLine tone={round.open ? "waiting" : "quiet"}>
          {round.statusLabel}
        </StatusLine>
      }
    >
      <div className="flex max-w-prose flex-col gap-5 border-t border-line pt-4">
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-muted">
          {facts.map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
          <span>Reference {round.reference}</span>
        </p>

        {isHr && round.note !== null && (
          <Block label={`Your note to ${first}`}>{round.note}</Block>
        )}

        {isHr && round.holdSentence !== null && (
          <p className="text-body-sm text-body">{round.holdSentence}</p>
        )}

        {/* The manager reads what HR said to them first, and the response it is about after it. */}
        {reader === "MANAGER" && decision}

        {round.response !== null && (
          <Block
            label={`${isHr ? `${first}'s` : "Their"} response${
              round.response.respondedAt
                ? ` · ${dayOf(round.response.respondedAt)}`
                : ""
            }`}
          >
            {round.response.comment ??
              (isHr ? `${first} wrote no comment.` : "They wrote no comment.")}
          </Block>
        )}
        {round.files.length > 0 && (
          <RoundFileList roundId={round.id} files={round.files} />
        )}

        {reader !== "MANAGER" && decision}

        {can !== null && (
          <Actions
            roundId={round.id}
            subjectName={names.subjectName}
            can={can}
            answered={round.response !== null}
            ratingLabelNow={ratingLabelNow}
            sendBlockedBy={rounds.sendBlockedBy}
            onChanged={onChanged}
          />
        )}
      </div>
    </LedgerSection>
  );
}

function Block({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-meta font-medium text-muted">{label}</h3>
      <p className="text-body-md leading-relaxed whitespace-pre-line text-ink">
        {children}
      </p>
    </section>
  );
}

/** What HR decided, for HR, and what HR said to the manager, for the manager. */
function Decision({
  round,
  reader,
  first,
}: {
  round: ApiRound;
  reader: ApiReviewRounds["reader"];
  first: string;
}) {
  const decision = round.decision;
  if (decision === null) return null;
  const when = decision.at ? ` on ${dayOf(decision.at)}` : "";

  if (reader === "MANAGER") {
    return (
      <>
        <p className="text-body-sm text-muted">
          HR returned this to you{when}.
        </p>
        {decision.note !== null && (
          <Block label="HR's note to you">{decision.note}</Block>
        )}
      </>
    );
  }

  return (
    <>
      <p className="text-body-sm text-muted">
        {round.statusLabel}
        {decision.byName ? ` by ${decision.byName}` : ""}
        {when}.
        {decision.managerSeesResponse === true &&
          ` The manager was shown ${first}'s response and files.`}
        {decision.managerSeesResponse === false &&
          ` The manager was not shown ${first}'s response.`}
      </p>
      {decision.note !== null && (
        <Block
          label={
            round.status === "FORWARDED" ? "Your note to the manager" : "Why"
          }
        >
          {decision.note}
        </Block>
      )}
    </>
  );
}

/** What HR may do next with the open round: exactly what the server says. */
function Actions({
  roundId,
  subjectName,
  can,
  answered,
  ratingLabelNow,
  sendBlockedBy,
  onChanged,
}: {
  roundId: string;
  subjectName: string;
  can: NonNullable<ApiReviewRounds["can"]>;
  answered: boolean;
  ratingLabelNow: string | null;
  sendBlockedBy: string | null;
  onChanged: () => void;
}) {
  const actions = useRoundActions();
  const first = subjectName.split(" ")[0] ?? subjectName;
  const [dialog, setDialog] = useState<"forward" | "again" | "close" | null>(
    null,
  );

  /** Runs a write, and resolves to the server's sentence when it was refused. */
  async function run<T>(write: () => Promise<T>): Promise<string | null> {
    try {
      await write();
    } catch (error) {
      return actionMessage(error, "that request");
    }
    onChanged();
    return null;
  }

  if (!can.forward && !can.sendAgain && !can.close) return null;

  const others = [
    {
      label: `Send to ${first} again`,
      available: can.sendAgain,
      onSelect: () => setDialog("again"),
    },
    {
      label: "Close this request",
      available: can.close,
      onSelect: () => setDialog("close"),
    },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {can.forward && (
          <Button variant="accent" onClick={() => setDialog("forward")}>
            Forward to the manager
          </Button>
        )}
        {can.forward ? (
          <RowActions label="More for this request" items={others} />
        ) : (
          others
            .filter((one) => one.available)
            .map((one) => (
              <Button
                key={one.label}
                variant="outline"
                onClick={() => one.onSelect?.()}
              >
                {one.label}
              </Button>
            ))
        )}
      </div>
      {!can.sendAgain && answered && sendBlockedBy !== null && (
        <p className="text-body-sm text-muted">{sendBlockedBy}</p>
      )}

      <ForwardRoundDialog
        open={dialog === "forward"}
        onClose={() => setDialog(null)}
        subjectName={subjectName}
        onForward={(body) => run(() => actions.forward(roundId, body))}
      />
      <SendRoundDialog
        open={dialog === "again"}
        onClose={() => setDialog(null)}
        subjectName={subjectName}
        ratingLabel={ratingLabelNow}
        again
        onSend={(body) => run(() => actions.sendAgain(roundId, body))}
      />
      <CloseRoundDialog
        open={dialog === "close"}
        onClose={() => setDialog(null)}
        subjectName={subjectName}
        answered={answered}
        onCloseRound={(note) => run(() => actions.close(roundId, note))}
      />
    </>
  );
}

/**
 * Sending the appraisal to the person for the first time: the dialog that asks
 * for the note and the two choices. The caller offers it only where the server
 * says HR may send (`rounds.can.send`).
 */
export function SendToEmployee({
  open,
  onClose,
  reviewId,
  subjectName,
  ratingLabel,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  reviewId: string;
  subjectName: string;
  ratingLabel: string | null;
  onSent: () => void;
}) {
  const actions = useRoundActions();
  return (
    <SendRoundDialog
      open={open}
      onClose={onClose}
      subjectName={subjectName}
      ratingLabel={ratingLabel}
      onSend={async (body) => {
        try {
          await actions.send(reviewId, body);
        } catch (error) {
          return actionMessage(error, "that request");
        }
        onSent();
        return null;
      }}
    />
  );
}
