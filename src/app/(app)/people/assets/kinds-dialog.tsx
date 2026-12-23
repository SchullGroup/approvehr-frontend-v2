"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  Checkbox,
  Field,
  Input,
  LoadState,
  Modal,
  RowActions,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  useEquipmentKinds,
  type EquipmentKind,
  type KindInput,
} from "@/lib/store/assets";

const failure = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";

/**
 * Kinds of equipment: laptop, phone, SIM card.
 *
 * Kinds exist for one switch: whether an exit checklist insists on getting the
 * thing back. A laptop has to come back, a branded backpack does not.
 *
 * Switched off, not deleted: it leaves the picker and stays on everything already
 * filed under it, which would otherwise lose the flag that says it must come back.
 */
export function KindsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { kinds, loading, error, reload, addKind, editKind } =
    useEquipmentKinds(true);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function run(id: string, work: () => Promise<unknown>) {
    setBusy(id);
    setRefusal(null);
    try {
      await work();
      return true;
    } catch (caught) {
      setRefusal(failure(caught));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function add() {
    if (name.trim().length < 2) return;
    const added = await run("new", () =>
      addKind({ name: name.trim(), returnRequired: true }),
    );
    if (added) setName("");
  }

  const live = kinds.filter((kind) => kind.active);
  const off = kinds.filter((kind) => !kind.active);

  const row = (kind: EquipmentKind) => (
    <li key={kind.id} className="flex items-center gap-4 py-3">
      <span className="min-w-0 flex-1">
        <span
          className={
            kind.active
              ? "block text-body-sm font-medium text-ink"
              : "block text-body-sm text-muted"
          }
        >
          {kind.name}
        </span>
        <span className="block text-meta text-muted">
          {kind.active
            ? kind.itemCount === 1
              ? "1 thing"
              : `${kind.itemCount} things`
            : "Switched off"}
        </span>
      </span>
      {kind.active && (
        <Checkbox
          label="Must be handed back"
          checked={kind.returnRequired}
          disabled={busy === kind.id}
          onChange={(event) => {
            const returnRequired = event.target.checked;
            void run(kind.id, () => editKind(kind.id, { returnRequired }));
          }}
        />
      )}
      <RowActions
        label={`More for ${kind.name}`}
        items={[
          {
            label: kind.active ? "Switch off" : "Switch on",
            disabled: busy === kind.id,
            onSelect: () =>
              void run(kind.id, () =>
                editKind(kind.id, { active: !kind.active }),
              ),
          },
        ]}
      />
    </li>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kinds of equipment"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <LoadState
        loading={loading}
        error={error}
        subject="the kinds of equipment"
        onRetry={reload}
        hasData={kinds.length > 0}
        skeleton="list"
      >
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Input
            aria-label="New kind of equipment"
            value={name}
            placeholder="Add a kind, like Tablet"
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            type="submit"
            variant="outline"
            className="shrink-0"
            loading={busy === "new"}
            disabled={name.trim().length < 2}
          >
            Add
          </Button>
        </form>
        {kinds.length > 0 && (
          <ul className="mt-2 divide-y divide-line">
            {[...live, ...off].map(row)}
          </ul>
        )}
      </LoadState>
      {refusal && <Callout tone="danger">{refusal}</Callout>}
    </Modal>
  );
}

/** Opened from the add form's picker, over it, so what was typed there stays. */
export function AddKindDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (input: KindInput) => Promise<unknown>;
}) {
  const [name, setName] = useState("");
  const [returnRequired, setReturnRequired] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setRefusal(null);
    try {
      await onAdd({ name: name.trim(), returnRequired });
      onClose();
    } catch (caught) {
      setRefusal(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Add a kind of equipment"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={name.trim().length < 2}
            onClick={() => void submit()}
          >
            Add it
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name">
          <Input
            value={name}
            autoFocus
            placeholder="Tablet"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Checkbox
          label="Must be handed back when somebody leaves"
          checked={returnRequired}
          onChange={(event) => setReturnRequired(event.target.checked)}
        />
        {refusal && <Callout tone="danger">{refusal}</Callout>}
      </div>
    </Modal>
  );
}
