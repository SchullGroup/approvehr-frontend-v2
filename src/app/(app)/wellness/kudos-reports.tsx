"use client";

import { useState } from "react";
import { Button, LoadState, Modal } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type { ApiKudosReport, KudosReportAction } from "@/lib/api/wellness";
import type { PagedList } from "@/lib/store/paged-list";
import { useOrgTimezone } from "@/lib/store/session";
import { useKudosReports, useWellnessActions } from "@/lib/store/wellness";
import { formatDateShort } from "@/lib/time";
import { refusalText } from "../settings/setting-rows";

/**
 * Reports of kudos, for the people who manage company settings.
 *
 * ## Who sees this is two answers, not one
 *
 * It is drawn only when the person holds `MANAGE_SETTINGS` (`RecognitionScreen`
 * does not draw this at all otherwise, so nobody else asks) and the API answered
 * the list. An answer of "not yours" or "no such route" leaves nothing here.
 *
 * ## One line, then one at a time
 *
 * While a report is open there is a quiet line over the list with one button.
 * It opens the reports one after another; when the last is answered the line
 * goes. With none open there is nothing.
 *
 * ## It is the one place a private kudos is read by somebody else
 *
 * A report carries the words, the giver, the recipient and the reporter's name,
 * because an administrator cannot weigh a report without them. That is a choice
 * the reporter made in a dialog that said so, and it is written in the privacy
 * policy; it is not a way to browse kudos. Only open reports are listed, and
 * only the ones somebody sent.
 *
 * ## The tone is level
 *
 * Recognition is warm everywhere else. A report is somebody saying a thing was
 * not right, so this is plain: no mascot, no colour, no urgency, and the two
 * answers are named for what they do.
 */

