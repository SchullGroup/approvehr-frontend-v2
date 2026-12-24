"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui";

/**
 * Save and Discard, there only while something has changed and always in reach.
 *
 * A refusal is said beside the buttons, and nothing that was typed is lost.
 */
export function SaveBar({
  dirty,
  saving,
  refused,
  onSave,
  onDiscard,
  children,
}: {
  dirty: boolean;
  saving: boolean;
  refused: ReactNode;
  onSave: () => void;
  onDiscard: () => void;
  /** A quieter thing to press, between Discard and Save. */
  children?: ReactNode;
}) {
  if (!dirty) return null;
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface py-3">
      {refused && (
        <div
          role="alert"
          className="mr-auto min-w-48 flex-1 text-body-sm font-medium text-ink"
        >
          {refused}
        </div>
      )}
      <Button variant="ghost" disabled={saving} onClick={onDiscard}>
        Discard
      </Button>
      {children}
      <Button variant="accent" loading={saving} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}
