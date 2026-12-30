"use client";

import { useState, type FormEvent } from "react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  Field,
  LoadState,
  Modal,
  SuccessMoment,
  Textarea,
} from "@/components/ui";
import {
  Fact,
  Facts,
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { NextOwed } from "@/components/performance/next-owed";
import {
  AttachRoundFile,
  RoundFileList,
} from "@/components/performance/rounds/round-files";
import { dayOf, ratingWordsFrom } from "@/lib/api/performance";
import {
  roundCommentProblem,
  type ApiRoundDetail,
} from "@/lib/api/review-rounds";
import { useRatingScale } from "@/lib/store/performance";
import {
  DEMO_ROUND_HEADING,
  DEMO_ROUND_REASON,
  useRoundActions,
  useRoundDetail,
} from "@/lib/store/review-rounds";
import { actionMessage } from "@/lib/use-action";

/**
 * A request from HR about a manager's appraisal, read and answered by the person it is about.
 *
 * ## What the person is shown
 *
 * HR's note, and the manager's rating only if HR chose to show it. Nothing else of the manager's
 * appraisal is on this page: not its answers, not its closing note, not whether the score is held and
 * not what HR will do next. The server sends the person only those fields, and this draws what arrived.
 *
 * ## One response, and it is frozen
 *
 * The person writes a comment, attaches up to two files and sends. After that it cannot be changed,
 * and the question before the last press says so; the page shows what they sent after it. A file is
 * uploaded as soon as it is chosen, so it is on the server before the response is sent, and only they
 * can see it until they send. At least a comment or a file is needed, and a comment is never cut
 * silently.
 *
 * ## The server decides what may be done
 *
 * `detail.can` says whether to offer the comment box, the file picker and a way to take a file off. A
 * refusal is the server's own sentence, shown with what was typed still there.
 */
export function RoundScreen({ roundId }: { roundId: string }) {
  const { detail, loading, error, reload, unavailable } =
    useRoundDetail(roundId);
  /* The last answer that loaded, shown while the next one is on its way: `reload` empties it, and a
     page that went to a skeleton under somebody typing would lose what they had written. */
  const [kept, setKept] = useState<ApiRoundDetail | null>(null);
  if (detail && detail !== kept) setKept(detail);
  const shown = detail ?? (loading && kept?.round.id === roundId ? kept : null);
  const mine = shown?.reader === "EMPLOYEE";

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
        title={
          unavailable ? "Appraisal request" : "HR asked about your appraisal"
        }
        {...(shown && !unavailable
          ? {
              subline: (
                <>
                  {mine && (
                    <StatusLine tone={toneOf(shown)}>
                      {shown.round.statusLabel}
                    </StatusLine>
                  )}
                  <span>{shown.period.cycleName}</span>
                  <span>{shown.round.reference}</span>
                </>
              ),
            }
          : {})}
      />
      <PageBody>
        {unavailable ? (
          <EmptyState
            plain
            title={DEMO_ROUND_HEADING}
            description={DEMO_ROUND_REASON}
          />
        ) : (
          <LoadState
            loading={loading && shown === null}
            error={shown === null ? error : null}
            subject="this request"
            missingMeans="record"
            onRetry={reload}
            skeleton="detail"
          >
            {shown === null ? (
              <p className="text-body-sm text-muted">
                This request could not be read here.
              </p>
            ) : (
              <RoundBody
                key={shown.round.id}
                detail={shown}
                onChanged={reload}
              />
            )}
          </LoadState>
        )}
      </PageBody>
    </>
  );
}

const toneOf = (detail: ApiRoundDetail): StatusTone =>
  detail.can.respond ? "waiting" : detail.round.open ? "moving" : "quiet";

