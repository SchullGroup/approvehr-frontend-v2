"use client";

import { useState } from "react";
import { Button, Field, Input, Modal, Select } from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import { PRIORITY } from "@/app/(app)/help/ticket-labels";
import {
  helpdeskApi,
  type ApiSlaPolicy,
  type TicketPriority,
} from "@/lib/api/helpdesk";

/* The API's own three. */
const PRIORITIES: TicketPriority[] = ["LOW", "NORMAL", "HIGH"];

/**
 * Add or edit one reply target. Hours in the form and minutes on the wire, and
 * both are working hours: the clock stops overnight and on holidays, so a form
 * that took a number and said nothing would have somebody promise two hours and
 * mean Monday morning.
 *
 * The panel gives it a new `key` each time it opens.
 */
export function TargetForm({
  policy,
  open,
  onClose,
  onSaved,
}: {
  policy: ApiSlaPolicy | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(policy?.name ?? "");
  const [priority, setPriority] = useState<TicketPriority>(
    policy?.priority ?? "NORMAL",
  );
  const [replyHours, setReplyHours] = useState(
    policy ? String(policy.firstResponseMinutes / 60) : "4",
  );
  const [finishHours, setFinishHours] = useState(
    policy ? String(policy.resolutionMinutes / 60) : "16",
  );
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const reply = Number(replyHours) * 60;
  const finish = Number(finishHours) * 60;
  const usable = (minutes: number) => Number.isFinite(minutes) && minutes >= 1;
  /* The API's own rule, said before it refuses. */
  const crossed = usable(reply) && usable(finish) && finish < reply;

  const save = async () => {
    setBusy(true);
    setRefused(null);
    const body = {
      name: name.trim(),
      priority,
      firstResponseMinutes: Math.round(reply),
      resolutionMinutes: Math.round(finish),
    };
    try {
      if (policy) await helpdeskApi.updateSla(policy.id, body);
      else await helpdeskApi.createSla(body);
      onSaved();
    } catch (caught) {
      setRefused(reasonOf(caught));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={policy ? policy.name : "Add a reply target"}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            disabled={
              name.trim().length < 2 ||
              !usable(reply) ||
              !usable(finish) ||
              crossed
            }
            loading={busy}
            onClick={() => void save()}
          >
            {policy ? "Save" : "Add target"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Name">
          <Input
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            placeholder="Standard"
          />
        </Field>
        <Field label="Which requests">
          <Select
            value={priority}
            onChange={(event) =>
              setPriority(event.target.value as TicketPriority)
            }
          >
            {PRIORITIES.map((option) => (
              <option key={option} value={option}>
                {PRIORITY[option].label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Reply within (hours)">
            <Input
              type="number"
              min={0.25}
              step={0.25}
              inputMode="decimal"
              value={replyHours}
              onChange={(event) => setReplyHours(event.target.value)}
            />
          </Field>
          <Field label="Finish within (hours)">
            <Input
              type="number"
              min={0.25}
              step={0.25}
              inputMode="decimal"
              value={finishHours}
              onChange={(event) => setFinishHours(event.target.value)}
            />
          </Field>
        </div>
        <p className="text-body-sm text-muted">
          {crossed
            ? "The time to finish cannot be shorter than the time to reply."
            : "Working hours only, so eight hours is the next working day."}
        </p>
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
