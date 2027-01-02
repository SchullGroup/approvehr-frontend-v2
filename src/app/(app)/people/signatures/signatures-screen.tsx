"use client";

import { useState } from "react";
import { FileSignature, FileText, Send } from "lucide-react";
import {
  Button,
  Disclosure,
  Drawer,
  EmptyState,
  Fact,
  Facts,
  Field,
  Input,
  Modal,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
  Textarea,
  useToast,
  LoadState,
  rowClick,
  SentScene,
  SuccessDialog,
  type StatusTone,
} from "@/components/ui";
import { ExportButton } from "@/components/portal/export-button";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { SendDialog } from "./send-dialog";
import { SentDrawer } from "./sent-drawer";
import { ApiError } from "@/lib/api/client";
import {
  SIGNATURE_KIND,
  SIGNING_WORDING,
  STATUS_LABELS,
  fingerprintHalves,
  signaturesApi,
  type ApiSentDocument,
  type ApiSentToMany,
  type ApiSignature,
  type ApiSignatureStatus,
} from "@/lib/api/signatures";
import {
  useMySignatures,
  useSentDocuments,
  useSignatureMutations,
  useSignatures,
} from "@/lib/store/signatures";
import { useCan } from "@/lib/permissions";
import { useOrgTimezone } from "@/lib/store/session";
import {
  formatDateShort,
  formatDateTime,
  formatDay,
  todayIn,
} from "@/lib/time";

/**
 * Documents to sign, and documents sent for signature.
 *
 * ## The Sign button is rendered on `mine`, never on a permission
 *
 * `ApiSignature.mine` is the API's own answer to "is this the caller's to
 * sign", and it is the only thing that puts the button on screen. There is no
 * `useCan` here that could open it, because on the API there is no permission
 * that opens it either — an administrator holding the whole enum is refused,
 * and a signature somebody else applied is not a signature.
 *
 * ## The two roles, and why only one of them is a permission
 *
 * **Sending** needs `EDIT_RECORDS` — it puts a document in front of a named
 * member of staff over the company's name. **Signing** needs no permission and
 * cannot be granted one: the API refuses everybody but the named signer,
 * including an administrator holding the whole enum, because a signature
 * somebody else applied is not a signature.
 *
 * So the Send button is gated on a `useCan` and the Sign button never is.
 *
 * ## What was missing, and what it did to the module
 *
 * There was no way to send. `POST /signatures` was complete, `signaturesApi.send`
 * was written, `useSignatureMutations().send` was written, and **nothing called
 * it** — so nothing could ever be sent, so every tab here was permanently empty
 * for everybody. The feedback was the only thing it could have been: *"Why did
 * we add signatures? I can't find any flows for signature, it is just showing at
 * the side bar for both HR and Employee."* See `send-dialog.tsx`.
 *
 * ## The fingerprint is available, not ambient
 *
 * Somebody being asked to adopt a document needs to know it names the exact
 * bytes, so in the **Sign dialog** the fingerprint is prominent and unavoidable:
 * that is where the decision happens.
 *
 * On a **card in a list** it was two full-width monospace lines in every row —
 * so a queue of ten documents was twenty lines of hex, given more of the screen
 * than the ten titles. That is the reading of "the styling feels weird" that
 * held up: a verification detail with the visual weight of the subject. It is
 * behind a disclosure now, named, one press away, and still on the same screen.
 * `SIGNATURE_KIND` stays wherever a signature is explained.
 */

const DOT: Record<ApiSignatureStatus, StatusTone> = {
  PENDING: "waiting",
  SIGNED: "good",
  DECLINED: "quiet",
  CANCELLED: "quiet",
};

/** Where a document has got to. Also drawn on somebody's file, so the two agree. */
export function SignatureStatus({ record }: { record: ApiSignature }) {
  const late = overdueBy(record, useOrgTimezone());
  const words =
    late === null
      ? record.status === "PENDING" && record.dueDate
        ? `${STATUS_LABELS.PENDING}, due ${formatDay(record.dueDate)}`
        : STATUS_LABELS[record.status]
      : lateWords(late);
  if (late !== null && late > 0)
    return (
      <StatusLine tone="overdue" className="text-danger-text">
        {words}
      </StatusLine>
    );
  return <StatusLine tone={DOT[record.status]}>{words}</StatusLine>;
}

function lateWords(days: number): string {
  return days === 0
    ? "Due today"
    : `${String(days)} ${days === 1 ? "day" : "days"} overdue`;
}

