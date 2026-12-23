"use client";

import { Button } from "@/components/ui";

/**
 * Save and Discard for a page that is its own form: there only while something
 * has changed, always in reach, with a refusal beside the buttons.
 */
export function SaveBar({
  dirty,
  saving,
  refused,
  saveLabel = "Save",
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  refused: string | null;
  saveLabel?: string;
  onSave: () => void;
  onDiscard: () => void;
}) {
  if (!dirty) return null;
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface py-3">
      {refused && (
        <p
          role="alert"
          className="mr-auto min-w-48 flex-1 text-body-sm text-ink"
        >
          {refused}
        </p>
      )}
      <Button variant="ghost" disabled={saving} onClick={onDiscard}>
        Discard
      </Button>
      <Button variant="accent" loading={saving} onClick={onSave}>
        {saveLabel}
      </Button>
    </div>
  );
}
