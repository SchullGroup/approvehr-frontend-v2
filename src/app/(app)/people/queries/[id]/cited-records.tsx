"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { QueryRow, QueryRows } from "@/components/queries/list-row";
import { QuerySection } from "@/components/queries/section";
import { AttentionMark, Button, Disclosure, IconButton } from "@/components/ui";
import type { ApiQueryDetail } from "@/lib/api/queries";
import {
  CITATION_KIND_WORD,
  MAX_CITATIONS,
  type ApiCitation,
} from "@/lib/api/query-ties";
import {
  citationRendering,
  citationStanding,
  type Formatters,
} from "@/lib/queries/citation-rows";
import { dayLabel } from "@/lib/store/conduct";
import { useQueryActions } from "@/lib/store/queries";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateTime } from "@/lib/time";
import { actionMessage } from "@/lib/use-action";
import { AddCitationDialog } from "./add-citation-dialog";

/**
 * The records a letter refers to, each as a read-only copy of what the record said.
 *
 * ## It is a copy, and it says so
 *
 * A reference is taken when it is added (so the issuer can see what it will say) and **taken again
 * and frozen when the letter is issued**. A draft's copy is a preview and a frozen one is what the
 * record said then: each says which, because a reader who took a preview for the frozen copy would
 * trust a figure that is about to be read again. The cited record changing afterwards changes
 * nothing here.
 *
 * ## Evidence, never a number
 *
 * Nothing here scores, ranks or counts anything. A field the copy did not hold draws no row
 * (`citationRendering`), and every value is typed text in a text node: a policy's wording is shown
 * as text and never as markup or a link.
 *
 * ## Who edits it
 *
 * `can.cite` is the server's and is the issuer's on a draft, and nobody else's: a drafting manager
 * cannot cite, so for them there is no control and no section while it is empty. Once the letter is
 * issued the section is read only for staff and for the person.
 */
export function CitedRecords({
  detail,
  refresh,
  changedIds,
}: {
  detail: ApiQueryDetail;
  refresh: () => Promise<void>;
  /** Citations the server flagged, on issuing, as differing from the last preview. */
  changedIds?: ReadonlySet<string>;
}) {
  const timeZone = useOrgTimezone();
  const actions = useQueryActions();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const editable = detail.can.cite;
  const citations = detail.citations;
  const changedCount = citations.filter((citation) =>
    changedIds?.has(citation.id),
  ).length;
  /* Nothing to say and nothing to do: no card, so a letter with no references reads as it did. */
  if (!editable && citations.length === 0) return null;

  const format: Formatters = {
    day: (day) => dayLabel(day),
    at: (instant) => formatDateTime(instant, timeZone),
  };

  async function remove(citation: ApiCitation) {
    setRemoving(citation.id);
    setProblem(null);
    try {
      await actions.removeCitation(detail.id, citation.id);
      await refresh();
    } catch (error) {
      setProblem(actionMessage(error, "that reference"));
    } finally {
      setRemoving(null);
    }
  }

  return (
    <QuerySection
      title="References"
      mark={
        changedCount > 0
          ? `${changedCount} of ${citations.length} ${citations.length === 1 ? "reference" : "references"} changed since you looked at ${changedCount === 1 ? "it" : "them"}. The letter was issued with the copies below.`
          : null
      }
      {...(editable
        ? {
            info: "Records about this person that the letter points to. Each is copied as it stands now and read again when the letter is issued.",
            action: (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAdding(true)}
                disabled={citations.length >= MAX_CITATIONS}
              >
                <Plus aria-hidden="true" className="size-3.5" />
                Add a reference
              </Button>
            ),
          }
        : {
            info: "Records this letter points to, copied as they stood when it was issued.",
          })}
    >
      {citations.length > 0 && (
        <QueryRows label="References">
          {citations.map((citation) => (
            <CitationItem
              key={citation.id}
              citation={citation}
              format={format}
              changed={changedIds?.has(citation.id) ?? false}
              {...(editable
                ? {
                    onRemove: () => void remove(citation),
                    removing: removing === citation.id,
                  }
                : {})}
            />
          ))}
        </QueryRows>
      )}
      {problem && (
        <p role="alert" className="text-body-sm text-ink">
          {problem}
        </p>
      )}

      {editable && (
        <AddCitationDialog
          open={adding}
          queryId={detail.id}
          subject={detail.subject}
          citations={citations}
          onClose={() => setAdding(false)}
          onAdded={refresh}
        />
      )}
    </QuerySection>
  );
}

/** One reference: the server's one-line title, its kind, and the copy behind a disclosure. */
export function CitationItem({
  citation,
  format,
  changed = false,
  onRemove,
  removing = false,
}: {
  citation: ApiCitation;
  format: Formatters;
  /** The record changed after the preview the issuer saw, so this frozen copy differs from it. */
  changed?: boolean;
  onRemove?: () => void;
  removing?: boolean;
}) {
  const rendering = citationRendering(citation.asItStood, format);
  const standing = citationStanding(citation.frozen, citation.takenAt, format);
  const hasCopy =
    rendering.rows.length > 0 ||
    rendering.notes.length > 0 ||
    rendering.wording !== null;
  return (
    <QueryRow
      lead={
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{citation.title}</span>
          {/* A fact about this one copy, beside it: the issuer saw a preview, the record then
              changed, and what was frozen is not what they read. A mark and not a banner. */}
          {changed && (
            <AttentionMark text="This copy differs from the preview shown before the letter was issued: the record changed in between." />
          )}
        </span>
      }
      /* Whether this is a preview or the frozen copy is said with the copy, where it matters. */
      meta={
        hasCopy
          ? CITATION_KIND_WORD[citation.kind]
          : `${CITATION_KIND_WORD[citation.kind]} · ${standing}`
      }
      trailing={
        onRemove ? (
          <IconButton
            label={`Remove this ${CITATION_KIND_WORD[citation.kind].toLowerCase()} reference`}
            onClick={onRemove}
            disabled={removing}
          >
            <Trash2 aria-hidden="true" className="size-4" />
          </IconButton>
        ) : undefined
      }
    >
      {hasCopy && (
        <Disclosure
          title="What the record said"
          level={3}
          dense
          /* The row has its own hairline. */
          className="border-0!"
          buttonClassName="px-0"
        >
          <div className="flex flex-col gap-3">
            {rendering.rows.length > 0 && (
              <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {rendering.rows.map((row) => (
                  <div key={row.label} className="flex flex-col gap-0.5">
                    <dt className="text-meta font-semibold text-muted">
                      {row.label}
                    </dt>
                    <dd className="break-words text-body-sm text-ink">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {rendering.notes.map((note) => (
              <p key={note} className="text-body-sm text-ink">
                {note}
              </p>
            ))}
            {rendering.wording !== null && (
              <div className="flex flex-col gap-1">
                <p className="text-meta font-semibold text-muted">
                  The wording as it stood
                </p>
                {/* Typed text, as text: never markup, never turned into links. A plain quoted line,
                    not a tinted box. */}
                <blockquote className="max-h-72 overflow-y-auto whitespace-pre-line break-words border-l-2 border-line-strong pl-3 text-body-sm italic text-ink">
                  {rendering.wording}
                </blockquote>
              </div>
            )}
            <p className="text-body-sm text-muted">{standing}</p>
          </div>
        </Disclosure>
      )}
    </QueryRow>
  );
}
