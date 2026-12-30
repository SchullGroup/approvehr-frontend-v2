"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  Input,
  Modal,
  Textarea,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  today,
  type EquipmentItem,
  type RepairInput,
} from "@/lib/store/assets";
import { useOrgTimezone } from "@/lib/store/session";

/**
 * Log a repair, one that has just started or one that is already over: most get
 * written down afterwards, so the day it finished is here too.
 *
 * Sending something to be fixed does not take it off the holder's record, and
 * the form says so before the button. Otherwise somebody learns it from their
 * exit checklist.
 */
export function RepairDialog({
  item,
  open,
  onClose,
  onLog,
}: {
  item: EquipmentItem;
  open: boolean;
  onClose: () => void;
  onLog: (input: RepairInput) => Promise<void>;
}) {
  const timeZone = useOrgTimezone();
  const [description, setDescription] = useState("");
  const [startedOn, setStartedOn] = useState(today(timeZone));
  const [completedOn, setCompletedOn] = useState("");
  const [cost, setCost] = useState("");
  const [vendor, setVendor] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const costNumber = cost.trim() === "" ? null : Number(cost);
  const costInvalid =
    costNumber !== null && (Number.isNaN(costNumber) || costNumber < 0);
  const datesWrong = completedOn !== "" && completedOn < startedOn;
  const ready = description.trim().length >= 3 && !costInvalid && !datesWrong;

  async function submit() {
    setBusy(true);
    setRefusal(null);
    try {
      await onLog({
        description: description.trim(),
        startedOn,
        ...(completedOn ? { completedOn } : {}),
        ...(costNumber === null ? {} : { cost: costNumber }),
        ...(vendor.trim() ? { vendor: vendor.trim() } : {}),
      });
      onClose();
    } catch (error) {
      setRefusal(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const consequence = item.holder
    ? `${item.holder.name} still has it on their record while it is being fixed.`
    : completedOn === ""
      ? "Nobody can be given it until it is fixed."
      : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Log a repair to ${item.name}`}
      {...(consequence ? { description: consequence } : {})}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void submit()}
          >
            Log the repair
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="What is being fixed">
          <Textarea
            rows={2}
            autoFocus
            value={description}
            placeholder="Cracked screen"
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Who is fixing it" optional>
            <Input
              value={vendor}
              placeholder="Computer Village, Ikeja"
              onChange={(event) => setVendor(event.target.value)}
            />
          </Field>
          <Field
            label="Cost in naira"
            optional
            {...(costInvalid ? { error: "Enter a figure like 145000." } : {})}
          >
            <Input
              inputMode="decimal"
              value={cost}
              placeholder="145000"
              onChange={(event) => setCost(event.target.value)}
            />
          </Field>
          <Field label="Went in on">
            <Input
              type="date"
              value={startedOn}
              max={today(timeZone)}
              onChange={(event) => setStartedOn(event.target.value)}
            />
          </Field>
          <Field
            label="Finished on"
            optional
            {...(datesWrong
              ? { error: "It cannot be finished before it went in." }
              : {})}
          >
            <Input
              type="date"
              value={completedOn}
              min={startedOn}
              max={today(timeZone)}
              onChange={(event) => setCompletedOn(event.target.value)}
            />
          </Field>
        </div>
        {refusal && <Callout tone="danger">{refusal}</Callout>}
      </div>
    </Modal>
  );
}
