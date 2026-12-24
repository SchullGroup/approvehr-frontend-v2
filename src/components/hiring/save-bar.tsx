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
  /** A quieter thing to press, to the left of Discard. Shown whether or not anything has changed. */
  children?: ReactNode;
}) {
  if (!dirty && !children) return null;
  return (
    <div
      className={
        dirty
          ? "sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface py-3"
          : "flex flex-wrap items-center gap-2"
      }
    >
      {dirty && refused && (
        <div
          role="alert"
          className="mr-auto min-w-48 flex-1 text-body-sm font-medium text-ink"
        >
          {refused}
        </div>
      )}
      {children}
      {dirty && (
        <>
          <Button variant="ghost" disabled={saving} onClick={onDiscard}>
            Discard
          </Button>
          <Button variant="accent" loading={saving} onClick={onSave}>
            Save
          </Button>
        </>
      )}
    </div>
  );
}
