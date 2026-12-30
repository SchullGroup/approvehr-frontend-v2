"use client";

import { useState } from "react";
import { Button, Field, Input, Modal, Select, Switch } from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type {
  ApiAttendanceDevice,
  ApiWorkLocation,
} from "@/lib/api/attendance";

/**
 * Adding or editing one terminal.
 *
 * The serial number is frozen once it is added. It is what the agent sends to
 * say which machine a delivery came from, so changing it would silently stop
 * every delivery, and the API has no route to. Editing shows it, greyed, so it
 * can be compared with the sticker.
 *
 * The office matters because a tap takes its place of work from the terminal
 * that recorded it.
 *
 * "Accepting deliveries" is not the same as switching a terminal off. This is for
 * a unit away being repaired; switching off is the deliberate one, on the row.
 *
 * The screen gives this a new `key` each time it opens.
 */
export type DeviceDraft = {
  serialNumber: string;
  label: string;
  /** `null` detaches the office; a string sets it. */
  workLocationId: string | null;
  active: boolean;
};

export function DeviceForm({
  device,
  locations,
  open,
  onClose,
  onSave,
}: {
  /** Null when adding. */
  device: ApiAttendanceDevice | null;
  locations: ApiWorkLocation[];
  open: boolean;
  onClose: () => void;
  /** Rejects with the reason it was refused. */
  onSave: (draft: DeviceDraft) => Promise<void>;
}) {
  const [serial, setSerial] = useState(device?.serialNumber ?? "");
  const [name, setName] = useState(device?.label ?? "");
  const [office, setOffice] = useState(device?.workLocationId ?? "");
  const [active, setActive] = useState(device?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const serialNumber = serial.trim();
  const label = name.trim();

  async function save() {
    setBusy(true);
    setRefused(null);
    try {
      await onSave({
        serialNumber,
        label,
        workLocationId: office === "" ? null : office,
        active,
      });
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={device ? device.label : "Add a terminal"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={label === "" || (!device && serialNumber === "")}
            loading={busy}
            onClick={() => void save()}
          >
            {device ? "Save" : "Add terminal"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Name">
          <Input
            value={name}
            autoFocus
            placeholder="Front gate"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Serial number"
          help={
            device
              ? "It cannot be changed: it is how the terminal is recognised."
              : "Copy it exactly from the sticker on the unit. It is how the terminal is recognised."
          }
        >
          <Input
            value={serial}
            disabled={device !== null}
            placeholder="ZK-4500-A1938274"
            onChange={(e) => setSerial(e.target.value)}
          />
        </Field>
        <Field
          optional
          label="Office"
          help="A tap on this terminal counts as a day worked at this office."
        >
          <Select value={office} onChange={(e) => setOffice(e.target.value)}>
            <option value="">Not set</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </Select>
        </Field>
        {device && (
          <Switch
            label="Accepting deliveries"
            {...(active
              ? {}
              : {
                  description:
                    "Off, everything it sends is refused. It keeps its own record and sends it all when you turn this back on.",
                })}
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
        )}
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
