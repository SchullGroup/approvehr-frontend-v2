"use client";

import { useState } from "react";
import { EmptyState, LoadState, RowActions, StatusLine } from "@/components/ui";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import {
  usePipelineGateway,
  useRejectionReasons,
} from "@/lib/hiring/pipeline/use-pipeline";
import { AddName, Refusal, RenameRow } from "../named-list";
import { HiringSettingsShell } from "../settings-shell";

/**
 * The reasons a company turns people down for.
 *
 * Rejecting is always done with one of these, so a year of rejections can be read as a
 * pattern. The wording a person was rejected with is kept on their record as it was:
 * renaming or switching off a reason later changes what is offered next, never what was
 * written down before.
 */
export function ReasonsScreen() {
  const gateway = usePipelineGateway();
  const reasons = useRejectionReasons();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function run(what: () => Promise<unknown>) {
    setBusy(true);
    setRefused(null);
    try {
      await what();
      reasons.reload();
      return true;
    } catch (error) {
      setRefused(sentenceOf(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const offer = (id: string, active: boolean) =>
    run(() => gateway.reasons.update(id, { active }));

  const switchedOn = reasons.items.filter((reason) => reason.active).length;

  return (
    <HiringSettingsShell title="Rejection reasons">
      <div className="flex flex-col gap-2">
        <AddName
          label="New reason"
          placeholder="Did not meet the must-haves"
          maxLength={120}
          button="Add reason"
          busy={busy}
          onAdd={(label) => run(() => gateway.reasons.create(label))}
        />
        <Refusal>{refused}</Refusal>
      </div>

      <LoadState
        loading={reasons.loading}
        subject="the reasons"
        error={reasons.error}
        onRetry={reasons.reload}
        skeleton="list"
      >
        {reasons.items.length === 0 ? (
          <EmptyState
            mood="nothing"
            title="No reasons yet"
            description="Until there is one, nobody can be turned down."
          />
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {reasons.items.map((reason) => (
              <li
                key={reason.id}
                className="flex min-h-14 flex-wrap items-center gap-3 py-2 text-body-sm"
              >
                {renaming === reason.id ? (
                  <RenameRow
                    name={reason.label}
                    maxLength={120}
                    busy={busy}
                    onCancel={() => setRenaming(null)}
                    onSave={(label) =>
                      void run(() =>
                        gateway.reasons.update(reason.id, { label }),
                      ).then((ok) => {
                        if (ok) setRenaming(null);
                      })
                    }
                  />
                ) : (
                  <>
                    <div className="min-w-48 flex-1">
                      <p className="font-medium text-ink">{reason.label}</p>
                      {!reason.active && (
                        <StatusLine tone="quiet">Not offered</StatusLine>
                      )}
                      {Boolean(reason.uses) && (
                        <p className="text-muted">
                          Given to {reason.uses}{" "}
                          {reason.uses === 1 ? "person" : "people"}
                        </p>
                      )}
                    </div>
                    <RowActions
                      label={`More for ${reason.label}`}
                      items={[
                        {
                          label: "Rename",
                          onSelect: () => setRenaming(reason.id),
                        },
                        {
                          label: "Stop offering it",
                          hint: "Nobody already turned down changes.",
                          available: reason.active && switchedOn > 1,
                          onSelect: () => void offer(reason.id, false),
                        },
                        {
                          label: "Offer it again",
                          available: !reason.active,
                          disabled: busy,
                          onSelect: () => void offer(reason.id, true),
                        },
                      ]}
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {switchedOn === 1 && (
          <p className="mt-3 text-body-sm text-muted">
            One reason has to stay on, or nobody could be turned down.
          </p>
        )}
      </LoadState>
    </HiringSettingsShell>
  );
}
