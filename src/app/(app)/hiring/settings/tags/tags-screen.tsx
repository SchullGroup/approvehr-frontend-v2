"use client";

import { useState } from "react";
import {
  Callout,
  ConfirmDialog,
  EmptyState,
  LoadState,
  RowActions,
} from "@/components/ui";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import type { Tag as TagRecord } from "@/lib/hiring/pipeline/model";
import {
  usePipelineGateway,
  useTags,
} from "@/lib/hiring/pipeline/use-pipeline";
import { AddName, Refusal, RenameRow } from "../named-list";
import { HiringSettingsShell } from "../settings-shell";

/**
 * The tags a company puts on candidates.
 *
 * A tag belongs to the **person**, not to one application, so it is still there when they
 * apply for something else. Deleting one takes it off everybody who has it, and the dialog
 * says how many that is before it happens.
 */

const people = (n: number): string =>
  `${String(n)} ${n === 1 ? "person" : "people"}`;

export function TagsScreen() {
  const gateway = usePipelineGateway();
  const tags = useTags();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<TagRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function run(what: () => Promise<unknown>) {
    setBusy(true);
    setRefused(null);
    try {
      await what();
      tags.reload();
      return true;
    } catch (error) {
      setRefused(sentenceOf(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <HiringSettingsShell title="Tags">
      <div className="flex flex-col gap-2">
        <AddName
          label="New tag"
          placeholder="Strong CV"
          maxLength={40}
          button="Add tag"
          busy={busy}
          onAdd={(name) => run(() => gateway.tags.create(name))}
        />
        {removing === null && <Refusal>{refused}</Refusal>}
      </div>

      <LoadState
        loading={tags.loading}
        subject="the tags"
        error={tags.error}
        onRetry={tags.reload}
        skeleton="list"
      >
        {tags.items.length === 0 ? (
          <EmptyState mood="nothing" title="No tags yet" />
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {tags.items.map((tag) => (
              <li
                key={tag.id}
                className="flex min-h-14 flex-wrap items-center gap-3 py-2 text-body-sm"
              >
                {renaming === tag.id ? (
                  <RenameRow
                    name={tag.name}
                    maxLength={40}
                    busy={busy}
                    onCancel={() => setRenaming(null)}
                    onSave={(name) =>
                      void run(() => gateway.tags.rename(tag.id, name)).then(
                        (ok) => {
                          if (ok) setRenaming(null);
                        },
                      )
                    }
                  />
                ) : (
                  <>
                    <div className="min-w-48 flex-1">
                      <p className="font-medium text-ink">{tag.name}</p>
                      {Boolean(tag.uses) && (
                        <p className="text-muted">On {people(tag.uses ?? 0)}</p>
                      )}
                    </div>
                    <RowActions
                      label={`More for ${tag.name}`}
                      items={[
                        {
                          label: "Rename",
                          onSelect: () => setRenaming(tag.id),
                        },
                        {
                          label: "Delete",
                          tone: "danger",
                          onSelect: () => {
                            setRefused(null);
                            setRemoving(tag);
                          },
                        },
                      ]}
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </LoadState>

      <ConfirmDialog
        open={removing !== null}
        onClose={() => {
          setRemoving(null);
          setRefused(null);
        }}
        title={removing ? `Delete "${removing.name}"?` : "Delete tag?"}
        body={
          <>
            {removing?.uses
              ? `It comes off ${people(removing.uses)}. Nobody is turned down, moved or changed in any other way.`
              : "Nobody has it, so nobody is affected."}
            {refused && <Callout tone="danger">{refused}</Callout>}
          </>
        }
        confirmLabel="Delete tag"
        loading={busy}
        onConfirm={() => {
          if (!removing) return;
          void run(() => gateway.tags.remove(removing.id)).then((ok) => {
            if (ok) setRemoving(null);
          });
        }}
      />
    </HiringSettingsShell>
  );
}
