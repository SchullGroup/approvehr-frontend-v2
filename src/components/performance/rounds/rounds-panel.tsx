"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  useToast,
} from "@/components/ui";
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
    <div className="flex flex-col gap-5">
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

  return (
    <Card>
      <CardHeader
        title={`Round ${String(round.number)}`}
        description={round.reference}
        action={
          <Badge tone={round.open ? "warning" : "neutral"} size="sm">
            {round.statusLabel}
          </Badge>
        }
      />
      <CardBody className="flex flex-col gap-4">
        {isHr && round.sentAt !== null && (
          <p className="text-body-sm text-muted">
            {round.sentByName ? `Sent by ${round.sentByName}` : "Sent"} on{" "}
            {dayOf(round.sentAt)}
          </p>
        )}

        {isHr && round.note !== null && (
          <Block label={`Your note to ${first}`}>{round.note}</Block>
        )}

        {isHr && (
          <p className="text-body-sm text-muted">
            {round.showRating === true && round.rating !== null
              ? `${first} was shown the manager's rating: ${names.ratingWords(round.rating) ?? ""}.`
              : `${first} was not shown the manager's rating.`}
          </p>
        )}

        {isHr && round.holdSentence !== null && (
          <p className="text-body-sm text-body">{round.holdSentence}</p>
        )}

        {isHr &&
          round.response === null &&
          round.status === "WITH_EMPLOYEE" && (
            <p className="text-body-sm text-muted">
              Waiting for {first}&apos;s response.
            </p>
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
      </CardBody>
    </Card>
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
      <h4 className="text-meta font-medium text-muted">{label}</h4>
      <p className="border-l-2 border-line-strong pl-3 text-body-sm leading-relaxed whitespace-pre-line text-ink">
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
  const toast = useToast();
  const first = subjectName.split(" ")[0] ?? subjectName;
  const [dialog, setDialog] = useState<"forward" | "again" | "close" | null>(
    null,
  );

  /** Runs a write, and resolves to the server's sentence when it was refused. */
  async function run<T>(
    write: () => Promise<T>,
    success: { title: string; detail?: string },
  ): Promise<string | null> {
    try {
      await write();
    } catch (error) {
      return actionMessage(error, "that request");
    }
    toast.push({ tone: "success", ...success });
    onChanged();
    return null;
  }

  if (!can.forward && !can.sendAgain && !can.close) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {can.forward && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setDialog("forward")}
          >
            Forward to the manager
          </Button>
        )}
        {can.sendAgain && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setDialog("again")}
          >
            Send to {first} again
          </Button>
        )}
        {can.close && (
          <Button variant="ghost" size="sm" onClick={() => setDialog("close")}>
            Close this request
          </Button>
        )}
      </div>
      {!can.sendAgain && answered && sendBlockedBy !== null && (
        <p className="text-body-sm text-muted">{sendBlockedBy}</p>
      )}

      <ForwardRoundDialog
        open={dialog === "forward"}
        onClose={() => setDialog(null)}
        subjectName={subjectName}
        onForward={(body) =>
          run(() => actions.forward(roundId, body), {
            title: "Forwarded to the manager",
            detail: "They are told it is waiting.",
          })
        }
      />
      <SendRoundDialog
        open={dialog === "again"}
        onClose={() => setDialog(null)}
        subjectName={subjectName}
        ratingLabel={ratingLabelNow}
        again
        onSend={(body) =>
          run(() => actions.sendAgain(roundId, body), {
            title: `Sent to ${first} again`,
            detail: `${first} is told. The manager is not.`,
          })
        }
      />
      <CloseRoundDialog
        open={dialog === "close"}
        onClose={() => setDialog(null)}
        subjectName={subjectName}
        answered={answered}
        onCloseRound={(note) =>
          run(() => actions.close(roundId, note), { title: "Request closed" })
        }
      />
    </>
  );
}

/**
 * The button on the review's header that sends it to the person for the first time, with the dialog
 * that asks for the note and the two choices. Drawn only where the server says HR may send
 * (`rounds.can.send`): a button whose only outcome is a refusal is not offered.
 */
export function SendToEmployeeButton({
  reviewId,
  subjectName,
  ratingLabel,
  onSent,
}: {
  reviewId: string;
  subjectName: string;
  ratingLabel: string | null;
  onSent: () => void;
}) {
  const actions = useRoundActions();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const first = subjectName.split(" ")[0] ?? subjectName;

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Send to employee
      </Button>
      <SendRoundDialog
        open={open}
        onClose={() => setOpen(false)}
        subjectName={subjectName}
        ratingLabel={ratingLabel}
        onSend={async (body) => {
          try {
            await actions.send(reviewId, body);
          } catch (error) {
            return actionMessage(error, "that request");
          }
          toast.push({
            tone: "success",
            title: `Sent to ${first}`,
            detail: `${first} is told. The manager is not.`,
          });
          onSent();
          return null;
        }}
      />
    </>
  );
}