/**
 * How many days late a pending document is, or null.
 *
 * Null for three different reasons and they all mean "do not say overdue":
 * there is no due date, it has not arrived, or the document is already settled.
 * A signed document with a due date in the past was not late — it was signed.
 *
 * Dates only, both sides. `dueDate` is a date with no time on it, so comparing
 * it against a timestamp makes a document due today read as overdue from one
 * minute past midnight, and the reader is looking at a calendar rather than a
 * clock.
 */
export function overdueBy(
  record: ApiSignature,
  timeZone: string,
): number | null {
  return daysLate(
    record.status === "PENDING" ? record.dueDate : null,
    timeZone,
  );
}

function daysLate(dueDate: string | null, timeZone: string): number | null {
  if (!dueDate) return null;
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  if (Number.isNaN(due)) return null;
  /* `dueDate` is a calendar fact, pinned to UTC midnight — not an instant,
     so it is never read through the company's zone. Only "today" is: the
     company's own calendar day, anchored at UTC midnight the same way, so
     the subtraction below stays a whole-day count either side. */
  const today = Date.parse(`${todayIn(timeZone)}T00:00:00Z`);
  const days = Math.round((today - due) / 86_400_000);
  return days >= 0 ? days : null;
}

export function SignaturesScreen() {
  const canManage = useCan("EDIT_RECORDS");
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const mine = useMySignatures();
  const all = useSignatures();
  const [signing, setSigning] = useState<ApiSignature | null>(null);
  const [sending, setSending] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const sent = useSentDocuments(canManage);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [reached, setReached] = useState<ApiSentToMany | null>(null);

  /* Whoever can send sees one row a document, not one a person: a Code of
     Conduct sent to sixty people is one thing that is 42 signatures along. */
  const grouped = tab === "all" && canManage;
  const read = grouped ? sent : tab === "mine" ? mine : all;
  const opened =
    [
      ...(mine.data ?? []),
      ...(all.data ?? []),
      ...(sent.data ?? []).flatMap((each) => each.only ?? []),
    ].find((record) => record.id === openId) ?? null;
  const openedDocument =
    sent.data?.find((each) => each.id === documentId) ?? null;
  const reload = () => {
    mine.reload();
    all.reload();
    sent.reload();
  };

  return (
    <>
      <PageHeader
        title="Signatures"
        action={
          /* Absent without the permission rather than present and refusing —
             the API answers a send from anybody else with a 422 naming
             `EDIT_RECORDS`, and a button whose only outcome is that refusal is
             a design failure two clicks earlier. */
          canManage ? (
            <Button size="sm" variant="accent" onClick={() => setSending(true)}>
              <Send aria-hidden="true" className="size-4" />
              Send for signature
            </Button>
          ) : undefined
        }
      />
      <PageBody className="flex flex-col gap-4">
        <Tabs
          items={[
            { id: "mine", label: "To sign" },
            { id: "all", label: canManage ? "Everything sent" : "All of mine" },
          ]}
          value={tab}
          onChange={(next) => setTab(next as "mine" | "all")}
        />
        {!read.available ? (
          <EmptyState
            plain
            icon={<FileSignature aria-hidden="true" />}
            title={read.refusal}
          />
        ) : read.error || read.loading || !read.data ? (
          /* The one loading and failure rule. This screen lists a whole
             module, so a 404 is the API not carrying it rather than a record
             somebody deleted — see `MissingMeans`. Exactly the case that made
             production look broken. */
          <LoadState
            loading={read.loading}
            error={read.error}
            subject="signatures"
            onRetry={read.reload}
            missingMeans="module"
            skeleton="list"
          >
            {null}
          </LoadState>
        ) : read.data.length === 0 ? (
          <EmptyState
            mood={tab === "mine" ? "caught-up" : "nothing"}
            icon={<FileSignature aria-hidden="true" />}
            title={
              tab === "mine"
                ? "Nothing to sign"
                : "Nothing has been sent for signature yet"
            }
            {...(tab === "all" && canManage
              ? {
                  description:
                    "Send somebody a contract, an offer letter or a policy.",
                }
              : {})}
          />
        ) : (
          <TableWrap>
            <THead>
              <TH>Document</TH>
              {tab === "all" && (
                <TH className="hidden md:table-cell">Who signs</TH>
              )}
              <TH className="hidden sm:table-cell">Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {grouped
                ? (sent.data ?? []).map((document) => {
                    const { only } = document;
                    return only ? (
                      <SignatureRow
                        key={document.id}
                        record={only}
                        showSigner
                        onOpen={() => setOpenId(only.id)}
                        onSign={() => setSigning(only)}
                      />
                    ) : (
                      <DocumentRow
                        key={document.id}
                        document={document}
                        onOpen={() => setDocumentId(document.id)}
                      />
                    );
                  })
                : ((tab === "mine" ? mine : all).data ?? []).map((record) => (
                    <SignatureRow
                      key={record.id}
                      record={record}
                      showSigner={tab === "all"}
                      onOpen={() => setOpenId(record.id)}
                      onSign={() => setSigning(record)}
                    />
                  ))}
            </TBody>
          </TableWrap>
        )}
      </PageBody>
      <SignatureDrawer
        record={opened}
        onClose={() => setOpenId(null)}
        onSign={(record) => {
          setOpenId(null);
          setSigning(record);
        }}
        onChanged={reload}
      />
      <SentDrawer
        document={openedDocument}
        onClose={() => setDocumentId(null)}
        onChanged={reload}
      />
      <SuccessDialog
        open={reached !== null}
        onClose={() => setReached(null)}
        scene={<SentScene />}
        title={reached ? `Sent to ${String(reached.sent)} people` : ""}
        line={reached ? sentLine(reached) : undefined}
        actions={
          <Button variant="accent" onClick={() => setReached(null)}>
            Done
          </Button>
        }
      />
      {signing && (
        <SignDialog
          /* Keyed so signing a different document remounts with fresh
             state — without it, a typed name could carry over and be
             submitted as the signature on the wrong document. */
          key={signing.id}
          record={signing}
          onClose={() => setSigning(null)}
          onDone={() => {
            setSigning(null);
            reload();
          }}
        />
      )}
      {/* No `{sending && (...)}` gate — `Modal` inside `SendDialog` decides
          visibility from its own `open` prop, so it stays mounted. */}
      <SendDialog
        open={sending}
        onClose={() => setSending(false)}
        onSent={(result) => {
          setSending(false);
          if (result.sent > 1) setReached(result);
          /* Both, and then the tab moves. What was just sent is not waiting
             on the sender, so leaving them on "Waiting on me" would answer a
             successful send with an empty screen. */
          reload();
          setTab("all");
        }}
      />
    </>
  );
}

