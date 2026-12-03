"use client";

import { useState } from "react";
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  LoadState,
  Textarea,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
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
 * and the page says so before the press and shows what they sent after it. A file is uploaded as soon
 * as it is attached, so it is on the server before the response is sent, and only they can see it
 * until they send. At least a comment or a file is needed; a comment is never cut silently, and its
 * counter is the server's limit.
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

  if (unavailable) {
    return (
      <>
        <PageHeader
          breadcrumb={[{ href: "/performance", label: "Performance" }]}
          title="Appraisal request"
        />
        <PageBody>
          <EmptyState
            plain
            title={DEMO_ROUND_HEADING}
            description={DEMO_ROUND_REASON}
          />
        </PageBody>
      </>
    );
  }

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/performance", label: "Performance" }]}
        title="A request about your appraisal"
        {...(shown ? { subline: shown.period.cycleName } : {})}
      />
      <PageBody>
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
            <RoundBody key={shown.round.id} detail={shown} onChanged={reload} />
          )}
        </LoadState>
      </PageBody>
    </>
  );
}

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

  /* Not the person: HR and the author read this on the appraisal, which is where the page sends them. */
  if (detail.reader !== "EMPLOYEE") {
    return (
      <Card>
        <CardBody className="flex flex-col gap-3">
          <p className="text-body-sm text-body">
            This request is read on the appraisal it belongs to.
          </p>
          {round.reviewId !== null && (
            <div>
              <ButtonLink
                href={`/performance/reviews/${round.reviewId}`}
                variant="secondary"
                size="sm"
              >
                Open the appraisal
              </ButtonLink>
            </div>
          )}
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader
          title="From HR"
          description={`${round.reference}${round.sentAt ? ` · ${dayOf(round.sentAt)}` : ""}`}
        />
        <CardBody className="flex flex-col gap-3">
          {round.note !== null && (
            <p className="text-body-sm leading-relaxed whitespace-pre-line text-ink">
              {round.note}
            </p>
          )}
          {round.rating !== null && (
            <p className="text-body-sm text-muted">
              HR showed you the manager&apos;s rating:{" "}
              <span className="font-medium text-ink">
                {ratingWords(round.rating) ?? ""}
              </span>
              .
            </p>
          )}
        </CardBody>
      </Card>

      {detail.can.respond ? (
        <Respond detail={detail} onChanged={onChanged} />
      ) : (
        <Card>
          <CardHeader title="Your response" description={round.statusLabel} />
          <CardBody className="flex flex-col gap-3">
            {round.response !== null ? (
              <>
                <p className="text-meta text-muted">
                  Sent
                  {round.response.respondedAt
                    ? ` on ${dayOf(round.response.respondedAt)}`
                    : ""}
                  . It cannot be changed.
                </p>
                {round.response.comment !== null && (
                  <p className="border-l-2 border-line-strong pl-3 text-body-sm leading-relaxed whitespace-pre-line text-ink">
                    {round.response.comment}
                  </p>
                )}
                <RoundFileList roundId={round.id} files={round.files} />
              </>
            ) : (
              <p className="text-body-sm text-muted">
                You did not send a response, and nothing more is needed from
                you.
              </p>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}

/** The comment box, the files and the send, while the request is waiting on the person. */
function Respond({
  detail,
  onChanged,
}: {
  detail: ApiRoundDetail;
  onChanged: () => void;
}) {
  const { round, limits } = detail;
  const actions = useRoundActions();
  const toast = useToast();
  const [comment, setComment] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const typed = comment.trim();
  const tooLong = roundCommentProblem(comment, limits.commentMax);
  const hasSomething = typed.length > 0 || round.files.length > 0;

  async function send() {
    setBusy(true);
    setProblem(null);
    try {
      await actions.respond(round.id, typed.length > 0 ? typed : undefined);
      setAsking(false);
      toast.push({
        tone: "success",
        title: "Response sent",
        detail: "HR has it now. You cannot change it.",
      });
      onChanged();
    } catch (error) {
      setProblem(actionMessage(error, "your response"));
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader title="Your response" description={round.statusLabel} />
        <CardBody className="flex flex-col gap-5">
          <Field
            label="Your comment"
            help="Say what you would like HR to know. You can also attach files."
            {...(tooLong ? { error: tooLong } : {})}
          >
            <Textarea
              rows={6}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
          </Field>
          <p className="-mt-3 text-meta text-muted">
            {typed.length.toLocaleString("en-NG")} of{" "}
            {limits.commentMax.toLocaleString("en-NG")} characters
          </p>

          <RoundFileList
            roundId={round.id}
            files={round.files}
            canRemove={detail.can.removeFile}
            onChanged={onChanged}
          />
          {detail.can.addFile ? (
            <AttachRoundFile
              roundId={round.id}
              fileTypes={limits.types}
              maxBytes={limits.fileBytes}
              onAttached={onChanged}
            />
          ) : (
            <p className="text-body-sm text-muted">
              You can attach {String(limits.files)} files, and that is all of
              them.
            </p>
          )}

          {problem && (
            <p role="alert" className="text-body-sm text-danger-text">
              {problem}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={!hasSomething || tooLong !== null}
              onClick={() => setAsking(true)}
            >
              Send your response
            </Button>
            <span className="text-body-sm text-muted">
              Once you send it, it cannot be changed.
            </span>
          </div>
        </CardBody>
      </Card>

      <ConfirmDialog
        open={asking}
        onClose={() => {
          if (!busy) setAsking(false);
        }}
        title="Send your response?"
        body="It goes to HR, and you cannot change it after you send it."
        confirmLabel="Send it"
        loading={busy}
        onConfirm={() => void send()}
      />
    </>
  );
}
