"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import {
  Button,
  RowActions,
  StatusLine,
  type RowActionItem,
} from "@/components/ui";
import { QueryOriginLine } from "@/components/queries/linked-query";
import { cn } from "@/lib/cn";
import {
  CATEGORY_LABEL,
  type ApiDocument,
  type ApiDocumentRequest,
} from "@/lib/api/documents";
import { dueLabel } from "@/lib/store/documents";
import { documentFile, saveDocument } from "@/lib/api/uploads";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";

/**
 * The two rows every documents screen is built from.
 *
 * One for a document on file, one for a request nobody has answered. Written
 * once and shared by the HR register, the per-person drawer and the employee's
 * own screen, so a document cannot look like one thing to HR and another to the
 * person it belongs to.
 *
 * Each takes its buttons as a prop rather than deciding them, because who is
 * looking changes what can be done — HR can drop a request, the employee
 * cannot — and that decision belongs to the screen with the permission check
 * in it.
 */

/** Where a request has got to: a dot and a word. */
export function RequestStatus({ request }: { request: ApiDocumentRequest }) {
  if (request.status === "FULFILLED") {
    return <StatusLine tone="good">Received</StatusLine>;
  }
  if (request.status === "WAIVED") {
    return <StatusLine tone="quiet">Dropped</StatusLine>;
  }
  return (
    <StatusLine
      tone={
        request.overdue || (request.daysLeft !== null && request.daysLeft <= 7)
          ? "waiting"
          : "quiet"
      }
    >
      {dueLabel(request.daysLeft)}
    </StatusLine>
  );
}

/* -------------------------------------------------------------------------- */

export function RequestRow({
  request,
  /** Staff screens only: a link back to the query it was asked under. Never on the person's own. */
  showQuery = false,
  actions,
}: {
  request: ApiDocumentRequest;
  showQuery?: boolean;
  actions?: React.ReactNode;
}) {
  const timeZone = useOrgTimezone();
  const secondary = [
    request.status === "WAIVED" && request.waivedReason
      ? `Dropped: ${request.waivedReason}`
      : null,
    request.status === "FULFILLED" && request.fulfilledAt
      ? `Received ${formatDateShort(request.fulfilledAt, timeZone)}`
      : null,
    request.status === "OPEN" ? request.reason : null,
    request.status === "OPEN" && request.requestedByName
      ? `Asked by ${request.requestedByName}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-body-sm font-medium text-ink">
          {request.name}
          <RequestStatus request={request} />
        </p>
        {secondary && (
          <p className="mt-0.5 text-body-sm text-muted">{secondary}</p>
        )}
        {showQuery && (
          <QueryOriginLine
            queryId={request.queryId}
            className="mt-0.5 text-meta text-muted"
          />
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </li>
  );
}

/* -------------------------------------------------------------------------- */

export function DocumentRow({
  document,
  menu = [],
}: {
  document: ApiDocument;
  /** What this reader may do with it, beside opening it. */
  menu?: RowActionItem[];
}) {
  const timeZone = useOrgTimezone();

  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-3 py-3",
        document.archived && "opacity-60",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-medium text-ink">{document.name}</p>
        <p className="mt-0.5 text-body-sm text-muted">
          {[
            CATEGORY_LABEL[document.category],
            `added ${formatDateShort(document.uploadedAt, timeZone)}`,
            document.verified ? "checked" : null,
            document.archived ? "past" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <OpenDocument
          id={document.id}
          name={document.name}
          hasFile={document.hasFile}
        />
        <RowActions label={`More for ${document.name}`} items={menu} />
      </div>
    </li>
  );
}

/**
 * Open one document.
 *
 * Nothing happens until the press, for two reasons that both still hold: a
 * presigned URL is a bearer token for that file and expires in minutes, so one
 * issued when a list rendered would be dead before anybody scrolled to it — and
 * every read is **audited** on the API, so a page of twenty documents would
 * otherwise write twenty download entries for a page nobody read.
 *
 * ## Two kinds of file
 *
 * A document held in the database is fetched **with the caller's token** and
 * handed to the browser as a download. There is no link to open, and
 * deliberately no signed one: a credential-free URL to somebody's passport is
 * forwardable to anybody. One in a bucket still opens its presigned URL.
 * `source` on the API's answer says which, so this does not guess.
 *
 * When there is nothing behind the row the API says so in its own sentence, and
 * that is shown rather than a dead link.
 */
function OpenDocument({
  id,
  name,
  hasFile,
}: {
  id: string;
  name: string;
  hasFile: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setNote(null);
          /* `hasFile` short-circuits the round trip for a row that has no file
             — the answer is already known, and asking would write an audit
             entry for a download that cannot happen. */
          const open = hasFile
            ? saveDocument(id, name)
            : documentFile(id).then((access) => {
                if (access.source === "inline") return saveDocument(id, name);
                if (access.url) {
                  /* `noopener` because the target is somebody else's origin. */
                  window.open(access.url, "_blank", "noopener,noreferrer");
                  return;
                }
                setNote(access.note ?? "There is nothing to open.");
              });

          void open
            .catch((error: unknown) =>
              setNote(
                error instanceof Error
                  ? error.message
                  : "The file could not be opened.",
              ),
            )
            .finally(() => setBusy(false));
        }}
      >
        <Download aria-hidden="true" className="size-3.5" />
        {busy ? "Opening…" : hasFile ? "Download" : "Open"}
      </Button>
      {note && (
        <span className="text-meta text-muted" role="status">
          {note}
        </span>
      )}
    </div>
  );
}
