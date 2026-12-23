"use client";

import {
  QUERY_CHANGES_NOTHING,
  SERVED_HOW_LABEL,
  type ApiQueryDetail,
} from "@/lib/api/queries";
import { useOrgTimezone } from "@/lib/store/session";
import { dayLabel } from "@/lib/store/conduct";
import { formatDateTime } from "@/lib/time";
import { QueryFiles } from "./query-files";

/**
 * The letter as it was issued, read only, laid out as a letter.
 *
 * Typed text is shown as typed (line breaks kept) and **never turned into links**. A letter about
 * somebody's conduct is not a place for a clickable address somebody pasted in, and what was
 * written is what is on the record.
 *
 * Every field is shown only if the server sent it: a rule relied on that was left empty draws no
 * row, never a row reading "None". The reply-by time is the **current** one, and an extension is
 * listed with its reason beside the original, so a reader sees both.
 */
export function LetterView({
  detail,
  refresh,
}: {
  detail: ApiQueryDetail;
  refresh: () => Promise<void>;
}) {
  const timeZone = useOrgTimezone();
  const letterFiles = detail.files.filter((file) => file.role === "LETTER");
  const served = detail.served;
  const told =
    served.how === "IN_PRODUCT" && !served.nobodyToldInProduct
      ? null
      : "Nobody was told in ApproveHR.";
  const from = [
    detail.issuedBy ? `Issued by ${detail.issuedBy}` : null,
    detail.issuedAt ? formatDateTime(detail.issuedAt, timeZone) : null,
  ].filter(Boolean);

  return (
    <section
      aria-labelledby="letter-subject"
      className="flex max-w-prose flex-col gap-6"
    >
      <div>
        <h2 id="letter-subject" className="text-h4 text-ink">
          {detail.subjectLine}
        </h2>
        {from.length > 0 && (
          <p className="mt-1 text-body-sm text-muted">{from.join(" · ")}</p>
        )}
      </div>

      {detail.whatHappened && (
        <Block label="What happened">
          <Typed>{detail.whatHappened}</Typed>
          {detail.incidentOn && (
            <p className="mt-1 text-body-sm text-muted">
              {detail.incidentUntil
                ? `From ${dayLabel(detail.incidentOn)} to ${dayLabel(detail.incidentUntil)}`
                : `On ${dayLabel(detail.incidentOn)}`}
            </p>
          )}
        </Block>
      )}

      {detail.rulesRelied && (
        <Block label="Rules or policies relied on">
          <Typed>{detail.rulesRelied}</Typed>
        </Block>
      )}

      {detail.question && (
        <Block label="The question">
          <Typed>{detail.question}</Typed>
        </Block>
      )}

      {detail.replyBy && (
        <Block label="Reply by">
          <p className="text-body-md font-semibold text-ink">
            {formatDateTime(detail.replyBy, timeZone)}
          </p>
          {detail.extensions.map((extension) => (
            <p
              key={extension.createdAt + extension.newReplyBy}
              className="text-body-sm text-muted"
            >
              The reply-by time was moved from{" "}
              {formatDateTime(extension.previousReplyBy, timeZone)} to{" "}
              {formatDateTime(extension.newReplyBy, timeZone)}
              {extension.reason ? `: ${extension.reason}` : "."}
            </p>
          ))}
        </Block>
      )}

      {letterFiles.length > 0 && (
        <Block label="Attached to the letter">
          <QueryFiles
            queryId={detail.id}
            role="LETTER"
            files={letterFiles}
            canAdd={false}
            canRemove={false}
            onChanged={refresh}
          />
        </Block>
      )}

      {served.how && (
        <div className="flex flex-col gap-0.5 text-body-sm text-muted">
          <p>Delivered: {SERVED_HOW_LABEL[served.how]}</p>
          {served.how === "IN_PERSON" && served.at && (
            <p>
              Handed over {formatDateTime(served.at, timeZone)}
              {served.handedByName ? ` by ${served.handedByName}` : ""}
              {served.witnessName ? `, witnessed by ${served.witnessName}` : ""}
            </p>
          )}
          {served.refusedToReceive && (
            <p>Recorded: they refused to receive it when it was handed over.</p>
          )}
          {served.note && <p>{served.note}</p>}
          {told && <p>{told}</p>}
        </div>
      )}

      <p className="text-body-sm text-muted">{QUERY_CHANGES_NOTHING}</p>
    </section>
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
    <div className="flex flex-col gap-1">
      <p className="text-body-sm font-semibold text-ink">{label}</p>
      {children}
    </div>
  );
}

export function Typed({ children }: { children: string }) {
  return (
    <p className="max-w-prose whitespace-pre-line break-words text-body-md text-body">
      {children}
    </p>
  );
}
