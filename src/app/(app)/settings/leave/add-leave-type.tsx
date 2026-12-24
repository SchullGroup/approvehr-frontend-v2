"use client";

import { useState } from "react";
import { Button, Field, Input, Modal, Select, Switch } from "@/components/ui";
import { Refusal } from "@/components/settings/setting-rows";
import { ApiError } from "@/lib/api/client";
import type { NewLeaveType } from "@/lib/api/leave";
import {
  ACCRUAL_LABEL,
  LOCAL_TO_WIRE,
  wholeDays,
  type Accrual,
} from "./leave-model";

/** What a refusal is about, so a typed name is never blamed for a setting. */
type AddError = { where: "name" | "reason" | "file" | "form"; message: string };

/**
 * Where the API's own sentence belongs. A duplicate name is a conflict, and
 * goes under the name.
 */
function placed(caught: unknown): AddError {
  if (!(caught instanceof ApiError))
    return { where: "form", message: "That did not save. Try again." };
  const file = caught.messageFor("attachmentPolicy");
  if (file) return { where: "file", message: file };
  const reason = caught.messageFor("reasonRequired");
  if (reason) return { where: "reason", message: reason };
  const named =
    caught.messageFor("name") ??
    (caught.status === 409 ? caught.message : undefined);
  if (named) return { where: "name", message: named };
  return { where: "form", message: caught.message };
}

/**
 * Add a leave type of the company's own.
 *
 * Both switches start on, and both answers are always sent: what was on screen
 * is what is stored, never the API's default. Where nothing could keep a file
 * the file switch is not here. "Not known yet" is not "no": the answer can land
 * after this opens, so it is read live rather than copied into state.
 *
 * The screen gives this a new `key` each time it opens, so it always starts
 * blank and never changes while it closes.
 */
export function AddLeaveType({
  open,
  filesAvailable: available,
  onClose,
  onSave,
}: {
  open: boolean;
  /** Whether a file could be attached at all. Null is not known. */
  filesAvailable: boolean | null;
  onClose: () => void;
  onSave: (input: NewLeaveType) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [days, setDays] = useState("5");
  /* On screen, because the server would otherwise choose "a little each month"
     and somebody's first request in January would be refused for no reason they
     could see. */
  const [given, setGiven] = useState<Accrual>("annual_upfront");
  const [askReason, setAskReason] = useState(true);
  const [askFile, setAskFile] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AddError | null>(null);

  const noFiles = available === false;
  const trimmed = name.trim();
  const entitledDays = wholeDays(days);
  const at = (where: AddError["where"]) =>
    error?.where === where ? error.message : undefined;

  async function save() {
    if (entitledDays === null) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({
        name: trimmed,
        entitledDays,
        accrual: LOCAL_TO_WIRE[given],
        reasonRequired: askReason,
        attachmentPolicy: askFile && !noFiles ? "REQUIRED" : "OPTIONAL",
      });
    } catch (caught) {
      setError(placed(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Add a leave type"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={trimmed.length < 2 || entitledDays === null}
            loading={busy}
            onClick={() => void save()}
          >
            Add leave type
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Name" error={at("name")}>
          <Input
            value={name}
            autoFocus
            placeholder="Study leave"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Days a year"
          error={
            entitledDays === null
              ? "Use a whole number of days, up to 365."
              : undefined
          }
        >
          <Input
            inputMode="numeric"
            className="max-w-32"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </Field>
        <Field label="Days are given">
          <Select
            value={given}
            onChange={(e) => setGiven(e.target.value as Accrual)}
          >
            {(Object.keys(ACCRUAL_LABEL) as Accrual[]).map((option) => (
              <option key={option} value={option}>
                {ACCRUAL_LABEL[option]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-col gap-1.5">
          <Switch
            label="Ask for a reason"
            checked={askReason}
            onChange={(e) => setAskReason(e.target.checked)}
          />
          <Refusal>{at("reason")}</Refusal>
        </div>
        {!noFiles && (
          <div className="flex flex-col gap-1.5">
            <Switch
              label="Ask for a supporting file"
              checked={askFile}
              onChange={(e) => setAskFile(e.target.checked)}
            />
            <Refusal>{at("file")}</Refusal>
          </div>
        )}
        <Refusal>{at("form")}</Refusal>
      </div>
    </Modal>
  );
}
