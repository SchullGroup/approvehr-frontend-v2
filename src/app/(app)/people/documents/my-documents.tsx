"use client";

import { useState } from "react";
import { FileText, Plus, UserRound } from "lucide-react";
import {
  Button,
  EmptyState,
  LedgerSection,
  LoadState,
  useToast,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ApiDocumentRequest } from "@/lib/api/documents";
import { useMyDocuments } from "@/lib/store/documents";
import { AddDocumentModal, AttachDocumentModal } from "./dialogs";
import { DocumentRow, RequestRow } from "./document-rows";

/**
 * My own documents, for `/profile` and for `/documents`.
 *
 * Exported from the documents directory rather than written again inside the
 * profile screen, so there is one component that knows what a personnel file
 * looks like to the person it is about. Same reasoning as `MyLoans`.
 *
 * ## What somebody wants to know about their own file
 *
 * "What are they asking me for" first, because that is the only part with
 * anything to do in it. "What do they hold about me" second — it is worth
 * seeing, and most people have never been shown it.
 *
 * `GET /documents/me/requests` never takes an employee id, so there is nothing
 * in this screen to tamper with, and reading your own file is deliberately not
 * audited: logging somebody opening their own passport scan answers no question
 * anybody asks. Both decisions are the API's; this is just the interface that
 * matches them.
 */
export function MyDocuments({
  className,
  /** False on `/documents`, where the page header has already said the same. */
  heading = true,
}: {
  className?: string;
  heading?: boolean;
}) {
  const mine = useMyDocuments();
  const toast = useToast();

  const [attaching, setAttaching] = useState<ApiDocumentRequest | null>(null);
  const [adding, setAdding] = useState(false);

  const addButton =
    mine.editable && mine.linked ? (
      <Button
        variant={mine.outstanding.length > 0 ? "outline" : "accent"}
        size="sm"
        onClick={() => setAdding(true)}
      >
        <Plus aria-hidden="true" className="size-4" />
        Add a document
      </Button>
    ) : undefined;

  return (
    <>
      <div className={cn("flex flex-col gap-10", className)}>
        <LoadState
          loading={mine.loading}
          error={mine.error}
          subject="your documents"
          skeleton="list"
          onRetry={mine.reload}
          hasData={
            mine.documents.length > 0 ||
            mine.outstanding.length > 0 ||
            mine.settled.length > 0
          }
        >
          {!mine.linked ? (
            <EmptyState
              compact
              icon={<UserRound aria-hidden="true" />}
              title="Your sign-in is not linked to a staff record"
              description="An administrator can link it from your record."
            />
          ) : (
            <>
              {/* The half with something to do in it, first. */}
              {mine.outstanding.length > 0 && (
                <LedgerSection
                  title={
                    mine.outstanding.length === 1
                      ? "1 document to send"
                      : `${mine.outstanding.length} documents to send`
                  }
                >
                  <ul className="divide-y divide-line border-b border-line">
                    {mine.outstanding.map((request, index) => (
                      <RequestRow
                        key={request.id}
                        request={request}
                        actions={
                          mine.editable ? (
                            <Button
                              variant={index === 0 ? "accent" : "outline"}
                              size="sm"
                              onClick={() => setAttaching(request)}
                            >
                              Attach it
                            </Button>
                          ) : undefined
                        }
                      />
                    ))}
                  </ul>
                </LedgerSection>
              )}

              <LedgerSection
                title={heading ? "My documents" : "On file"}
                {...(addButton ? { action: addButton } : {})}
              >
                {mine.documents.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<FileText aria-hidden="true" />}
                    title="Nothing on file yet"
                  />
                ) : (
                  <ul className="divide-y divide-line border-b border-line">
                    {mine.documents.map((document) => (
                      <DocumentRow key={document.id} document={document} />
                    ))}
                  </ul>
                )}
              </LedgerSection>

              {mine.settled.length > 0 && (
                <LedgerSection title="Already sent">
                  <ul className="divide-y divide-line border-b border-line">
                    {mine.settled.map((request) => (
                      <RequestRow key={request.id} request={request} />
                    ))}
                  </ul>
                </LedgerSection>
              )}
            </>
          )}
        </LoadState>
      </div>

      <AttachDocumentModal
        open={attaching !== null}
        request={attaching}
        onFile={mine.documents}
        subject="self"
        onClose={() => setAttaching(null)}
        onAttach={async (body) => {
          if (!attaching) return;
          await mine.attach(attaching.id, body);
          setAttaching(null);
          toast.push({ title: "Sent", tone: "success" });
        }}
      />

      <AddDocumentModal
        open={adding}
        whose="your"
        onClose={() => setAdding(false)}
        onAdd={async (body) => {
          await mine.add(body);
          setAdding(false);
          toast.push({ title: "Added to your file", tone: "success" });
        }}
      />
    </>
  );
}
