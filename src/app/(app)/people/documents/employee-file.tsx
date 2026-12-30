"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  Bell,
  FileText,
  History,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Drawer,
  EmptyState,
  LedgerSection,
  RowActions,
  TextLink,
  useToast,
  LoadState,
} from "@/components/ui";
import { ExportButton } from "@/components/portal/export-button";
import { ApiError } from "@/lib/api/client";
import type { ApiDocument, ApiDocumentRequest } from "@/lib/api/documents";
import { signaturesApi, type ApiSignature } from "@/lib/api/signatures";
import { useCan } from "@/lib/permissions";
import { addedNotice, useEmployeeFile } from "@/lib/store/documents";
import { useSignatures } from "@/lib/store/signatures";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { SignatureStatus } from "../signatures/signatures-screen";
import {
  AddDocumentModal,
  AttachDocumentModal,
  RemindModal,
  WaiveModal,
} from "./dialogs";
import { DocumentRow, RequestRow } from "./document-rows";

/**
 * One person's file, in a drawer.
 *
 * Opened from the register, and it holds both halves of the answer: what is on
 * file and what is still outstanding. That pairing is the whole reason the API
 * returns them in one response — a file that lists five documents and hides the
 * missing work permit reads as complete.
 *
 * Everything in here needs `EDIT_RECORDS`, which the register has already
 * checked before it renders this. Removing a document needs it even for your
 * own, deliberately: letting somebody archive the certificate they submitted is
 * how proof of a qualification quietly disappears.
 *
 * ## A signatures section, read-only, never merged with the documents above
 *
 * Signing and filing are different workflows — one tracks expiry, the other
 * sends a document for a legal, fingerprinted signature — and merging their
 * screens would force one mental model onto both. What was missing was
 * cheaper than a merge: this file's own signature requests, so HR looking at
 * somebody's record does not have to separately remember to check
 * `/people/signatures` for them. `useSignatures()` with no status filter is
 * what an `EDIT_RECORDS` holder already gets back as the **whole company's**
 * list — this drawer is already gated on that permission — so filtering it to
 * `signerId === employeeId` costs no extra request. Absent, not empty-stated,
 * when there are none: most files will have zero, and "0 signatures" for
 * every person who has never been sent a contract is noise the "Still waiting"
 * and "On file" sections already avoid.
 */
