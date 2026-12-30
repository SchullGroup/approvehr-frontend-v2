"use client";

import { useState } from "react";
import { Button, Field, Modal, Textarea } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { useRepairActions } from "@/lib/store/assets";

/** The API's own floor: "it is broken" is a report somebody has to chase. */
const ENOUGH = 10;

/** Reporting a fault, from the person holding the broken thing. */
export function ReportFaultDialog({
  item,
  open,
  onClose,
}: {
  item: { id: string; name: string };
  open: boolean;
  onClose: () => void;
}) {
  const [fault, setFault] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { report } = useRepairActions();

  const submit = async () => {
    if (fault.trim().length < ENOUGH) {
      setError("Say a little more, so somebody can fix it.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await report(item.id, fault.trim());
      onClose();
    } catch (caught) {
      /* The API knows whether this item already has an open report. */
      setError(
        caught instanceof ApiError
          ? caught.message
          : "That did not go through. Try again in a moment.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Report a fault"
      description={item.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={fault.trim() === ""}
            onClick={() => void submit()}
          >
            Report it
          </Button>
        </>
      }
    >
      <Field label="What is wrong with it" {...(error ? { error } : {})}>
        <Textarea
          value={fault}
          rows={4}
          autoFocus
          onChange={(event) => {
            setFault(event.target.value);
            setError(null);
          }}
          placeholder="The screen flickers whenever it is unplugged."
        />
      </Field>
    </Modal>
  );
}
