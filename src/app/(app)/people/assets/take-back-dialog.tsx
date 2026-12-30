"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  FieldSet,
  Input,
  Modal,
  RadioCard,
  Select,
  Textarea,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  CONDITIONS,
  CONDITION_LABEL,
  dayLabel,
  today,
  type AssetCondition,
  type EquipmentItem,
  type ReturnOutcome,
  type TakeBackInput,
} from "@/lib/store/assets";
import { useOrgTimezone } from "@/lib/store/session";

/**
 * Take a piece of equipment back: fine, or broken.
 *
 * Fine puts it in the store for the next person. Broken sends it to be fixed, so
 * a cracked laptop is never handed to a new starter. The API refuses "fine" with
 * a condition of Broken; choosing broken here takes the condition field away, so
 * the two cannot contradict each other.
 */
export function TakeBackDialog({
  item,
  open,
  onClose,
  onTakeBack,
}: {
  item: EquipmentItem;
  open: boolean;
  onClose: () => void;
  onTakeBack: (input: TakeBackInput) => Promise<void>;
}) {
  const timeZone = useOrgTimezone();
  const wentOut = item.holder?.conditionOut ?? item.condition;
  const [outcome, setOutcome] = useState<ReturnOutcome>("RETURNED");
  const [condition, setCondition] = useState<AssetCondition>(
    wentOut === "DAMAGED" ? "FAIR" : wentOut,
  );
  const [returnedOn, setReturnedOn] = useState(today(timeZone));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const damaged = outcome === "DAMAGED";

  async function submit() {
    setBusy(true);
    setRefusal(null);
    try {
      await onTakeBack({
        outcome,
        returnedOn,
        ...(damaged ? {} : { condition }),
        ...(note.trim() ? { note: note.trim() } : {}),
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Take ${item.name} back`}
      {...(item.holder
        ? {
            description: `${item.holder.name} has had it since ${dayLabel(item.holder.assignedOn)}`,
          }
        : {})}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" loading={busy} onClick={() => void submit()}>
            Take it back
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FieldSet legend="How did it come back?">
          <div className="grid gap-3 sm:grid-cols-2">
            <RadioCard
              name="take-back-outcome"
              value="RETURNED"
              checked={!damaged}
              onChange={() => setOutcome("RETURNED")}
              label="Fine"
              description="It goes back in the store."
            />
            <RadioCard
              name="take-back-outcome"
              value="DAMAGED"
              checked={damaged}
              onChange={() => setOutcome("DAMAGED")}
              label="Broken"
              description="It goes to be fixed first."
            />
          </div>
        </FieldSet>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Handed back on">
            <Input
              type="date"
              value={returnedOn}
              max={today(timeZone)}
              {...(item.holder ? { min: item.holder.assignedOn } : {})}
              onChange={(event) => setReturnedOn(event.target.value)}
            />
          </Field>
          {!damaged && (
            <Field
              label="Condition"
              {...(item.holder
                ? {
                    help: `It went out ${CONDITION_LABEL[item.holder.conditionOut].toLowerCase()}.`,
                  }
                : {})}
            >
              <Select
                value={condition}
                onChange={(event) =>
                  setCondition(event.target.value as AssetCondition)
                }
              >
                {CONDITIONS.filter((value) => value !== "DAMAGED").map(
                  (value) => (
                    <option key={value} value={value}>
                      {CONDITION_LABEL[value]}
                    </option>
                  ),
                )}
              </Select>
            </Field>
          )}
        </div>

        <Field label="Note" optional>
          <Textarea
            rows={2}
            value={note}
            placeholder={
              damaged ? "Screen cracked in the car." : "Charger came back too."
            }
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {refusal && <Callout tone="danger">{refusal}</Callout>}
      </div>
    </Modal>
  );
}