export function EmployeeFileDrawer({
  employeeId,
  onClose,
  onChanged,
}: {
  employeeId: string | null;
  onClose: () => void;
  /** The register's counts move when a request is answered in here. */
  onChanged: () => void;
}) {
  const [includeArchived, setIncludeArchived] = useState(false);
  const file = useEmployeeFile(employeeId, includeArchived);
  const toast = useToast();

  /* Whether "Tell them" is offered when a document is added. All three have to
     hold, and each is a different reason it would not work: with no API there
     is no notification to send, the API refuses it to anybody without
     `EDIT_RECORDS`, and adding to your own file is not telling somebody else
     something. Absent rather than disabled, because a tick that cannot work
     only raises the question of why. */
  const canEditRecords = useCan("EDIT_RECORDS");
  const { employeeId: myEmployeeId } = useSession();
  const canNotify =
    file.editable &&
    canEditRecords &&
    employeeId !== null &&
    employeeId !== myEmployeeId;

  /* See the header: the whole company's list when connected with
     EDIT_RECORDS, which this drawer already requires — filtered here rather
     than asked for narrower, since there is no per-signer query param and
     asking would be a second permission question this screen has already
     answered. `null` (not connected, or nothing loaded yet) reads as none. */
  const signatures = useSignatures();
  const mySignatures = useMemo(
    () =>
      (signatures.data ?? []).filter(
        (record) => record.signerId === employeeId,
      ),
    [signatures.data, employeeId],
  );

  const [adding, setAdding] = useState(false);
  const [attaching, setAttaching] = useState<ApiDocumentRequest | null>(null);
  const [reminding, setReminding] = useState<ApiDocumentRequest | null>(null);
  const [waiving, setWaiving] = useState<ApiDocumentRequest | null>(null);
  const [removing, setRemoving] = useState<ApiDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const documents = file.file?.documents ?? [];
  const outstanding = file.file?.outstandingRequests ?? [];
  const name = file.file?.employeeName ?? "";

  const report = (error: unknown) =>
    toast.push({
      title: "That did not work",
      tone: "danger",
      detail:
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
    });

  return (
    <>
      <Drawer
        open={employeeId !== null}
        onClose={onClose}
        title={name === "" ? "Documents" : `${name}’s documents`}
        {...(file.file
          ? { description: `Staff number ${file.file.employeeNo}` }
          : {})}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            {file.file ? (
              <TextLink
                href={`/people/${file.file.employeeId}`}
                className="text-body-sm font-normal"
              >
                Open their record
              </TextLink>
            ) : (
              <span />
            )}
            {file.editable && (
              <Button
                variant="accent"
                size="sm"
                onClick={() => setAdding(true)}
              >
                <Plus aria-hidden="true" className="size-4" />
                Add a document
              </Button>
            )}
          </div>
        }
      >
        {file.loading || file.error ? (
          /* The one loading and failure rule, as a gate. */
          <LoadState
            loading={file.loading}
            error={file.error}
            subject="this person's document file"
            onRetry={file.reload}
            skeleton="list"
          >
            {null}
          </LoadState>
        ) : (
          <div className="flex flex-col gap-10">
            {outstanding.length > 0 && (
              <LedgerSection title="Asked for">
                <ul className="divide-y divide-line border-b border-line">
                  {outstanding.map((request) => (
                    <RequestRow
                      showQuery
                      key={request.id}
                      request={request}
                      actions={
                        <>
                          {file.editable && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setAttaching(request)}
                            >
                              Attach
                            </Button>
                          )}
                          <RowActions
                            label={`More for ${request.name}`}
                            items={[
                              {
                                label: "Remind",
                                icon: <Bell />,
                                onSelect: () => setReminding(request),
                              },
                              {
                                label: "Stop asking",
                                icon: <X />,
                                tone: "danger",
                                onSelect: () => setWaiving(request),
                                available: file.editable,
                              },
                            ]}
                          />
                        </>
                      }
                    />
                  ))}
                </ul>
              </LedgerSection>
            )}

            <LedgerSection
              title="On file"
              action={
                <RowActions
                  label="More for this file"
                  items={[
                    {
                      label: includeArchived
                        ? "Hide past documents"
                        : "Show past documents",
                      icon: <History />,
                      onSelect: () => setIncludeArchived(!includeArchived),
                    },
                  ]}
                />
              }
            >
              {documents.length === 0 ? (
                <EmptyState
                  compact
                  icon={<FileText aria-hidden="true" />}
                  title="Nothing on file"
                />
              ) : (
                <ul className="divide-y divide-line border-b border-line">
                  {documents.map((document) => (
                    <DocumentRow
                      key={document.id}
                      document={document}
                      menu={[
                        {
                          label: "Mark as checked",
                          icon: <ShieldCheck />,
                          available:
                            file.editable &&
                            !document.archived &&
                            !document.verified,
                          disabled: verifyingId === document.id,
                          onSelect: () => {
                            setVerifyingId(document.id);
                            void file
                              .verify(document.id)
                              .then(() => onChanged())
                              .catch(report)
                              .finally(() => setVerifyingId(null));
                          },
                        },
                        {
                          label: "Move to past documents",
                          icon: <Archive />,
                          available: file.editable && !document.archived,
                          onSelect: () => setRemoving(document),
                        },
                      ]}
                    />
                  ))}
                </ul>
              )}
            </LedgerSection>

            {mySignatures.length > 0 && (
              <LedgerSection title="Signatures">
                <ul className="divide-y divide-line border-b border-line">
                  {mySignatures.map((record) => (
                    <SignatureRow key={record.id} record={record} />
                  ))}
                </ul>
              </LedgerSection>
            )}
          </div>
        )}
      </Drawer>

      <AddDocumentModal
        open={adding && file.file !== null}
        whose={`${file.file?.employeeName.split(" ")[0] ?? name}’s`}
        onClose={() => setAdding(false)}
        canNotify={canNotify}
        onAdd={async (body) => {
          const added = await file.add(body);
          setAdding(false);
          onChanged();
          /* What is said about telling them follows the API's answer and
             nothing else; see `addedNotice`. */
          toast.push(
            addedNotice({
              asked: body.notifyEmployee === true,
              notifiedEmployee: added.notifiedEmployee,
              employeeName: file.file?.employeeName,
            }),
          );
        }}
      />

      <AttachDocumentModal
        open={attaching !== null}
        request={attaching}
        onFile={documents}
        subject="other"
        onClose={() => setAttaching(null)}
        onAttach={async (body) => {
          if (!attaching) return;
          await file.fulfil(attaching.id, body);
          setAttaching(null);
          onChanged();
          toast.push({ title: "Attached", tone: "success" });
        }}
      />

      <RemindModal
        open={reminding !== null}
        request={reminding}
        onClose={() => setReminding(null)}
        onRemind={file.remind}
      />

      <WaiveModal
        open={waiving !== null}
        request={waiving}
        onClose={() => setWaiving(null)}
        onWaive={async (reason) => {
          if (!waiving) return;
          await file.waive(waiving.id, reason);
          setWaiving(null);
          onChanged();
          toast.push({ title: "Dropped", tone: "success" });
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Move ${removing?.name ?? ""} to past documents?`}
        confirmLabel="Move it"
        loading={busy}
        body="It is kept, and you can still find it under past documents."
        onConfirm={() => {
          if (!removing) return;
          setBusy(true);
          void file
            .remove(removing.id)
            .then(() => {
              setRemoving(null);
              onChanged();
              toast.push({ title: "Moved to past documents", tone: "success" });
            })
            .catch(report)
            .finally(() => setBusy(false));
        }}
      />
    </>
  );
}

/**
 * One signature request, in the compact row shape `document-rows.tsx` already
 * established for this drawer — not the full `Card` `/people/signatures`
 * itself renders, which carries a fingerprint disclosure and dialogs this
 * read-only list has no use for. Status and dates only; sending a new one, or
 * acting on a pending one, stays on that screen.
 */
function SignatureRow({ record }: { record: ApiSignature }) {
  const timeZone = useOrgTimezone();
  const when =
    record.status === "SIGNED" && record.signedAt
      ? formatDateShort(record.signedAt, timeZone)
      : record.status === "DECLINED" && record.declineReason
        ? record.declineReason
        : null;

  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-medium text-ink">{record.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-body-sm text-muted">
          <SignatureStatus record={record} />
          {when}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <ExportButton
          label="Read"
          download={() => signaturesApi.document(record.id, record.title)}
        />
        {record.status === "SIGNED" && (
          <ExportButton
            label="Certificate"
            download={() =>
              signaturesApi.certificate(
                record.id,
                `certificate-${record.title}`,
              )
            }
          />
        )}
      </div>
    </li>
  );
}
