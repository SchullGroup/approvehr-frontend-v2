"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import {
  Button,
  Callout,
  ConfirmDialog,
  EmptyState,
  LoadState,
  RowActions,
  StatusLine,
} from "@/components/ui";
import { TemplateEditor } from "@/components/hiring/template-editor";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import type { PipelineTemplate } from "@/lib/hiring/pipeline/model";
import { useEmailCatalog } from "@/lib/hiring/pipeline/use-comms";
import {
  usePipelineGateway,
  useTemplates,
} from "@/lib/hiring/pipeline/use-pipeline";
import { HiringSettingsShell } from "../settings-shell";

/**
 * The sets of stages a job can start with.
 *
 * A job copies one when it is made, the usual one unless somebody picks another, and from
 * then on its stages are its own. The editor says so, because that is where the question
 * comes up.
 */
export function TemplatesScreen() {
  const gateway = usePipelineGateway();
  const templates = useTemplates();
  const emails = useEmailCatalog();
  const [editing, setEditing] = useState<PipelineTemplate | "new" | null>(null);
  const [removing, setRemoving] = useState<PipelineTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(
    null,
  );

  async function act(
    id: string,
    what: () => Promise<unknown>,
  ): Promise<boolean> {
    setBusy(true);
    setRefused(null);
    try {
      await what();
      templates.reload();
      return true;
    } catch (error) {
      setRefused({ id, text: sentenceOf(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <HiringSettingsShell title="Hiring stages">
      <LoadState
        loading={templates.loading}
        subject="the stages"
        error={templates.error}
        onRetry={templates.reload}
        skeleton="list"
      >
        {templates.items.length === 0 ? (
          <EmptyState
            title="No stages yet"
            description="Make a set and new jobs will start from it."
            action={
              <Button
                variant="accent"
                size="sm"
                onClick={() => setEditing("new")}
              >
                Make a set of stages
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col items-start gap-5">
            <ul className="w-full divide-y divide-line border-y border-line">
              {templates.items.map((template) => (
                <li
                  key={template.id}
                  className="flex items-start justify-between gap-4 py-4 text-body-sm"
                >
                  <div className="min-w-0">
                    <h2 className="font-medium text-ink">{template.name}</h2>
                    {template.isDefault && (
                      <StatusLine tone="good">Used for new jobs</StatusLine>
                    )}
                    <ol
                      aria-label={`Stages in ${template.name}`}
                      className="mt-1 flex flex-wrap text-muted"
                    >
                      {template.stages.map((stage, index) => (
                        <li key={stage.id}>
                          {stage.name}
                          {index < template.stages.length - 1 && (
                            <span aria-hidden="true" className="mx-1.5">
                              ›
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                    {refused?.id === template.id && removing === null && (
                      <p role="alert" className="mt-1 font-medium text-ink">
                        {refused.text}
                      </p>
                    )}
                  </div>
                  <span className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      aria-label={`Edit ${template.name}`}
                      onClick={() => setEditing(template)}
                    >
                      Edit
                    </Button>
                    <RowActions
                      label={`More for ${template.name}`}
                      items={[
                        {
                          label: "Use for new jobs",
                          available: !template.isDefault,
                          disabled: busy,
                          onSelect: () =>
                            void act(template.id, () =>
                              gateway.templates.makeDefault(template.id),
                            ),
                        },
                        {
                          label: "Make a copy",
                          disabled: busy,
                          onSelect: () =>
                            void act(template.id, () =>
                              gateway.templates.duplicate(template.id),
                            ),
                        },
                        {
                          label: "Delete",
                          tone: "danger",
                          /* New jobs start from one of these, so the one in use stays. */
                          available: !template.isDefault,
                          disabled: busy,
                          onSelect: () => {
                            setRefused(null);
                            setRemoving(template);
                          },
                        },
                      ]}
                    />
                  </span>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing("new")}
            >
              <Plus aria-hidden="true" className="size-3.5" />
              New set of stages
            </Button>
          </div>
        )}
      </LoadState>

      <TemplateEditor
        open={editing !== null}
        onClose={() => setEditing(null)}
        template={editing === "new" || editing === null ? null : editing}
        emailOptions={(emails.data?.templates ?? [])
          .filter((email) => !email.archived)
          .map((email) => ({
            id: email.id,
            label: `${email.name} (${email.kindLabel.toLowerCase()})`,
          }))}
        onSave={async (draft) => {
          await gateway.templates.save(draft);
          templates.reload();
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onClose={() => {
          setRemoving(null);
          setRefused(null);
        }}
        title={removing ? `Delete ${removing.name}?` : "Delete these stages?"}
        body={
          <>
            Jobs already made from it are not changed. Nobody loses a stage or a
            candidate.
            {refused && <Callout tone="danger">{refused.text}</Callout>}
          </>
        }
        confirmLabel="Delete"
        loading={busy}
        onConfirm={() => {
          if (!removing) return;
          void act(removing.id, () =>
            gateway.templates.remove(removing.id),
          ).then((ok) => {
            if (ok) setRemoving(null);
          });
        }}
      />
    </HiringSettingsShell>
  );
}
