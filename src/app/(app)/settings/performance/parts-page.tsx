"use client";

import { useCallback, useState } from "react";
import { Button, LoadState, StatusLine } from "@/components/ui";
import { StructureEditor } from "@/components/performance/structure-editor";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { fromWire, type Structure } from "@/lib/performance/structure";
import { useCan } from "@/lib/permissions";
import {
  useScoringPreview,
  useScoringStructure,
} from "@/lib/store/performance";
import { useHeld } from "@/lib/use-held";
import { PartsList } from "./parts-list";
import { NEXT_PERIOD, READ_ONLY_MANY } from "./setting-copy";
import { SCORING_CRUMBS } from "./places";
import { WhatCounts } from "./what-counts";

export const PARTS_TITLE = "Parts of the score";

/**
 * The weights editor's Save bar floats over the rows as they scroll. It was drawn on
 * a card and a card is no longer filled, so it is given a ground and a line here.
 */
export const EDITOR_BAR =
  "[&_.sticky]:!bottom-0 [&_.sticky]:!border-t [&_.sticky]:!border-line [&_.sticky]:!bg-surface [&_.sticky]:!shadow-none";

/**
 * What the score is made of, and the one place its weights are changed.
 *
 * It opens on the answer: each appraisal, its share, and what counts inside it.
 * Changing the weights is one press, on the same page, because they are weighed
 * against each other and none can be saved alone.
 *
 * ## Not "empty"
 *
 * A server that predates the structure answers its read with a 404 (`predates`), and
 * so does no server at all (demo): both show the older list of parts. While the read
 * is on its way, and when it failed, the page says so and draws no weight, because a
 * weight that is not there is not 0.
 */
export function PartsPage() {
  const structure = useScoringStructure();
  if (structure.predates || structure.source === "demo") return <PartsList />;
  return <Weights structure={structure} />;
}

function Weights({
  structure,
}: {
  structure: ReturnType<typeof useScoringStructure>;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  /* Asked only by somebody who may manage settings, which is the server's gate. */
  const preview = useScoringPreview(canManage);
  const [editing, setEditing] = useState(false);

  /* Saving asks for the structure again, and a read in flight has no answer. The
     save's own answer is the new structure, so it stands in until a fresh read
     arrives, and never after: a later read (another person's save) is a different
     `held`, and this no longer applies. */
  const fresh = structure.structure;
  const held = useHeld(fresh, fresh !== null);
  const [saved, setSaved] = useState<{
    over: Structure | null;
    answer: Structure;
  } | null>(null);
  const shown =
    fresh ?? (saved !== null && saved.over === held ? saved.answer : held);
  const { save, reload } = structure;
  const saveBody = useCallback(
    async (body: Parameters<typeof save>[0]) => {
      const answer = await save(body);
      setSaved({ over: held, answer: fromWire(answer) });
      preview.reload();
      setEditing(false);
      return answer;
    },
    [save, held, preview],
  );

  const editable =
    canManage && shown !== null && shown.editable && structure.editable;
  /* The answer to read needs the preview. Without one (somebody who may not ask for
     it, or a server that has none) the weights themselves are the page. */
  const reading =
    !editing && (preview.preview !== null || preview.loading) && canManage;

  return (
    <>
      <PageHeader
        title={PARTS_TITLE}
        breadcrumb={SCORING_CRUMBS}
        action={
          reading && editable ? (
            <Button variant="accent" onClick={() => setEditing(true)}>
              Change the weights
            </Button>
          ) : editing ? (
            <Button variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          ) : undefined
        }
      />
      <PageBody className="flex flex-col gap-8">
        <LoadState
          loading={structure.loading || (reading && preview.preview === null)}
          error={structure.error}
          hasData={shown !== null && !(reading && preview.preview === null)}
          subject="the scoring structure"
          onRetry={reload}
          skeleton="list"
        >
          {shown &&
            (reading && preview.preview ? (
              <>
                {shown.problems
                  .filter((one) => one.severity === "BLOCKER")
                  .slice(0, 1)
                  .map((one) => (
                    <StatusLine
                      key={one.sentence}
                      tone="waiting"
                      className="whitespace-normal text-ink"
                    >
                      {one.sentence}
                    </StatusLine>
                  ))}
                <WhatCounts preview={preview.preview} />
              </>
            ) : (
              <div className={EDITOR_BAR}>
                {editing && (
                  <p className="mb-4 text-body-sm text-body">
                    {NEXT_PERIOD} One that is running keeps the weights it
                    started with.
                  </p>
                )}
                <StructureEditor
                  structure={shown}
                  editable={editable}
                  readOnlyReason={READ_ONLY_MANY}
                  checkBody={structure.check}
                  saveBody={saveBody}
                />
              </div>
            ))}
        </LoadState>
      </PageBody>
    </>
  );
}
