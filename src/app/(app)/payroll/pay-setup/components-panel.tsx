"use client";

import { useMemo } from "react";
import {
  Archive,
  CalendarClock,
  Pencil,
  Plus,
  Power,
  PowerOff,
} from "lucide-react";
import {
  Button,
  ConfirmDialog,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import { useState } from "react";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import type {
  ApiPayComponent,
  PayComponentKind,
  UpdatePayComponentBody,
} from "@/lib/api/pay-components";
import { amountLine } from "@/lib/pay/flags";
import {
  isScheduled,
  openRunsSentence,
  scheduleText,
} from "@/lib/pay/schedule";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { usePayComponents } from "@/lib/store/pay-components";
import { ComponentDialog, ScheduleDialog } from "./component-form";
import { ComponentDrawer } from "./component-drawer";

/**
 * What people are paid beside salary, or what comes off it: one list.
 *
 * A row is a name, who is on it and how much. How it is taxed is said on the
 * row only when it is not the usual way, and in full in the drawer it opens.
 *
 * ## Off, not gone
 *
 * Every row can be switched off, and only a row nobody has ever been on can be
 * archived. A component is what a payslip line points at, so deleting one makes
 * last year's payslip unexplainable. "Switch off" stops the next payroll from
 * using it and is reversible. The ones we ship cannot be archived at all, so
 * their menu has no such line.
 */
const COPY = {
  ALLOWANCE: {
    title: "What people are paid",
    subject: "the allowances",
    add: "Add an allowance",
  },
  DEDUCTION: {
    title: "What comes off pay",
    subject: "the deductions",
    add: "Add a deduction",
  },
} as const;

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

/** Said on the row only when it is not the way most of them are. */
function unusual(row: ApiPayComponent): string | null {
  const said =
    row.kind === "ALLOWANCE"
      ? [
          row.taxable ? null : "Tax-free",
          row.pensionable ? "Counts for pension" : null,
        ]
      : [row.preTax ? "Comes off before tax" : null];
  const line = said.filter(Boolean).join(", ");
  return line || null;
}

const whoText = (row: ApiPayComponent): string =>
  row.applyMode === "PERMANENT"
    ? "Everyone"
    : row.assignmentCount === 0
      ? "Nobody yet"
      : `${String(row.assignmentCount)} ${row.assignmentCount === 1 ? "person" : "people"}`;

export function ComponentsPanel({
  kind,
  lead,
  showArchived = false,
}: {
  kind: PayComponentKind;
  /** Rows that come before the company's own: salary, or PAYE and pension. */
  lead?: React.ReactNode;
  showArchived?: boolean;
}) {
  const copy = COPY[kind];
  const components = usePayComponents({
    kind,
    ...(showArchived ? { includeArchived: true } : {}),
    pageSize: 100,
  });
  const { settings } = usePayrollSettings();
  const rates = settings.pension;
  const toast = useToast();

  const editing = useOpened<ApiPayComponent | "new">();
  const scheduling = useOpened<ApiPayComponent>();
  const archiving = useOpened<ApiPayComponent>();
  const viewing = useOpened<{ row: ApiPayComponent; start: boolean }>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* Switched on first, then off, then archived; the order the API sent is kept
     inside each group, so a row does not jump about while somebody edits it. */
  const ordered = useMemo(() => {
    const rank = (row: ApiPayComponent) =>
      row.archived ? 2 : row.active ? 0 : 1;
    return [...components.rows].sort((a, b) => rank(a) - rank(b));
  }, [components.rows]);

  /* The row as it is now: a change made in the drawer shows in the drawer. */
  const viewed = viewing.about
    ? (components.rows.find((row) => row.id === viewing.about?.row.id) ??
      viewing.about.row)
    : null;

  const toggle = async (row: ApiPayComponent) => {
    try {
      await components.setActive(row.id, !row.active);
      toast.push({
        title: row.active
          ? `${row.name} is off from the next payroll`
          : `${row.name} is on again`,
        tone: "success",
      });
    } catch (caught) {
      toast.push({ title: failure(caught), tone: "danger" });
    }
  };

  const archive = async () => {
    if (!archiving.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await components.archive(archiving.about.id);
      archiving.close();
      viewing.close();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  };

  /**
   * An edit, and what a schedule change reaches.
   *
   * The API's answer names the open payrolls that will pick the new schedule up
   * the next time they are calculated, and nothing is recalculated by the edit
   * itself, so that sentence is the only way anybody finds out.
   */
  const update = async (id: string, body: UpdatePayComponentBody) => {
    const updated = await components.update(id, body);
    const reaches = openRunsSentence(updated.scheduleChange);
    if (reaches)
      toast.push({ title: "Saved", tone: "success", detail: reaches });
  };

  /** Nobody without `MANAGE_PAY_STRUCTURE` has a menu, rather than refusals. */
  const actionsFor = (row: ApiPayComponent): RowActionItem[] =>
    !components.editable || row.archived
      ? []
      : [
          {
            label: "Edit",
            icon: <Pencil aria-hidden="true" />,
            onSelect: () => editing.show(row),
          },
          {
            label: "Change when it is paid",
            icon: <CalendarClock aria-hidden="true" />,
            available: row.kind === "ALLOWANCE",
            onSelect: () => scheduling.show(row),
          },
          {
            label: row.active ? "Switch off" : "Switch on",
            icon: row.active ? (
              <PowerOff aria-hidden="true" />
            ) : (
              <Power aria-hidden="true" />
            ),
            onSelect: () => void toggle(row),
          },
          {
            label: "Archive",
            icon: <Archive aria-hidden="true" />,
            available: !row.isSystem,
            onSelect: () => {
              setRefused(null);
              archiving.show(row);
            },
          },
        ];

  const loaded = !components.loading && !components.error;

  return (
    <LedgerSection
      title={copy.title}
      action={
        components.editable && (
          <Button
            variant={kind === "ALLOWANCE" ? "accent" : "outline"}
            size="sm"
            onClick={() => editing.show("new")}
          >
            <Plus aria-hidden="true" className="size-4" />
            {copy.add}
          </Button>
        )
      }
    >
      {(lead || ordered.length > 0) && (
        <TableWrap caption={copy.title} className={LEDGER_TABLE}>
          <THead>
            <TH>Name</TH>
            <TH className="max-sm:hidden">
              {kind === "ALLOWANCE" ? "Who gets it" : "Who pays it"}
            </TH>
            <TH align="right">How much</TH>
            <TH>
              <span className="sr-only">More</span>
            </TH>
          </THead>
          <TBody>
            {lead}
            {ordered.map((row) => (
              <ComponentRow
                key={row.id}
                row={row}
                actions={actionsFor(row)}
                onView={() => viewing.show({ row, start: false })}
              />
            ))}
          </TBody>
        </TableWrap>
      )}
      <LoadState
        loading={components.loading}
        error={components.error}
        subject={copy.subject}
        onRetry={components.reload}
        hasData={components.rows.length > 0}
        skeleton="list"
      >
        {loaded && ordered.length === 0 && !lead && (
          <p className="py-2 text-body-sm text-muted">
            {kind === "ALLOWANCE" ? "No allowances yet" : "No deductions yet"}
          </p>
        )}
      </LoadState>

      {editing.about && (
        <ComponentDialog
          key={editing.key}
          open={editing.open}
          kind={kind}
          component={editing.about === "new" ? null : editing.about}
          rates={rates}
          onClose={editing.close}
          onCreate={async (body) => {
            const created = await components.create(body);
            editing.close();
            /* It goes to nobody until somebody is chosen, so that is next. */
            if (created && created.applyMode === "OPTIONAL")
              viewing.show({ row: created, start: true });
          }}
          onUpdate={async (id, body) => {
            await update(id, body);
            editing.close();
          }}
        />
      )}

      {scheduling.about && (
        <ScheduleDialog
          key={scheduling.key}
          open={scheduling.open}
          component={scheduling.about}
          onClose={scheduling.close}
          onSave={async (id, body) => {
            await update(id, body);
            scheduling.close();
          }}
        />
      )}

      {viewing.about && viewed && (
        <ComponentDrawer
          key={viewing.key}
          open={viewing.open}
          component={viewed}
          rates={rates}
          editable={components.editable}
          start={viewing.about.start}
          actions={actionsFor(viewed).filter(
            /* The drawer has its own Edit button. */
            (item) => item === "separator" || item.label !== "Edit",
          )}
          onClose={viewing.close}
          onEdit={() => editing.show(viewed)}
          onChanged={() => void components.reload()}
        />
      )}

      <ConfirmDialog
        open={archiving.open}
        tone="primary"
        title={`Archive ${archiving.about?.name ?? ""}?`}
        confirmLabel="Archive"
        loading={busy}
        notice={refused}
        onClose={archiving.close}
        onConfirm={() => void archive()}
        body="It leaves this list. Payslips that already show it do not change. Take anybody still on it off first."
      />
    </LedgerSection>
  );
}

/** "50,000.00 a month" breaks before the "a" on a phone, never after it. */
export const keepUnit = (text: string): string =>
  text.replace(/ (\S+) (\S+)$/, " $1\u00a0$2");

function ComponentRow({
  row,
  actions,
  onView,
}: {
  row: ApiPayComponent;
  actions: RowActionItem[];
  onView: () => void;
}) {
  const off = row.archived ? "Archived" : row.active ? null : "Off";
  const note = unusual(row);
  const schedule =
    row.kind === "ALLOWANCE" && isScheduled(row.schedule)
      ? scheduleText(row.schedule)
      : null;
  return (
    <TR interactive onClick={rowClick(onView)}>
      <TDPrimary
        className="w-full max-w-0 sm:w-1/2"
        title={
          <span className="flex flex-wrap items-center gap-x-3">
            {/* A button as well as a row that opens: a row on its own cannot be
                reached with a keyboard. */}
            <button
              type="button"
              onClick={onView}
              className="text-left font-medium text-ink underline-offset-4 hover:underline"
            >
              {row.name}
            </button>
            {off && <StatusLine tone="quiet">{off}</StatusLine>}
          </span>
        }
        subtitle={
          <>
            {note}
            <span className="block sm:hidden">{whoText(row)}</span>
            {schedule && <span className="block sm:hidden">{schedule}</span>}
          </>
        }
      />
      <TD
        className={
          row.applyMode !== "PERMANENT" && row.assignmentCount === 0
            ? "whitespace-nowrap text-muted max-sm:hidden"
            : "whitespace-nowrap max-sm:hidden"
        }
      >
        {whoText(row)}
      </TD>
      <TD align="right">
        <span className="tabular block text-ink">
          {keepUnit(amountLine(row))}
        </span>
        {schedule && (
          <span className="block text-meta text-muted max-sm:hidden">
            {schedule}
          </span>
        )}
      </TD>
      <TD align="right" className="w-px">
        {actions.length > 0 && (
          <RowActions label={`More for ${row.name}`} items={actions} />
        )}
      </TD>
    </TR>
  );
}
