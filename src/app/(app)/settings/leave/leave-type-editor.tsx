"use client";

import { useState } from "react";
import {
  Button,
  Disclosure,
  Field,
  FieldRow,
  Input,
  Modal,
  Select,
  Switch,
} from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import {
  ACCRUAL_LABEL,
  WHO_LABEL,
  wholeDays,
  type Accrual,
  type LeaveTypeAnswers,
  type LeaveTypeChange,
} from "./leave-model";

const NOT_DAYS = "Use a whole number of days, up to 365.";

/**
 * Changing one leave type.
 *
 * Four answers, and the rules about asking for it under "More". One Save sends
 * only what changed, in one request.
 *
 * ## The supporting file is a switch, not a choice of three
 *
 * On is Required and off is Optional. Nothing in the product treats "not asked
 * for" and "optional" differently, so the third word described a difference
 * nobody could see. "Longer than N days" is strictly longer: 2 means a sick note
 * from the third day. An empty box is a request of any length.
 *
 * Where nothing could keep a file (`offersFile` false) the switch is not here:
 * asking for a certificate nobody can attach helps nobody. A type that already
 * requires one still shows it, so it can be switched off.
 *
 * ## The reason switch is only drawn over an answer
 *
 * `reasonRequired` is null where the server did not send the setting. A switch
 * over nothing would look saved and change no booking.
 */
export function LeaveTypeEditor({
  type,
  offersFile,
  asksForReasons,
  open,
  onClose,
  onSave,
}: {
  type: LeaveTypeAnswers;
  offersFile: boolean;
  /** False in the demo, which keeps neither rule. */
  asksForReasons: boolean;
  open: boolean;
  onClose: () => void;
  /** Rejects with the reason it was refused. */
  onSave: (change: LeaveTypeChange) => Promise<void>;
}) {
  const [entitled, setEntitled] = useState(String(type.entitled));
  const [accrual, setAccrual] = useState<Accrual>(type.accrual);
  const [carry, setCarry] = useState(String(type.carryOverMax));
  const [who, setWho] = useState<LeaveTypeAnswers["eligibleGender"]>(
    type.eligibleGender,
  );
  const [notice, setNotice] = useState(String(type.minNoticeDays));
  const [reason, setReason] = useState(type.reasonRequired);
  const wasRequired = type.attachmentPolicy === "REQUIRED";
  const [file, setFile] = useState(wasRequired);
  const [over, setOver] = useState(
    type.attachmentRequiredOverDays === null
      ? ""
      : String(type.attachmentRequiredOverDays),
  );
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const days = wholeDays(entitled);
  const carried = wholeDays(carry);
  const ahead = wholeDays(notice);
  const overDays = over.trim() === "" ? null : wholeDays(over);
  const overBad = file && over.trim() !== "" && overDays === null;
  const tooMuch = days !== null && carried !== null && carried > days;

  const change: LeaveTypeChange = {
    ...(days !== null && days !== type.entitled ? { entitled: days } : {}),
    ...(accrual !== type.accrual ? { accrual } : {}),
    ...(carried !== null && carried !== type.carryOverMax
      ? { carryOverMax: carried }
      : {}),
    ...(who !== type.eligibleGender ? { eligibleGender: who } : {}),
    ...(ahead !== null && ahead !== type.minNoticeDays
      ? { minNoticeDays: ahead }
      : {}),
    ...(reason !== null && reason !== type.reasonRequired
      ? { reasonRequired: reason }
      : {}),
    ...(file !== wasRequired
      ? { attachmentPolicy: file ? "REQUIRED" : "OPTIONAL" }
      : {}),
    ...(file &&
    !overBad &&
    overDays !== (wasRequired ? type.attachmentRequiredOverDays : null)
      ? { attachmentRequiredOverDays: overDays }
      : {}),
  };
  const changed = Object.keys(change).length > 0;
  const ready =
    days !== null &&
    carried !== null &&
    ahead !== null &&
    !tooMuch &&
    !overBad &&
    changed;

  const save = async () => {
    setSaving(true);
    setRefused(null);
    try {
      await onSave(change);
    } catch (caught) {
      setRefused(reasonOf(caught));
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={type.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={!ready}
            loading={saving}
            onClick={() => void save()}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <FieldRow phone="pair">
          <Field
            label="Days a year"
            error={days === null ? NOT_DAYS : undefined}
          >
            <Input
              inputMode="numeric"
              value={entitled}
              onChange={(e) => setEntitled(e.target.value)}
            />
          </Field>
          <Field
            label="Carried over, at most"
            error={
              carried === null
                ? NOT_DAYS
                : tooMuch
                  ? "No more than the days a year."
                  : undefined
            }
          >
            <Input
              inputMode="numeric"
              value={carry}
              onChange={(e) => setCarry(e.target.value)}
            />
          </Field>
        </FieldRow>
        <Field label="Days are given">
          <Select
            value={accrual}
            onChange={(e) => setAccrual(e.target.value as Accrual)}
          >
            {(Object.keys(ACCRUAL_LABEL) as Accrual[]).map((option) => (
              <option key={option} value={option}>
                {ACCRUAL_LABEL[option]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Who gets it">
          <Select
            value={who ?? ""}
            onChange={(e) =>
              setWho(
                e.target.value === ""
                  ? null
                  : (e.target.value as "female" | "male" | "other"),
              )
            }
          >
            <option value="">Everyone</option>
            {(["female", "male", "other"] as const).map((option) => (
              <option key={option} value={option}>
                {WHO_LABEL[option]}
              </option>
            ))}
          </Select>
        </Field>

        <Disclosure title="More" region={false}>
          <div className="flex flex-col gap-5">
            <Field
              label="Notice needed, in days"
              help="Days before the first day off. 0 means no notice."
              error={ahead === null ? NOT_DAYS : undefined}
            >
              <Input
                inputMode="numeric"
                className="max-w-32"
                value={notice}
                onChange={(e) => setNotice(e.target.value)}
              />
            </Field>
            {asksForReasons && reason !== null && (
              <Switch
                label="Ask for a reason"
                checked={reason}
                onChange={(e) => setReason(e.target.checked)}
              />
            )}
            {offersFile && (
              <div className="flex flex-col gap-3">
                <Switch
                  label="Ask for a supporting file"
                  checked={file}
                  onChange={(e) => setFile(e.target.checked)}
                />
                {file && (
                  <Field
                    label="Only when longer than, in days"
                    help="Leave it empty to ask every time."
                    error={overBad ? NOT_DAYS : undefined}
                  >
                    <Input
                      inputMode="numeric"
                      className="max-w-32"
                      placeholder="Any length"
                      value={over}
                      onChange={(e) => setOver(e.target.value)}
                    />
                  </Field>
                )}
              </div>
            )}
          </div>
        </Disclosure>

        {(change.entitled !== undefined || change.accrual !== undefined) && (
          <p className="text-body-sm text-muted">
            Everybody&rsquo;s balance changes as soon as you save.
          </p>
        )}
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