export function ReportedKudos({
  onRemoved,
}: {
  /** A kudos was taken down: the list underneath drops it. */
  onRemoved: (recognitionId: string) => void;
}) {
  const list = useKudosReports(true);
  const [open, setOpen] = useState(false);

  const status = list.error?.status;
  /* While it is still being asked there is nothing to draw yet. */
  const waiting = list.total ?? list.rows.length;
  const failed = list.error !== null && status !== 403 && status !== 404;

  return (
    <>
      {failed ? (
        <Line
          text="The reported kudos did not load"
          button="Try again"
          onPress={list.reload}
        />
      ) : (
        !list.error &&
        waiting > 0 && (
          <Line
            text={
              waiting === 1
                ? "1 kudos has been reported"
                : `${String(waiting)} kudos have been reported`
            }
            button="Review"
            onPress={() => setOpen(true)}
          />
        )
      )}
      {open && (
        <ReviewDialog
          list={list}
          onRemoved={onRemoved}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Line({
  text,
  button,
  onPress,
}: {
  text: string;
  button: string;
  onPress: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-body-sm text-muted">
      <span>{text}</span>
      <Button size="sm" variant="outline" onClick={onPress}>
        {button}
      </Button>
    </div>
  );
}

const LEAVE =
  "Leave it and the kudos stays as it is, hidden only from the person who reported it.";
const REMOVE =
  "Remove it and it is deleted for everybody, the two people it was between included. It cannot be brought back.";
const EITHER = "Either way this report is closed.";

function ReviewDialog({
  list,
  onRemoved,
  onClose,
}: {
  list: PagedList<ApiKudosReport>;
  onRemoved: (recognitionId: string) => void;
  onClose: () => void;
}) {
  const actions = useWellnessActions();
  /* The ones put off for later go to the back of the line, not away. */
  const [later, setLater] = useState<readonly string[]>([]);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState<KudosReportAction | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const queue = [
    ...list.rows.filter((row) => !later.includes(row.id)),
    ...later.flatMap((id) => list.rows.filter((row) => row.id === id)),
  ];
  const report = queue[0];
  const left = list.total ?? queue.length;

  const resolve = async (target: ApiKudosReport, action: KudosReportAction) => {
    setBusy(action);
    setRefused(null);
    try {
      await actions.resolveKudosReport(target.id, action);
      if (action === "REMOVE") onRemoved(target.recognition.id);
      list.remove(target.id);
      /* Another report of the same kudos has no words left to show. */
      const again = queue.some(
        (row) =>
          row.id !== target.id && row.recognition.id === target.recognition.id,
      );
      if (action === "REMOVE" && again) list.reload();
      setRemoving(false);
      if (queue.length === 1) {
        if (list.hasMore) list.reload();
        else onClose();
      }
    } catch (error) {
      /* A 404 here is most likely another administrator getting there first,
         because the list that brought us here answered a moment ago. A 409 is
         the same thing the other way round: they decided it differently. Either
         way the list is stale, so it is asked again. */
      const status = error instanceof ApiError ? error.status : null;
      setRemoving(false);
      if (status === 404 || status === 409) list.reload();
      setRefused(
        status === 404
          ? "That report is not there any more. Somebody may have dealt with it already."
          : refusalText(error),
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={removing ? "Remove this kudos?" : "Reported kudos"}
      footer={
        <>
          {refused && (
            <p
              role="alert"
              className="mr-auto min-w-48 flex-1 text-body-sm text-ink"
            >
              {refused}
            </p>
          )}
          {!report ? (
            <Button variant="accent" onClick={onClose}>
              Done
            </Button>
          ) : removing ? (
            <>
              <Button
                variant="ghost"
                disabled={busy !== null}
                onClick={() => setRemoving(false)}
              >
                Go back
              </Button>
              <Button
                variant="danger"
                loading={busy === "REMOVE"}
                onClick={() => void resolve(report, "REMOVE")}
              >
                Remove kudos
              </Button>
            </>
          ) : (
            <>
              {queue.length > 1 && (
                <Button
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => {
                    setRefused(null);
                    setLater((ids) => [
                      ...ids.filter((id) => id !== report.id),
                      report.id,
                    ]);
                  }}
                >
                  Later
                </Button>
              )}
              {!report.recognition.removed && (
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => {
                    setRefused(null);
                    setRemoving(true);
                  }}
                >
                  Remove it
                </Button>
              )}
              <Button
                variant="accent"
                loading={busy === "DISMISS"}
                onClick={() => void resolve(report, "DISMISS")}
              >
                {report.recognition.removed ? "Close report" : "Leave it"}
              </Button>
            </>
          )}
        </>
      }
    >
      <LoadState
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        hasData={report !== undefined}
        subject="the reports"
        skeleton="detail"
      >
        {!report ? (
          <p className="text-body-sm text-body">No open reports.</p>
        ) : (
          <div className="flex flex-col gap-5">
            {left > 1 && (
              <p className="text-meta text-muted">{left} still to look at</p>
            )}
            <ReportBody report={report} />
            {report.recognition.removed ? null : removing ? (
              <p className="text-body-sm text-body">{REMOVE}</p>
            ) : (
              <p className="text-body-sm text-muted">
                {LEAVE} {REMOVE} {EITHER}
              </p>
            )}
          </div>
        )}
      </LoadState>
    </Modal>
  );
}

function ReportBody({ report }: { report: ApiKudosReport }) {
  const timeZone = useOrgTimezone();
  const { recognition } = report;
  return (
    <div className="flex flex-col gap-4">
      {recognition.removed ? (
        <p className="text-body-sm text-ink">
          This kudos was already removed, so its words and names are no longer
          kept.
        </p>
      ) : (
        <blockquote className="border-l-2 border-line-strong pl-4">
          <p className="text-meta text-muted">
            {recognition.giver?.name} thanked {recognition.recipient?.name}
            {recognition.createdAt !== null &&
              `, ${formatDateShort(recognition.createdAt, timeZone)}`}
          </p>
          <p className="mt-0.5 text-body-md whitespace-pre-line text-ink">
            {recognition.message}
          </p>
        </blockquote>
      )}
      <div className="text-body-sm text-body">
        <p>
          Reported by{" "}
          <span className="font-medium text-ink">{report.reporter.name}</span>{" "}
          on {formatDateShort(report.createdAt, timeZone)}
        </p>
        {report.reason && (
          <p className="mt-1 whitespace-pre-line">
            They wrote: <span className="text-ink">{report.reason}</span>
          </p>
        )}
      </div>
    </div>
  );
}