function RoundBody({
  detail,
  onChanged,
}: {
  detail: ApiRoundDetail;
  onChanged: () => void;
}) {
  const { round } = detail;
  const { scale } = useRatingScale();
  const ratingWords = ratingWordsFrom(scale.levels);
  /* Kept up here because the form goes as soon as the answer is read back. */
  const [sent, setSent] = useState(false);

  /* Not the person: HR and the author read this on the appraisal, which is where the page sends them. */
  if (detail.reader !== "EMPLOYEE") {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-body-sm text-body">
          This request is read on the appraisal it belongs to.
        </p>
        {round.reviewId !== null && (
          <ButtonLink
            href={`/performance/reviews/${round.reviewId}`}
            variant="accent"
          >
            Open the appraisal
          </ButtonLink>
        )}
      </div>
    );
  }

  const rating = round.rating === null ? null : ratingWords(round.rating);
  return (
    <div className="flex max-w-2xl flex-col gap-10">
      <section aria-label="From HR" className="flex flex-col gap-4">
        {round.note !== null && (
          <p className="text-body-lg leading-relaxed whitespace-pre-line text-ink">
            {round.note}
          </p>
        )}
        <p className="text-body-sm text-muted">
          From HR{round.sentAt ? `, ${dayOf(round.sentAt)}` : ""}
        </p>
        {rating && (
          <Facts>
            <Fact label="Your manager's rating">{rating}</Fact>
          </Facts>
        )}
      </section>

      {detail.can.respond ? (
        <Respond
          detail={detail}
          onChanged={onChanged}
          onSent={() => {
            setSent(true);
            onChanged();
          }}
        />
      ) : (
        <LedgerSection title="Your response">
          {round.response !== null ? (
            <div className="flex flex-col gap-4">
              {round.response.comment !== null && (
                <p className="text-body-sm leading-relaxed whitespace-pre-line text-ink">
                  {round.response.comment}
                </p>
              )}
              <RoundFileList roundId={round.id} files={round.files} />
              {round.response.respondedAt && (
                <p className="text-body-sm text-muted">
                  Sent {dayOf(round.response.respondedAt)}
                </p>
              )}
            </div>
          ) : (
            <p className="text-body-sm text-muted">
              You did not send a response, and nothing more is needed from you.
            </p>
          )}
        </LedgerSection>
      )}

      <Modal
        open={sent}
        onClose={() => setSent(false)}
        title={detail.period.cycleName}
        size="sm"
      >
        <SuccessMoment
          headingLevel={3}
          align="center"
          focusHeading
          title="Sent to HR"
          actions={<NextOwed onClose={() => setSent(false)} />}
        />
      </Modal>
    </div>
  );
}

/** The comment box, the files and the send, while the request is waiting on the person. */
function Respond({
  detail,
  onChanged,
  onSent,
}: {
  detail: ApiRoundDetail;
  onChanged: () => void;
  onSent: () => void;
}) {
  const { round, limits } = detail;
  const actions = useRoundActions();
  const [comment, setComment] = useState("");
  const [asking, setAsking] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const typed = comment.trim();
  const hasSomething = typed.length > 0 || round.files.length > 0;
  const wrong =
    roundCommentProblem(comment, limits.commentMax) ??
    (pressed && !hasSomething ? "Write a comment or attach a file." : null);

  function ask(event: FormEvent) {
    event.preventDefault();
    setPressed(true);
    setProblem(null);
    if (hasSomething && !roundCommentProblem(comment, limits.commentMax)) {
      setAsking(true);
    }
  }

  async function send() {
    setBusy(true);
    try {
      await actions.respond(round.id, typed.length > 0 ? typed : undefined);
      onSent();
    } catch (error) {
      setProblem(actionMessage(error, "your response"));
    } finally {
      setAsking(false);
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={ask} className="flex flex-col gap-6">
      <Field label="Your response" {...(wrong ? { error: wrong } : {})}>
        <Textarea
          rows={6}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </Field>

      <RoundFileList
        roundId={round.id}
        files={round.files}
        canRemove={detail.can.removeFile}
        onChanged={onChanged}
      />
      {detail.can.addFile && (
        <AttachRoundFile
          roundId={round.id}
          fileTypes={limits.types}
          maxBytes={limits.fileBytes}
          onAttached={onChanged}
        />
      )}

      {problem && (
        <p role="alert" className="text-body-sm text-ink">
          {problem}
        </p>
      )}
      <div>
        <Button type="submit" variant="accent" className="max-sm:w-full">
          Send to HR
        </Button>
      </div>

      <ConfirmDialog
        open={asking}
        onClose={() => {
          if (!busy) setAsking(false);
        }}
        title="Send this to HR?"
        body="You cannot change it after you send it."
        confirmLabel="Send it"
        tone="primary"
        loading={busy}
        onConfirm={() => void send()}
      />
    </form>
  );
}
