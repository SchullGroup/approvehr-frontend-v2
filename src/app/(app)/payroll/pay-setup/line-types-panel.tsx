"use client";

import { useState } from "react";
import { Gift, Pencil, Plus, Scissors, Trash2 } from "lucide-react";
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
import { useOpened } from "@/components/payroll/use-opened";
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
    empty: "No bonuses yet",
    add: "Add a bonus",
    edit: "Edit bonus",
    example: "Production bonus",
  },
  deduction: {
    title: "One-off deductions",
    empty: "No one-off deductions yet",
    add: "Add a one-off deduction",
    edit: "Edit deduction",
    example: "Staff purchase",
  },
} as const;

const failure = (caught: unknown) =>
  caught instanceof ApiError || caught instanceof Error
    ? caught.message
    : "Something went wrong. Try again.";

/**
 * The names in the payroll's Bonus and Deduction lists, and the one place they
 * are managed. A name added while running payroll lands here too.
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
    loading,
    error,
    available,
    reload,
    saveDeduction,
    saveLineTypes,
  } = usePayrollSettings();
  const editable = canEdit && available;
  const list = lineTypes[kind];
  const off = kind === "bonus" && !settings.bonus.enabled;
  const editing = useOpened<LineType | "new">();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setRefused(null);
    try {
      await work();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  const add = editable && !off && (
    <Button
      /* The Deductions tab has its own main button on the card above. */
      variant={kind === "bonus" ? "accent" : "outline"}
      size="sm"
      onClick={() => editing.show("new")}
    >
      <Plus aria-hidden="true" className="size-4" />
      {copy.add}
    </Button>
  );

  return (
    <Card>
      <CardHeader
        level={2}
        title={copy.title}
        action={list.length > 0 && add}
      />
      <CardBody>
        <LoadState
          loading={loading}
          error={error}
          subject={copy.title.toLowerCase()}
          onRetry={reload}
          skeleton="list"
          hasData={list.length > 0}
        >
          {kind === "bonus" && (
            <div className={off ? undefined : "border-b border-line pb-4"}>
              <Switch
                label="Pay bonuses through payroll"
                checked={settings.bonus.enabled}
                disabled={!editable || busy}
                onChange={(event) => {
                  const next = event.target.checked;
                  void attempt(() => saveDeduction("bonusEnabled", next));
                }}
              />
            </div>
          )}
          {refused && (
            <p role="alert" className="py-3 text-body-sm text-ink">
              {refused}
            </p>
          )}
          {off ? null : list.length === 0 ? (
            <EmptyState
              compact
              icon={
                kind === "bonus" ? (
                  <Gift aria-hidden="true" />
                ) : (
                  <Scissors aria-hidden="true" />
                )
              }
              title={copy.empty}
              action={add}
            />
          ) : (
            <ul
              aria-label={copy.title}
              className={
                kind === "bonus"
                  ? "divide-y divide-line [&>li:last-child]:pb-0"
                  : "-my-2 divide-y divide-line"
              }
            >
              {list.map((type) => (
                <li
                  key={type.name}
                  className="flex min-h-14 items-center gap-4 py-2"
                >
                  <span className="min-w-0 flex-1 text-body-sm font-medium text-ink">
                    {type.name}
                  </span>
                  <span className="tabular text-right text-body-sm text-muted">
                    {type.amountKobo === null
                      ? "Set on each payroll"
                      : `Usually ${formatKobo(type.amountKobo)}`}
                  </span>
                  {editable && (
                    <RowActions
                      label={`More for ${type.name}`}
                      disabled={busy}
                      items={[
                        {
                          label: "Edit",
                          icon: <Pencil aria-hidden="true" />,
                          onSelect: () => editing.show(type),
                        },
                        {
                          label: "Remove",
                          icon: <Trash2 aria-hidden="true" />,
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
      </CardBody>

      {editing.about && (
        <LineTypeDialog
          key={editing.key}
          open={editing.open}
          title={editing.about === "new" ? copy.add : copy.edit}
          example={copy.example}
          type={editing.about === "new" ? null : editing.about}
          taken={list
            .filter((other) => other !== editing.about)
            .map((other) => other.name)}
          onClose={editing.close}
          onSave={(next) =>
            saveLineTypes(
              kind,
              editing.about === "new"
                ? [...list, next]
                : list.map((other) => (other === editing.about ? next : other)),
            )
          }
        />
      )}
    </Card>
  );
}

function LineTypeDialog({
  open,
  title,
  example,
  type,
  taken,
  onClose,
  onSave,
}: {
  open: boolean;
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
      setProblem(failure(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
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
            {type ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <form
        id="line-type"
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) void save();
        }}
      >
        <Field label="Name" required error={problem ?? undefined}>
          <Input
            value={name}
            maxLength={200}
            placeholder={example}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Usual amount">
          <Input
            inputMode="decimal"
            autoComplete="off"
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
