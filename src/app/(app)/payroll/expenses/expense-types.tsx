"use client";

import { useState } from "react";
import { Archive, Pencil, Plus, RotateCcw } from "lucide-react";
import {
  ApprovalMark,
  Button,
  Callout,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  LEDGER_TABLE,
  LoadState,
  Modal,
  Money,
  RowActions,
  StatusLine,
  Switch,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
  useToast,
} from "@/components/ui";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import { groupAmount } from "@/lib/loans/amount-text";
import { useCan } from "@/lib/permissions";
import {
  useExpenseTypes,
  type CreateTypeInput,
  type ExpenseType,
} from "@/lib/store/reimbursements";
import { parseAmount } from "./claim-form";

/**
 * What people may claim for: a name, a limit, and whether a receipt is
 * needed. Everybody can read it; `MANAGE_SETTINGS` can change it.
 *
 * One nobody should claim any more is archived, never deleted, because past
 * claims are filed under it.
 */
export function ExpenseTypes() {
  const canManage = useCan("MANAGE_SETTINGS");
  const [showArchived, setShowArchived] = useState(false);
  const { types, loading, error, createType, updateType, archiveType } =
    useExpenseTypes(showArchived);
  const toast = useToast();

  const editing = useOpened<ExpenseType | "new">();
  const archiving = useOpened<ExpenseType>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const title = canManage ? "Kinds of expense" : "What you can claim";
  const fail = (caught: unknown) =>
    toast.push({
      title:
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      tone: "danger",
    });

  async function archive() {
    const type = archiving.about;
    if (!type) return;
    setBusy(true);
    setRefused(null);
    try {
      /* The answer may name approved claims of this kind still to be paid. */
      const note = await archiveType(type.id);
      toast.push({
        title: `${type.name} archived`,
        tone: "success",
        detail: note,
      });
      archiving.close();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <LedgerPage>
      <PageHeader
        title={title}
        breadcrumb={[{ href: "/payroll/expenses", label: "Expenses" }]}
        action={
          canManage && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => editing.show("new")}
                variant="outline"
              >
                <Plus aria-hidden="true" className="size-4" />
                Add a kind
              </Button>
              <RowActions
                label="More for kinds of expense"
                items={[
                  {
                    label: showArchived ? "Hide archived" : "Show archived",
                    icon: <Archive aria-hidden="true" />,
                    onSelect: () => setShowArchived((was) => !was),
                  },
                ]}
              />
            </div>
          )
        }
      />
      <PageBody>
        <LoadState
          loading={loading}
          error={error}
          subject="the kinds of expense"
          skeleton="table"
          hasData={types.length > 0}
        >
          {types.length === 0 ? (
            <EmptyState
              art={<ApprovalMark state="resting" size={104} />}
              title="Nothing can be claimed yet"
              {...(canManage
                ? {
                    action: (
                      <Button
                        variant="accent"
                        onClick={() => editing.show("new")}
                      >
                        Add a kind
                      </Button>
                    ),
                  }
                : {})}
            />
          ) : (
            <TableWrap caption={title} className={LEDGER_TABLE}>
              <THead>
                <TH>Kind</TH>
                <TH align="right">Limit</TH>
                <TH className="max-sm:hidden">Receipt</TH>
                {canManage && (
                  <>
                    <TH align="right" className="max-md:hidden">
                      Claims
                    </TH>
                    <TH>
                      <span className="sr-only">More</span>
                    </TH>
                  </>
                )}
              </THead>
              <TBody>
                {types.map((type) => {
                  const off = type.archived
                    ? "Archived"
                    : type.active
                      ? null
                      : "Switched off";
                  const edit = canManage && !type.archived;
                  return (
                    <TR
                      key={type.id}
                      {...(edit
                        ? {
                            interactive: true,
                            onClick: rowClick(() => editing.show(type)),
                          }
                        : {})}
                    >
                      <TDPrimary
                        title={
                          <span className="flex flex-wrap items-center gap-x-3">
                            {edit ? (
                              <button
                                type="button"
                                onClick={() => editing.show(type)}
                                className="text-left font-medium text-ink underline-offset-4 hover:underline"
                              >
                                {type.name}
                              </button>
                            ) : (
                              type.name
                            )}
                            {off && <StatusLine tone="quiet">{off}</StatusLine>}
                          </span>
                        }
                        subtitle={
                          <>
                            {type.description}
                            {type.requiresReceipt && (
                              <span className="block sm:hidden">
                                Receipt needed
                              </span>
                            )}
                          </>
                        }
                      />
                      <TD align="right">
                        {type.cap === null ? (
                          <span className="text-muted">No limit</span>
                        ) : (
                          <Money amount={type.cap} decimals />
                        )}
                      </TD>
                      <TD className="max-sm:hidden">
                        {type.requiresReceipt ? "Needed" : "Not needed"}
                      </TD>
                      {canManage && (
                        <>
                          <TD align="right" className="tabular max-md:hidden">
                            {type.claimCount}
                          </TD>
                          <TD align="right">
                            <RowActions
                              label={`More for ${type.name}`}
                              items={
                                type.archived || !type.active
                                  ? [
                                      {
                                        label: "Switch back on",
                                        icon: <RotateCcw aria-hidden="true" />,
                                        onSelect: () =>
                                          void updateType(type.id, {
                                            active: true,
                                          }).catch(fail),
                                      },
                                    ]
                                  : [
                                      {
                                        label: "Edit",
                                        icon: <Pencil aria-hidden="true" />,
                                        onSelect: () => editing.show(type),
                                      },
                                      {
                                        label: "Archive",
                                        icon: <Archive aria-hidden="true" />,
                                        onSelect: () => {
                                          setRefused(null);
                                          archiving.show(type);
                                        },
                                      },
                                    ]
                              }
                            />
                          </TD>
                        </>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>
          )}
        </LoadState>
      </PageBody>

      {editing.about && (
        <TypeModal
          key={editing.key}
          open={editing.open}
          type={editing.about === "new" ? undefined : editing.about}
          onClose={editing.close}
          onSave={async (input) => {
            if (editing.about === "new") await createType(input);
            else if (editing.about) await updateType(editing.about.id, input);
          }}
        />
      )}
      <ConfirmDialog
        open={archiving.open}
        onClose={archiving.close}
        onConfirm={() => void archive()}
        loading={busy}
        tone="primary"
        title={`Archive ${archiving.about?.name ?? ""}?`}
        confirmLabel="Archive"
        notice={refused}
        body="Nobody can claim it again. Past claims stay, and approved ones still get paid."
      />
    </LedgerPage>
  );
}

export function TypeModal({
  open,
  type,
  onClose,
  onSave,
}: {
  open: boolean;
  type?: ExpenseType | undefined;
  onClose: () => void;
  onSave: (input: CreateTypeInput) => Promise<void>;
}) {
  const [name, setName] = useState(type?.name ?? "");
  const [description, setDescription] = useState(type?.description ?? "");
  const [requiresReceipt, setRequiresReceipt] = useState(
    type?.requiresReceipt ?? true,
  );
  const [capText, setCapText] = useState(
    type?.cap === null || type?.cap === undefined
      ? ""
      : groupAmount(type.cap.toFixed(2)),
  );
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const cap = capText.trim() === "" ? null : parseAmount(capText);
  const capBroken = capText.trim() !== "" && cap === null;

  async function save() {
    setBusy(true);
    setRefused(null);
    try {
      await onSave({
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        requiresReceipt,
        cap,
      });
      onClose();
    } catch (caught) {
      setRefused(
        caught instanceof ApiError
          ? caught.message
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
      size="sm"
      title={type ? `Edit ${type.name}` : "Add a kind of expense"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={name.trim().length < 2 || capBroken}
            onClick={() => void save()}
          >
            {type ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <Field label="Name" required>
          <Input
            value={name}
            maxLength={60}
            placeholder="Transport"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="What it covers" optional>
          <Input
            value={description}
            maxLength={300}
            placeholder="Buses and rides for work trips"
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field
          label="Limit for one claim"
          {...(capBroken ? { error: "Enter an amount, such as 25,000" } : {})}
        >
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder="No limit"
            value={capText}
            onChange={(event) => setCapText(event.target.value)}
            onBlur={() => setCapText(groupAmount)}
          />
        </Field>
        <Switch
          label="Receipt needed"
          checked={requiresReceipt}
          onChange={(event) => setRequiresReceipt(event.target.checked)}
        />
      </div>
    </Modal>
  );
}
