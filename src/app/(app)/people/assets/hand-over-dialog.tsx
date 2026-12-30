"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Field,
  Input,
  Modal,
  SearchPicker,
  Select,
  Textarea,
  type PickerOption,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { useEmployeeSearch } from "@/lib/store/employees-api";
import {
  CONDITIONS,
  CONDITION_LABEL,
  today,
  type AssetCondition,
  type EquipmentItem,
  type HandOverInput,
} from "@/lib/store/assets";
import { useOrgTimezone } from "@/lib/store/session";

/**
 * Hand a piece of equipment to somebody: who, when, and in what condition.
 *
 * The date can be put back, because a handover on Friday gets written down on
 * Monday. The condition is asked for here and again on the way back; the
 * difference between the two is the evidence for "it was fine when I got it".
 */
export function HandOverDialog({
  item,
  open,
  onClose,
  onHandOver,
}: {
  item: EquipmentItem;
  open: boolean;
  onClose: () => void;
  onHandOver: (input: HandOverInput, who: string) => Promise<void>;
}) {
  const search = useEmployeeSearch();
  const timeZone = useOrgTimezone();

  const [person, setPerson] = useState<PickerOption | null>(null);
  const [assignedOn, setAssignedOn] = useState(today(timeZone));
  const [condition, setCondition] = useState<AssetCondition>(item.condition);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function submit() {
    if (!person) return;
    setBusy(true);
    setRefusal(null);
    try {
      await onHandOver(
        {
          employeeId: person.value,
          assignedOn,
          condition,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
        person.label,
      );
      onClose();
    } catch (error) {
      /* If somebody already has it the API says who, which is the most useful
         thing the register ever says. */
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
      title={`Hand over ${item.name}`}
      description={[item.tag, item.kind].filter(Boolean).join(" · ")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={person === null}
            onClick={() => void submit()}
          >
            Hand it over
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Who is taking it">
          <SearchPicker
            selected={person}
            onSelect={setPerson}
            onQueryChange={search.search}
            options={search.options}
            pending={search.pending}
            failed={search.failed}
            onRetry={search.retry}
            more={search.more}
            placeholder="Search for somebody"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Handed over on">
            <Input
              type="date"
              value={assignedOn}
              max={today(timeZone)}
              onChange={(event) => setAssignedOn(event.target.value)}
            />
          </Field>
          <Field label="Condition">
            <Select
              value={condition}
              onChange={(event) =>
                setCondition(event.target.value as AssetCondition)
              }
            >
              {CONDITIONS.map((value) => (
                <option key={value} value={value}>
                  {CONDITION_LABEL[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="Note" optional>
          <Textarea
            rows={2}
            value={note}
            placeholder="Charger and case included."
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {refusal && <Callout tone="danger">{refusal}</Callout>}
      </div>
    </Modal>
  );
}
