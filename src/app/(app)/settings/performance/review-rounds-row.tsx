"use client";

import { useState } from "react";
import { Field, Select } from "@/components/ui";
import { SettingRow } from "@/components/settings/setting-rows";
import { useOpened } from "@/components/payroll/use-opened";
import { useFeatureSettings } from "@/lib/store/features";
import { SettingDialog } from "./setting-dialog";

/**
 * How many times HR may send one manager's appraisal to the person it is about, for
 * a comment, more information or files.
 *
 * From 1 to 5, two for a company that has chosen nothing. The count is per
 * appraisal, across its whole life. The server refuses a send past it in its own
 * words; this is only where the number is chosen.
 *
 * `reviewRoundLimit` is `null` when the server has not said, and then there is no
 * row.
 */
const LABEL = "Times HR can send an appraisal to the employee";
const CHOICES = [1, 2, 3, 4, 5] as const;

const times = (n: number): string => (n === 1 ? "Once" : `${String(n)} times`);

export function ReviewRoundsRow() {
  const features = useFeatureSettings();
  const editing = useOpened<true>();
  const limit = features.reviewRoundLimit;
  if (limit === null) return null;

  return (
    <>
      <SettingRow
        label={LABEL}
        value={times(limit)}
        onOpen={features.editable ? () => editing.show(true) : undefined}
      />
      {editing.about && (
        <ReviewRoundsDialog
          key={editing.key}
          open={editing.open}
          limit={limit}
          onClose={editing.close}
          onSave={features.setReviewRoundLimit}
        />
      )}
    </>
  );
}

function ReviewRoundsDialog({
  open,
  limit,
  onClose,
  onSave,
}: {
  open: boolean;
  limit: number;
  onClose: () => void;
  onSave: (limit: number) => Promise<unknown>;
}) {
  const [next, setNext] = useState(limit);
  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title="Sending an appraisal to the employee"
      applies="It doesn't change anything already sent."
      save={() => (next === limit ? null : onSave(next))}
    >
      <p className="text-body-sm text-body">
        HR can send a manager&apos;s appraisal to the person it is about for a
        comment or files, and it comes back to HR.
      </p>
      <Field label="How many times for one appraisal" className="w-48">
        <Select
          value={String(next)}
          onChange={(event) => setNext(Number(event.target.value))}
        >
          {CHOICES.map((n) => (
            <option key={n} value={n}>
              {times(n)}
            </option>
          ))}
        </Select>
      </Field>
    </SettingDialog>
  );
}
