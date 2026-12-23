"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  Button,
  Callout,
  Field,
  Input,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  Modal,
  RowActions,
  Switch,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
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
import { VIEW_TITLE, type Back } from "./tabs";

const COPY = {
  bonus: {
    title: "Bonuses",
    add: "Add a bonus",
    edit: "Edit bonus",
    example: "Production bonus",
  },
  deduction: {
    title: "One-off deductions",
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
export function LineTypesPanel({ back }: { back?: Back }) {
  const canEdit = useCan("MANAGE_PAY_STRUCTURE");
  const { settings, loading, error, available, reload, saveDeduction } =
    usePayrollSettings();
  const editable = canEdit && available;
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function offer(next: boolean) {
    setBusy(true);
    setRefused(null);
    try {
      await saveDeduction("bonusEnabled", next);
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title={VIEW_TITLE.bonuses}
        {...(back ? { breadcrumb: back } : {})}
      />
      <PageBody>
        <div className="flex max-w-3xl flex-col gap-10">
          <LoadState
            loading={loading}
            error={error}
            subject="bonuses and one-off deductions"
            onRetry={reload}
            skeleton="list"
          >
            <div>
              <Switch
                label="Pay bonuses through payroll"
                checked={settings.bonus.enabled}
                disabled={!editable || busy}
                onChange={(event) => void offer(event.target.checked)}
              />
              {refused && (
                <p role="alert" className="mt-2 text-body-sm text-ink">
                  {refused}
                </p>
              )}
            </div>
            {settings.bonus.enabled && (
              <LineTypes kind="bonus" editable={editable} />
            )}
            <LineTypes kind="deduction" editable={editable} />
          </LoadState>
        </div>
      </PageBody>
    </>
  );
}

function LineTypes({ kind, editable }: { kind: LineKind; editable: boolean }) {
  const copy = COPY[kind];
  const { lineTypes, saveLineTypes } = usePayrollSettings();
  const list = lineTypes[kind];
  const editing = useOpened<LineType | "new">();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function remove(type: LineType) {
    setBusy(true);
    setRefused(null);
    try {
      await saveLineTypes(
        kind,
        list.filter((other) => other !== type),
      );
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <LedgerSection
      title={copy.title}
      action={
        editable && (
          <Button
            variant={kind === "bonus" ? "accent" : "outline"}
            size="sm"
            onClick={() => editing.show("new")}
          >
            <Plus aria-hidden="true" className="size-4" />
            {copy.add}
          </Button>
        )
      }
    >
      {refused && (
        <Callout tone="danger" className="mb-3">
          {refused}
        </Callout>
      )}
      {list.length === 0 ? (
        <p className="border-t border-line py-4 text-body-sm text-muted">
          None yet. One named while running payroll is kept here too.
        </p>
      ) : (
        <TableWrap caption={copy.title} className={LEDGER_TABLE}>
          <THead>
            <TH>Name</TH>
            <TH align="right">Usual amount</TH>
            {editable && (
              <TH>
                <span className="sr-only">More</span>
              </TH>
            )}
          </THead>
          <TBody>
            {list.map((type) => (
              <TR
                key={type.name}
                {...(editable
                  ? {
                      interactive: true,
                      onClick: rowClick(() => editing.show(type)),
                    }
                  : {})}
              >
                <TDPrimary
                  className="w-full"
                  title={
                    editable ? (
                      <button
                        type="button"
                        onClick={() => editing.show(type)}
                        className="text-left font-medium text-ink underline-offset-4 hover:underline"
                      >
                        {type.name}
                      </button>
                    ) : (
                      type.name
                    )
                  }
                />
                <TD align="right" className="tabular whitespace-nowrap">
                  {type.amountKobo === null ? (
                    <span className="text-muted">Set each time</span>
                  ) : (
                    formatKobo(type.amountKobo)
                  )}
                </TD>
                {editable && (
                  <TD align="right" className="w-px">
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
                          onSelect: () => void remove(type),
                        },
                      ]}
                    />
                  </TD>
                )}
              </TR>
            ))}
          </TBody>
        </TableWrap>
      )}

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
    </LedgerSection>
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
            placeholder="Set each time"
            className="tabular"
            onChange={(event) => setAmount(amountText(event.target.value))}
          />
        </Field>
      </form>
    </Modal>
  );
}