/** What is worth knowing about who it did not reach, or nothing. */
function sentLine(sent: ApiSentToMany): string | undefined {
  const parts = [
    ...(sent.alreadyHad > 0
      ? [`${String(sent.alreadyHad)} already had it.`]
      : []),
    ...(sent.noSignIn > 0
      ? [
          `${String(sent.noSignIn)} ${sent.noSignIn === 1 ? "has" : "have"} no sign-in, so cannot sign yet.`,
        ]
      : []),
  ];
  return parts.length > 0 ? parts.join(" ") : undefined;
}

/** A document several people were sent: how many have signed, and whether it is late. */
function DocumentRow({
  document,
  onOpen,
}: {
  document: ApiSentDocument;
  onOpen: () => void;
}) {
  const timeZone = useOrgTimezone();
  const { progress } = document;
  const asked = progress.total - progress.cancelled;
  const late = daysLate(
    progress.waiting > 0 ? document.dueDate : null,
    timeZone,
  );
  const overdue = late !== null && late > 0;
  const status = (
    <StatusLine
      tone={
        asked === 0
          ? "quiet"
          : overdue
            ? "overdue"
            : progress.waiting > 0
              ? "waiting"
              : "good"
      }
      className={overdue ? "text-danger-text" : undefined}
    >
      {asked === 0
        ? STATUS_LABELS.CANCELLED
        : [
            `${String(progress.signed)} of ${String(asked)} signed`,
            late === null ? null : lateWords(late).toLowerCase(),
          ]
            .filter(Boolean)
            .join(", ")}
    </StatusLine>
  );
  return (
    <TR interactive onClick={rowClick(onOpen)}>
      <TDPrimary
        title={
          <button type="button" onClick={onOpen} className="text-left">
            {document.title}
          </button>
        }
        subtitle={<span className="sm:hidden">{status}</span>}
      />
      <TD className="hidden md:table-cell">{`${String(progress.total)} people`}</TD>
      <TD className="hidden whitespace-nowrap sm:table-cell">{status}</TD>
      <TD>{null}</TD>
    </TR>
  );
}

