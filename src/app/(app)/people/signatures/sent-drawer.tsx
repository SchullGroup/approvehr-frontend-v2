"use client";

import { useState } from "react";
import { Undo2 } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Drawer,
  LoadState,
  ProgressMeter,
  RowActions,
  SegmentedControl,
  useToast,
} from "@/components/ui";
import { ExportButton } from "@/components/portal/export-button";
import { ApiError } from "@/lib/api/client";
import {
  signaturesApi,
  type ApiSentDocument,
  type ApiSentPerson,
} from "@/lib/api/signatures";
import { useOrgTimezone } from "@/lib/store/session";
import { useSentDocument, useSignatureMutations } from "@/lib/store/signatures";
import { formatDateShort, formatDay } from "@/lib/time";

type Show = "waiting" | "signed" | "declined";

const IN: Record<Show, ApiSentPerson["status"]> = {
  waiting: "PENDING",
  signed: "SIGNED",
  declined: "DECLINED",
};

const people = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

/** One document sent to several people: who has signed it, and who has not. */
export function SentDrawer({
  document: live,
  onClose,
  onChanged,
}: {
  document: ApiSentDocument | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  /* Kept while the drawer slides away, when the parent has already let go. */
  const [document, setDocument] = useState(live);
  if (live && live !== document) setDocument(live);
  if (!document) return null;
  return (
    <Sent
      /* Each document opens on its own first view. */
      key={document.id}
      document={document}
      open={live !== null}
      onClose={onClose}
      onChanged={onChanged}
    />
  );
}

function Sent({
  document,
  open,
  onClose,
  onChanged,
}: {
  document: ApiSentDocument;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const read = useSentDocument(document.id);
  const mutations = useSignatureMutations();
  const toast = useToast();
  const timeZone = useOrgTimezone();
  const progress = read.data?.progress ?? document.progress;
  const [chosen, setChosen] = useState<Show | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"remind" | "back" | null>(null);

  const show = chosen ?? (progress.waiting > 0 ? "waiting" : "signed");
  const everybody = read.data?.people ?? [];
  const rows = everybody.filter((each) => each.status === IN[show]);
  const canRemind = everybody.some(
    (each) => each.status === "PENDING" && each.canSignIn,
  );

  const act = async (
    which: "remind" | "back",
    run: () => Promise<string>,
    failed: string,
  ) => {
    setBusy(which);
    try {
      toast.push({ tone: "success", title: await run() });
      read.reload();
      onChanged();
    } catch (error) {
      toast.push({
        tone: "danger",
        title: error instanceof ApiError ? error.message : failed,
      });
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  };

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title={document.title}
        size="lg"
        footer={
          progress.waiting > 0 ? (
            <div className="flex w-full items-center justify-end gap-2">
              <RowActions
                label="More for this document"
                items={[
                  {
                    label: "Take it back",
                    icon: <Undo2 />,
                    tone: "danger",
                    onSelect: () => setConfirming(true),
                  },
                ]}
              />
              <Button
                variant="accent"
                loading={busy === "remind"}
                disabled={!canRemind}
                onClick={() =>
                  void act(
                    "remind",
                    async () =>
                      `${people((await mutations.remind(document.id)).reminded)} reminded`,
                    "Nobody was reminded. Try again.",
                  )
                }
              >
                Remind them
              </Button>
            </div>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-6">
          <ProgressMeter
            value={progress.signed}
            max={progress.total - progress.cancelled}
            label={
              document.dueDate ? `Due ${formatDay(document.dueDate)}` : "Signed"
            }
            valueLabel={`${String(progress.signed)} of ${String(progress.total - progress.cancelled)} signed`}
          />
          {read.loading || read.error || !read.data ? (
            <LoadState
              loading={read.loading}
              error={read.error}
              subject="who has signed"
              onRetry={read.reload}
              skeleton="list"
            >
              {null}
            </LoadState>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SegmentedControl<Show>
                  label="Who to show"
                  value={show}
                  onChange={setChosen}
                  options={[
                    {
                      value: "waiting",
                      label: `Not signed (${String(progress.waiting)})`,
                    },
                    {
                      value: "signed",
                      label: `Signed (${String(progress.signed)})`,
                    },
                    ...(progress.declined > 0
                      ? [
                          {
                            value: "declined" as const,
                            label: `Declined (${String(progress.declined)})`,
                          },
                        ]
                      : []),
                  ]}
                />
                {everybody[0] && (
                  <ExportButton
                    label="Read the document"
                    download={() =>
                      signaturesApi.document(
                        everybody[0]!.requestId,
                        document.title,
                      )
                    }
                  />
                )}
              </div>
              {rows.length === 0 ? (
                <p className="text-body-sm text-muted">
                  {show === "signed"
                    ? "Nobody has signed yet."
                    : "Nobody is left to sign."}
                </p>
              ) : (
                <ul className="divide-y divide-line border-y border-line">
                  {rows.map((person) => (
                    <li
                      key={person.requestId}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <span className="min-w-0">
                        <span className="block text-body-sm font-medium text-ink">
                          {person.name}
                        </span>
                        <span className="block text-body-sm text-muted">
                          {about(person, timeZone)}
                        </span>
                      </span>
                      {person.status === "SIGNED" && (
                        <ExportButton
                          label="Signed copy"
                          download={() =>
                            signaturesApi.signedCopy(
                              person.requestId,
                              `signed-${document.title}-${person.name}`,
                            )
                          }
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </Drawer>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        loading={busy === "back"}
        title={`Take it back from ${people(progress.waiting)}?`}
        body="Anybody who has signed keeps their signed copy."
        confirmLabel="Take it back"
        cancelLabel="Keep it"
        onConfirm={() =>
          void act(
            "back",
            async () =>
              `Taken back from ${people((await mutations.takeBack(document.id)).cancelled)}`,
            "Could not take it back.",
          )
        }
      />
    </>
  );
}

function about(person: ApiSentPerson, timeZone: string): string {
  if (person.status === "SIGNED" && person.signedAt) {
    return `Signed ${formatDateShort(person.signedAt, timeZone)}`;
  }
  if (person.status === "DECLINED") return person.declineReason ?? "Declined";
  return person.canSignIn
    ? person.jobTitle
    : "No sign-in, so they cannot sign yet";
}
