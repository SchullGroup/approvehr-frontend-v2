"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Disclosure,
  Field,
  Input,
  Modal,
  Picker,
  SearchPicker,
  Select,
  Textarea,
  type PickerOption,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  CONDITIONS,
  CONDITION_LABEL,
  today,
  type AssetCondition,
  type EquipmentItem,
  type EquipmentKind,
  type ItemInput,
  type ItemPatch,
} from "@/lib/store/assets";
import { useDepartments } from "@/lib/store/departments";
import { useEmployeeSearch } from "@/lib/store/employees-api";
import { useOrgTimezone } from "@/lib/store/session";
import { useWorkLocations } from "@/lib/store/work-locations";

/**
 * Add or edit one piece of equipment.
 *
 * What it is and its tag are all it needs. The rest is under "More details", so
 * an owner with thirty laptops does not give up on the first one.
 *
 * "Who has it" is only here while adding, and makes the same write as
 * `HandOverDialog`. Moving something that already has a history happens on the
 * item, where that history can be seen. Where it stands is never typed: it
 * follows from handing over, taking back and fixing.
 */
export function ItemForm({
  item,
  open,
  kinds,
  onCreateKind,
  onClose,
  onCreate,
  onSave,
}: {
  /** Left out to add one. */
  item?: EquipmentItem | null;
  open: boolean;
  kinds: EquipmentKind[];
  /** Opens the add-a-kind dialog over this form, which keeps what was typed. */
  onCreateKind?: () => void;
  onClose: () => void;
  onCreate?: (
    input: ItemInput,
    assignTo?: { employeeId: string; name: string },
  ) => Promise<void>;
  onSave?: (patch: ItemPatch) => Promise<void>;
}) {
  const editing = item != null;
  const timeZone = useOrgTimezone();
  const departments = useDepartments();
  const locations = useWorkLocations();
  const search = useEmployeeSearch();

  const [tag, setTag] = useState(item?.tag ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [person, setPerson] = useState<PickerOption | null>(null);
  const [kindId, setKindId] = useState(item?.kindId ?? "");
  const [departmentId, setDepartmentId] = useState(item?.departmentId ?? "");
  const [workLocationId, setWorkLocationId] = useState(
    item?.workLocationId ?? "",
  );
  const [make, setMake] = useState(item?.make ?? "");
  const [model, setModel] = useState(item?.model ?? "");
  const [serialNumber, setSerialNumber] = useState(item?.serialNumber ?? "");
  const [purchasedOn, setPurchasedOn] = useState(item?.purchasedOn ?? "");
  const [cost, setCost] = useState(
    item?.cost === null || item?.cost === undefined ? "" : String(item.cost),
  );
  const [condition, setCondition] = useState<AssetCondition>(
    item?.condition ?? "GOOD",
  );
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  /* An empty box means "nobody knows", which is not zero. */
  const costNumber = cost.trim() === "" ? null : Number(cost);
  const costInvalid =
    costNumber !== null && (Number.isNaN(costNumber) || costNumber < 0);

  const ready =
    tag.trim().length > 0 && name.trim().length >= 2 && !costInvalid;

  async function submit() {
    setBusy(true);
    setRefusal(null);
    try {
      if (editing && onSave) {
        await onSave({
          tag: tag.trim(),
          name: name.trim(),
          kindId: kindId === "" ? null : kindId,
          departmentId: departmentId === "" ? null : departmentId,
          workLocationId: workLocationId === "" ? null : workLocationId,
          make: make.trim() === "" ? null : make.trim(),
          model: model.trim() === "" ? null : model.trim(),
          serialNumber: serialNumber.trim() === "" ? null : serialNumber.trim(),
          purchasedOn: purchasedOn === "" ? null : purchasedOn,
          cost: costNumber,
          condition,
          notes: notes.trim() === "" ? null : notes.trim(),
        });
      } else if (onCreate) {
        await onCreate(
          {
            tag: tag.trim(),
            name: name.trim(),
            ...(kindId ? { kindId } : {}),
            ...(departmentId ? { departmentId } : {}),
            ...(workLocationId ? { workLocationId } : {}),
            ...(make.trim() ? { make: make.trim() } : {}),
            ...(model.trim() ? { model: model.trim() } : {}),
            ...(serialNumber.trim()
              ? { serialNumber: serialNumber.trim() }
              : {}),
            ...(purchasedOn ? { purchasedOn } : {}),
            ...(costNumber === null ? {} : { cost: costNumber }),
            condition,
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          },
          person ? { employeeId: person.value, name: person.label } : undefined,
        );
      }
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

  const conditionField = (
    <Field label="Condition">
      <Select
        value={condition}
        onChange={(event) => setCondition(event.target.value as AssetCondition)}
      >
        {CONDITIONS.map((value) => (
          <option key={value} value={value}>
            {CONDITION_LABEL[value]}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? `Edit ${item.name}` : "Add equipment"}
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
            {editing ? "Save" : "Add it"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What it is">
            <Input
              value={name}
              autoFocus={!editing}
              placeholder="HP ProBook 450"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Tag" help="The label you would read off the case.">
            <Input
              value={tag}
              placeholder="LAP-012"
              onChange={(event) => setTag(event.target.value)}
            />
          </Field>
        </div>

        <Field
          label="Kind"
          optional
          help="Decides whether it must be handed back when somebody leaves."
        >
          <Picker
            value={kindId}
            onChange={setKindId}
            placeholder="Choose a kind"
            options={kinds.map((kind) => ({
              value: kind.id,
              label: kind.returnRequired
                ? kind.name
                : `${kind.name} (nobody has to hand it back)`,
            }))}
            {...(onCreateKind
              ? {
                  onCreate: { label: "Add a new kind", onSelect: onCreateKind },
                }
              : {})}
          />
        </Field>

        {editing ? (
          conditionField
        ) : (
          <Field label="Who has it" optional>
            <SearchPicker
              selected={person}
              onSelect={(option) =>
                setPerson(option.value === "" ? null : option)
              }
              onQueryChange={search.search}
              /* The way back, once somebody has been chosen. */
              options={
                person
                  ? [{ value: "", label: "Nobody yet" }, ...search.options]
                  : search.options
              }
              pending={search.pending}
              failed={search.failed}
              onRetry={search.retry}
              more={search.more}
              placeholder="Nobody yet"
            />
          </Field>
        )}

        <Disclosure
          title="More details"
          keepMounted
          region={false}
          panelClassName="flex flex-col gap-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {!editing && conditionField}
            <Field label="Serial number">
              <Input
                value={serialNumber}
                placeholder="5CD1207QZK"
                onChange={(event) => setSerialNumber(event.target.value)}
              />
            </Field>
            <Field label="Make">
              <Input
                value={make}
                placeholder="HP"
                onChange={(event) => setMake(event.target.value)}
              />
            </Field>
            <Field label="Model">
              <Input
                value={model}
                placeholder="ProBook 450 G9"
                onChange={(event) => setModel(event.target.value)}
              />
            </Field>
            <Field label="Bought on">
              <Input
                type="date"
                value={purchasedOn}
                max={today(timeZone)}
                onChange={(event) => setPurchasedOn(event.target.value)}
              />
            </Field>
            <Field
              label="Cost in naira"
              {...(costInvalid ? { error: "Enter a figure like 780000." } : {})}
            >
              <Input
                inputMode="decimal"
                value={cost}
                placeholder="780000"
                onChange={(event) => setCost(event.target.value)}
              />
            </Field>
            {/* Where it lives and whose budget it is on. Neither follows from
                who is holding it. */}
            <Field label="Kept at">
              <Picker
                value={workLocationId}
                onChange={setWorkLocationId}
                placeholder="Choose an office"
                loading={locations.loading}
                options={locations.locations.map((place) => ({
                  value: place.id,
                  label: place.name,
                }))}
              />
            </Field>
            <Field label="Department">
              <Picker
                value={departmentId}
                onChange={setDepartmentId}
                placeholder="Choose a department"
                loading={departments.loading}
                options={departments.flat.map((unit) => ({
                  value: unit.id,
                  label: unit.name,
                }))}
              />
            </Field>
          </div>
          <Field label="Notes">
            <Textarea
              rows={2}
              value={notes}
              placeholder="Charger and sleeve included."
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </Disclosure>
        {refusal && <Callout tone="danger">{refusal}</Callout>}
      </div>
    </Modal>
  );
}
