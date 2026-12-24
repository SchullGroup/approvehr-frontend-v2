"use client";

import { useState } from "react";
import { Field, Input } from "@/components/ui";
import { SettingRow } from "@/components/settings/setting-rows";
import { useOpened } from "@/components/payroll/use-opened";
import { useFeatureSettings } from "@/lib/store/features";
import { SettingDialog } from "./setting-dialog";

/**
 * How long the work behind a final rating is kept.
 *
 * A manager's rating is read beside the finished work the person did in the period,
 * and that list is read live. For a company that sets a time here, the list as it
 * stood on the day a rating was made final is kept with it, and removed when the
 * time ends. A rating that is disputed keeps it a full period longer. It is evidence
 * to read, and no score reads it.
 *
 * **Nothing is kept until a company chooses, and no figure is suggested.** How long
 * personal data about somebody's work may be held is a decision for the company and
 * its legal advice, so the box is empty and the form says so. `null` is a company's
 * own answer, "keep nothing"; `undefined` is a server that has not said, and then
 * there is no row.
 *
 * What is kept, and what never is, is said in the form and not behind an icon: it is
 * read before the button that starts keeping it, whose words say for how long.
 */

const plural = (n: number): string =>
  `${String(n)} ${n === 1 ? "month" : "months"}`;

export function WorkRecordRow() {
  const features = useFeatureSettings();
  const editing = useOpened<true>();
  const months = features.workEvidenceMonths;
  if (months === undefined) return null;

  return (
    <>
      <SettingRow
        label="Work kept with a final rating"
        value={months === null ? "Not kept" : `For ${plural(months)}`}
        onOpen={features.editable ? () => editing.show(true) : undefined}
      />
      {editing.about && (
        <WorkRecordDialog
          key={editing.key}
          open={editing.open}
          months={months}
          onClose={editing.close}
          onSave={features.setWorkEvidenceMonths}
        />
      )}
    </>
  );
}

function WorkRecordDialog({
  open,
  months,
  onClose,
  onSave,
}: {
  open: boolean;
  months: number | null;
  onClose: () => void;
  onSave: (months: number | null) => Promise<unknown>;
}) {
  const [text, setText] = useState(months === null ? "" : String(months));
  const [marked, setMarked] = useState(false);
  const next = text.trim() === "" ? null : Number(text);
  const valid =
    next === null || (Number.isInteger(next) && next >= 1 && next <= 120);

  return (
    <SettingDialog
      open={open}
      onClose={onClose}
      title="Work kept with a final rating"
      applies="Applies to ratings made final from now on. Records already kept stay until their own date."
      saveLabel={
        !valid || next === months
          ? "Save"
          : next === null
            ? "Stop keeping it"
            : `Keep it for ${plural(next)}`
      }
      check={() => {
        setMarked(!valid);
        return valid;
      }}
      save={() => (next === months ? null : onSave(next))}
    >
      <Field
        label="Months to keep"
        optional
        {...(marked && !valid
          ? { error: "Enter a whole number from 1 to 120." }
          : {})}
      >
        <Input
          inputMode="numeric"
          className="w-32"
          value={text}
          placeholder="Not kept"
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <p className="text-body-sm text-body">
        Kept: which tasks the person finished in the period, when, whether on
        time, and who set them. Never kept: task titles, descriptions, comments
        or files. Only people who can read the review see it, and it never
        changes a score.
      </p>
      <p className="text-body-sm text-body">
        Check with your legal adviser how long to keep it.
      </p>
    </SettingDialog>
  );
}