function SignatureRow({
  record,
  showSigner,
  onOpen,
  onSign,
}: {
  record: ApiSignature;
  showSigner: boolean;
  onOpen: () => void;
  onSign: () => void;
}) {
  return (
    <TR interactive onClick={rowClick(onOpen)}>
      <TDPrimary
        title={
          <button type="button" onClick={onOpen} className="text-left">
            {record.title}
          </button>
        }
        subtitle={
          <span className="sm:hidden">
            <SignatureStatus record={record} />
          </span>
        }
      />
      {showSigner && (
        <TD className="hidden md:table-cell">
          {record.mine ? "You" : record.signerName}
        </TD>
      )}
      <TD className="hidden whitespace-nowrap sm:table-cell">
        <SignatureStatus record={record} />
      </TD>
      <TD align="right">
        {/* The API's own answer to "is this yours", never a permission. */}
        {record.mine && record.status === "PENDING" ? (
          <Button size="sm" variant="outline" onClick={onSign}>
            Read and sign
          </Button>
        ) : null}
      </TD>
    </TR>
  );
}

/**
 * One document: what it is, where it has got to, and what can be done. The
 * fingerprint is named and one press away; the Sign dialog is where it is
 * unavoidable, because that is where the decision happens.
 */
function SignatureDrawer({
  record: live,
  onClose,
  onSign,
  onChanged,
}: {
  record: ApiSignature | null;
  onClose: () => void;
  onSign: (record: ApiSignature) => void;
  onChanged: () => void;
}) {
  /* Kept while the drawer slides away, when the parent has already let go. */
  const [record, setRecord] = useState(live);
  if (live && live !== record) setRecord(live);

  const mutations = useSignatureMutations();
  const toast = useToast();
  const timeZone = useOrgTimezone();
  const [busy, setBusy] = useState(false);

  if (!record) return null;
  const [first, second] = fingerprintHalves(record.documentSha256);
  const pending = record.status === "PENDING";

  const takeBack = async () => {
    setBusy(true);
    try {
      await mutations.cancel(record.id);
      toast.push({ tone: "success", title: `${record.title} taken back` });
      onClose();
      onChanged();
    } catch (error) {
      toast.push({
        tone: "danger",
        title:
          error instanceof ApiError ? error.message : "Could not take it back.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={live !== null}
      onClose={onClose}
      title={record.title}
      footer={
        pending ? (
          record.mine ? (
            <div className="flex w-full items-center justify-end gap-2">
              <DeclineButton
                record={record}
                onChanged={() => {
                  onClose();
                  onChanged();
                }}
              />
              <Button variant="accent" onClick={() => onSign(record)}>
                Sign it
              </Button>
            </div>
          ) : (
            <div className="flex w-full justify-end">
              <Button
                variant="outline"
                loading={busy}
                onClick={() => void takeBack()}
              >
                Take it back
              </Button>
            </div>
          )
        ) : undefined
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SignatureStatus record={record} />
          {/* Once it is signed, the copy worth keeping is the one that says so. */}
          {record.status === "SIGNED" ? (
            <ExportButton
              label="Download the signed copy"
              download={() =>
                signaturesApi.signedCopy(record.id, `signed-${record.title}`)
              }
            />
          ) : (
            <ReadDocumentButton record={record} label="Read the document" />
          )}
        </div>
        {record.message && (
          <p className="text-body-sm text-body">{record.message}</p>
        )}
        <Facts>
          <Fact label="Who signs">
            {record.mine ? "You" : record.signerName}
          </Fact>
          <Fact label="Sent">
            {formatDateShort(record.createdAt, timeZone)}
          </Fact>
          {record.dueDate && (
            <Fact label="Due">{formatDay(record.dueDate)}</Fact>
          )}
          {record.status === "SIGNED" && (
            <>
              <Fact label="Signed as">{record.signedName}</Fact>
              {record.signedAt && (
                <Fact label="Signed at">
                  {formatDateTime(record.signedAt, timeZone)}
                </Fact>
              )}
            </>
          )}
          {record.status === "DECLINED" && record.declineReason && (
            <Fact label="Why they declined">{record.declineReason}</Fact>
          )}
        </Facts>
        {/* The wording that person was actually shown, from the record. */}
        {record.status === "SIGNED" && record.agreedWording && (
          <p className="text-body-sm text-muted">{record.agreedWording}</p>
        )}
        <Disclosure title="Document fingerprint">
          <p className="font-mono text-meta text-body">{first}</p>
          <p className="font-mono text-meta text-body">{second}</p>
        </Disclosure>
      </div>
    </Drawer>
  );
}

function DeclineButton({
  record,
  onChanged,
}: {
  record: ApiSignature;
  onChanged: () => void;
}) {
  const mutations = useSignatureMutations();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Decline
      </Button>
      {/* No `{open && (...)}` wrapper around the `Modal` itself: that wrapping
          — right here, in the same component — is what unmounts the whole
          subtree the instant `open` goes false, before `Modal` can see the
          change and play its own exit animation. `Modal` decides whether to
          render from the real `open` prop below. */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Decline to sign"
        description="Whoever sent it sees your reason."
        footer={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              loading={busy}
              disabled={reason.trim() === ""}
              onClick={() => {
                void (async () => {
                  setBusy(true);
                  setFailure(null);
                  try {
                    await mutations.decline(record.id, reason);
                    toast.push({ tone: "success", title: "Declined" });
                    setOpen(false);
                    onChanged();
                  } catch (error) {
                    setFailure(
                      error instanceof ApiError
                        ? error.message
                        : "Something went wrong. Try again.",
                    );
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              Decline it
            </Button>
            <Button
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Why">
            <Textarea
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {failure && (
            <p role="alert" className="text-body-sm text-ink">
              {failure}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}

/**
 * Sign it.
 *
 * The wording above the box is the wording the API stores on the record, so the
 * certificate and this screen cannot describe the same act differently. The
 * name must be theirs — the API refuses anything else and the message names
 * what to type.
 */
function SignDialog({
  record,
  onClose,
  onDone,
}: {
  record: ApiSignature;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useSignatureMutations();
  const toast = useToast();
  const [typedName, setTypedName] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [first, second] = fingerprintHalves(record.documentSha256);

  return (
    <Modal
      open
      onClose={onClose}
      title={`Sign ${record.title}`}
      footer={
        <div className="flex items-center gap-2">
          <Button
            variant="accent"
            loading={busy}
            disabled={typedName.trim() === ""}
            onClick={() => {
              void (async () => {
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.sign(record.id, typedName);
                  toast.push({
                    tone: "success",
                    title: `${record.title} signed`,
                  });
                  onDone();
                } catch (error) {
                  setFailure(
                    error instanceof ApiError
                      ? error.message
                      : "Something went wrong. Try again.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <FileSignature aria-hidden="true" className="size-4" />
            Sign
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-start gap-3">
          <ReadDocumentButton record={record} label="Read the document first" />
          {/* The exact file being signed, named where the decision is made. */}
          <p className="text-meta text-muted">
            You are signing the exact file with this fingerprint:
            <span className="mt-1 block font-mono">{first}</span>
            <span className="block font-mono">{second}</span>
          </p>
        </div>

        <p className="text-body-sm text-body">{SIGNING_WORDING}</p>

        <Field label="Type your full name">
          <Input
            value={typedName}
            onChange={(event) => setTypedName(event.target.value)}
            placeholder={record.signerName}
          />
        </Field>

        <p className="text-meta text-faint">{SIGNATURE_KIND}</p>

        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}

/**
 * Shows the document in a new tab, where the browser displays it. The API serves
 * it inline, so saving it to disk was this screen's choice, not the server's.
 *
 * The tab opens before the fetch: a pop-up opened after an await is blocked. If
 * the read fails the tab is closed, so nothing is left blank.
 */
function ReadDocumentButton({
  record,
  label,
}: {
  record: ApiSignature;
  label: string;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const read = async () => {
    const tab = window.open("", "_blank");
    if (!tab) {
      toast.push({
        title: "The document did not open",
        detail: "Allow pop-ups for this site, then try again.",
        tone: "danger",
      });
      return;
    }
    tab.opener = null;
    setBusy(true);
    try {
      const file = await signaturesApi.document(record.id, record.title);
      const url = URL.createObjectURL(file.blob);
      tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (caught) {
      tab.close();
      toast.push({
        title: "The document did not open",
        detail:
          caught instanceof ApiError || caught instanceof Error
            ? caught.message
            : "Something went wrong. Try again.",
        tone: "danger",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={busy}
      onClick={() => void read()}
    >
      <FileText aria-hidden="true" className="size-3.5" />
      {busy ? "Opening…" : label}
    </Button>
  );
}
