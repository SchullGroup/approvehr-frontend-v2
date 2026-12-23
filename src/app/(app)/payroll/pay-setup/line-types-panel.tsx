"use client";

import { useState } from "react";
import { Coins, Pencil, Plus, Scissors, Trash2 } from "lucide-react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  LoadState,
  Modal,
  RowActions,
  Switch,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { ApiError } from "@/lib/api/client";
import { formatKobo } from "@/lib/api/payroll";
import {
  amountFrom,
  amountText,
  koboFrom,
  sameType,
  type LineKind,
  type LineType,
} from "@/lib/payroll/line-types";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { useCan } from "@/lib/permissions";

const COPY = {
  bonus: {
    title: "Bonuses",
    add: "Add a bonus",
    edit: "Edit bonus",
    empty: "No bonuses yet",
    example: "Production bonus",
    icon: <Coins aria-hidden="true" />,
  },
  deduction: {
    title: "One-off deductions",
    add: "Add a one-off deduction",
    edit: "Edit deduction",
    empty: "No one-off deductions yet",
    example: "Staff purchase",
    icon: <Scissors aria-hidden="true" />,
  },
} as const;

const failure = (caught: unknown) =>
  caught instanceof ApiError || caught instanceof Error
    ? caught.message
    : "That did not save. Try again.";

/**
 * The names in the payroll's Bonus and Deduction dropdowns, and the one place
 * they are managed. A name added while running payroll lands here too.
 *
 * An amount is optional: a production bonus differs by person, so it is entered
 * when the payroll is worked out.
 */
export function LineTypesPanel({ kind }: { kind: LineKind }) {
  const copy = COPY[kind];
  const canEdit = useCan("MANAGE_PAY_STRUCTURE");
  const {
    settings,
    lineTypes,
    saveLineTypes,
    saveDeduction,
    available,
    loading,
    error,
    reload,
  } = usePayrollSettings();
  const list = lineTypes[kind];
  const editable = canEdit && available;
  /** The one being edited; "new" is a new one. */
  const [editing, setEditing] = useState<LineType | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const off = kind === "bonus" && !settings.bonus.enabled;

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setFailed(null);
    try {
      await work();
    } catch (caught) {
      setFailed(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  const add = (variant: "accent" | "secondary") => (
    <Button variant={variant} size="sm" onClick={() => setEditing("new")}>
      <Plus aria-hidden="true" className="size-4" />
      {copy.add}
    </Button>
  );
  /* The Deductions tab has its own main button above this card. */
  const main = kind === "bonus" ? "accent" : "secondary";

  return (
    <Card>
      <CardHeader
        level={2}
        title={copy.title}
        action={editable && !off && list.length > 0 ? add(main) : undefined}
      />
      <CardBody className="flex flex-col gap-4">
        {kind === "bonus" && (
          <Switch
            label="Pay bonuses through payroll"
            checked={settings.bonus.enabled}
            disabled={!editable || loading || busy}
            onChange={(event) => {
              const next = event.target.checked;
              void attempt(() => saveDeduction("bonusEnabled", next));
            }}
          />
        )}

        {failed && (
          <p role="alert" className="text-body-sm text-warning-text">
            {failed}
          </p>
        )}

        {!off && (
          <LoadState
            loading={loading}
            error={error}
            subject={copy.title.toLowerCase()}
            onRetry={reload}
            hasData={list.length > 0}
          >
            {list.length === 0 ? (
              <EmptyState
                compact
                icon={copy.icon}
                title={copy.empty}
                action={editable ? add(main) : undefined}
              />
            ) : (
              <ul
                aria-label={copy.title}
                className={cn(
                  "divide-y divide-line",
                  /* Under the switch it needs a line; first in the card it does not. */
                  kind === "bonus" ? "border-t border-line" : "-my-2",
                )}
              >
                {list.map((type) => (
                  <li
                    key={type.name}
                    className="flex min-h-14 items-center gap-4 py-2"
                  >
                    <span className="min-w-0 flex-1 truncate text-body-sm font-medium text-ink">
                      {type.name}
                    </span>
                    <span className="tabular text-body-sm text-muted">
                      {type.amountKobo === null
                        ? "Set on each payroll"
                        : `Usually ${formatKobo(type.amountKobo)}`}
                    </span>
                    {editable && (
                      <RowActions
                        label={`Actions for ${type.name}`}
                        disabled={busy}
                        items={[
                          {
                            label: "Edit",
                            icon: (
                              <Pencil aria-hidden="true" className="size-4" />
                            ),
                            onSelect: () => setEditing(type),
                          },
                          {
                            label: "Remove",
                            icon: (
                              <Trash2 aria-hidden="true" className="size-4" />
                            ),
                            tone: "danger",
                            onSelect: () =>
                              void attempt(() =>
                                saveLineTypes(
                                  kind,
                                  list.filter((other) => other !== type),
                                ),
                              ),
                          },
                        ]}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </LoadState>
        )}
      </CardBody>

      {editing && (
        <LineTypeDialog
          title={editing === "new" ? copy.add : copy.edit}
          example={copy.example}
          type={editing === "new" ? null : editing}
          taken={list
            .filter((other) => other !== editing)
            .map((other) => other.name)}
          onClose={() => setEditing(null)}
          onSave={(next) =>
            saveLineTypes(
              kind,
              editing === "new"
                ? [...list, next]
                : list.map((other) => (other === editing ? next : other)),
            )
          }
        />
      )}
    </Card>
  );
}

function LineTypeDialog({
  title,
  example,
  type,
  taken,
  onClose,
  onSave,
}: {
  title: string;
  example: string;
  type: LineType | null;
  taken: readonly string[];
  onClose: () => void;
  onSave: (type: LineType) => Promise<void>;
}) {
  const [name, setName] = useState(type?.name ?? "");
  const [amount, setAmount] = useState(
    type?.amountKobo ? amountFrom(type.amountKobo) : "",
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const called = name.trim();
    if (!called) return setProblem("Give it a name.");
    if (taken.some((other) => sameType(other, called)))
      return setProblem("That one is already on the list.");
    setSaving(true);
    setProblem(null);
    try {
      await onSave({ name: called, amountKobo: koboFrom(amount) });
      onClose();
    } catch (caught) {
      setSaving(false);
      setProblem(failure(caught));
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            type="submit"
            form="line-type"
            loading={saving}
          >
            Save
          </Button>
        </>
      }
    >
      <form
        id="line-type"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) void save();
        }}
      >
        <Field label="Name" required error={problem ?? undefined}>
          <Input
            autoFocus
            value={name}
            maxLength={200}
            placeholder={example}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Usual amount" optional>
          <Input
            inputMode="decimal"
            value={amount}
            placeholder="Set on each payroll"
            className="tabular"
            onChange={(event) => setAmount(amountText(event.target.value))}
          />
        </Field>
      </form>
    </Modal>
  );
}
