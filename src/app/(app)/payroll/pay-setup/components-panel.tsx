"use client";

import { useMemo, useState } from "react";
import {
  Archive,
  CalendarClock,
  Coins,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Scissors,
} from "lucide-react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  FilterBar,
  LEDGER_TABLE,
  LoadState,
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
  type RowActionItem,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { ApiError } from "@/lib/api/client";
import type {
  ApiPayComponent,
  PayComponentKind,
  UpdatePayComponentBody,
} from "@/lib/api/pay-components";
import { amountLine, flagChips } from "@/lib/pay/flags";
import { openRunsSentence, scheduleText } from "@/lib/pay/schedule";
import { usePayrollSettings } from "@/lib/payroll/use-settings";
import { usePayComponents } from "@/lib/store/pay-components";
import { ComponentDialog, ScheduleDialog } from "./component-form";
import { ComponentDrawer } from "./component-drawer";

/**
 * One kind of pay component: the Allowances card or the Deductions card.
 *
 * What decides whether a payroll is right is how each one is taxed, so "What it
 * does" is a column of its own, in words. The row opens who is on it.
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
    title: "Allowances",
    subject: "the allowances",
    find: "Search allowances",
    add: "Add an allowance",
    empty: "No allowances yet",
  },
  DEDUCTION: {
    title: "Deductions",
    subject: "the deductions",
    find: "Search deductions",
    add: "Add a deduction",
    empty: "No deductions yet",
  },
} as const;

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

const whoText = (row: ApiPayComponent): string =>
  row.applyMode === "PERMANENT"
    ? "Everyone"
    : row.assignmentCount === 0
      ? "Nobody yet"
      : `${String(row.assignmentCount)} ${row.assignmentCount === 1 ? "person" : "people"}`;

export function ComponentsPanel({ kind }: { kind: PayComponentKind }) {
  const copy = COPY[kind];
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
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
    const asked = query.trim().toLowerCase();
    return components.rows
      .filter((row) => row.name.toLowerCase().includes(asked))
      .sort((a, b) => rank(a) - rank(b));
  }, [components.rows, query]);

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
            label: row.active ? "Turn off" : "Turn on",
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

  const on = components.rows.filter((row) => row.active && !row.archived);
  const add = components.editable && (
    <Button variant="accent" size="sm" onClick={() => editing.show("new")}>
      <Plus aria-hidden="true" className="size-4" />
      {copy.add}
    </Button>
  );

  return (
    <Card>
      <CardHeader
        level={2}
        title={copy.title}
        action={components.rows.length > 0 && add}
      />
      <CardBody className="flex flex-col gap-4">
        <LoadState
          loading={components.loading}
          error={components.error}
          subject={copy.subject}
          onRetry={components.reload}
          hasData={components.rows.length > 0}
          skeleton="table"
        >
          {components.rows.length === 0 && !showArchived ? (
            <EmptyState
              compact
              icon={
                kind === "ALLOWANCE" ? (
                  <Coins aria-hidden="true" />
                ) : (
                  <Scissors aria-hidden="true" />
                )
              }
              title={copy.empty}
              action={add}
            />
          ) : (
            <>
              <FilterBar
                search={query}
                onSearchChange={setQuery}
                searchPlaceholder={copy.find}
                searchLabel={copy.find}
                actions={
                  <span className="tabular text-body-sm text-muted">
                    {on.length} switched on
                  </span>
                }
                applied={
                  showArchived
                    ? [
                        {
                          label: "Filter",
                          value: "Show archived",
                          onClear: () => setShowArchived(false),
                        },
                      ]
                    : []
                }
              >
                <Switch
                  label="Show archived"
                  checked={showArchived}
                  onChange={(event) => setShowArchived(event.target.checked)}
                />
              </FilterBar>
              {ordered.length === 0 ? (
                <p className="py-2 text-body-sm text-muted">
                  Nothing by that name.
                </p>
              ) : (
                <TableWrap
                  caption={`${copy.title}, with what each one does to tax`}
                  className={LEDGER_TABLE}
                >
                  <THead>
                    <TH>Name</TH>
                    <TH align="right">How much</TH>
                    <TH className="max-lg:hidden">What it does</TH>
                    {kind === "ALLOWANCE" && (
                      <TH className="max-lg:hidden">Paid</TH>
                    )}
                    <TH className="max-sm:hidden">People</TH>
                    <TH className="max-sm:hidden">Status</TH>
                    {components.editable && (
                      <TH>
                        <span className="sr-only">Actions</span>
                      </TH>
                    )}
                  </THead>
                  <TBody>
                    {ordered.map((row) => (
                      <ComponentRow
                        key={row.id}
                        row={row}
                        rates={rates}
                        editable={components.editable}
                        actions={actionsFor(row)}
                        onToggle={() => void toggle(row)}
                        onView={() => viewing.show({ row, start: false })}
                      />
                    ))}
                  </TBody>
                </TableWrap>
              )}
            </>
          )}
        </LoadState>
      </CardBody>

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
    </Card>
  );
}

/** "50,000.00 a month" breaks before the "a" on a phone, never after it. */
const keepUnit = (text: string): string =>
  text.replace(/ (\S+) (\S+)$/, " $1\u00a0$2");

function ComponentRow({
  row,
  rates,
  editable,
  actions,
  onToggle,
  onView,
}: {
  row: ApiPayComponent;
  rates: { employeeRate: number; employerRate: number };
  editable: boolean;
  actions: RowActionItem[];
  onToggle: () => void;
  onView: () => void;
}) {
  const does = flagChips(
    {
      kind: row.kind,
      taxable: row.taxable,
      pensionable: row.pensionable,
      preTax: row.preTax,
    },
    rates,
  )
    .map((chip) => chip.label)
    .join(", ");
  const paid = row.kind === "ALLOWANCE" ? scheduleText(row.schedule) : null;
  const status = (
    <StatusLine tone={row.archived || !row.active ? "quiet" : "good"}>
      {row.archived ? "Archived" : row.active ? "On" : "Off"}
    </StatusLine>
  );
  return (
    <TR interactive onClick={rowClick(onView)}>
      <TDPrimary
        className="w-full sm:w-auto"
        title={
          /* A button as well as a row that opens: a row on its own cannot be
             reached with a keyboard. */
          <button
            type="button"
            onClick={onView}
            className="text-left font-medium text-ink underline-offset-4 hover:underline"
          >
            {row.name}
          </button>
        }
        subtitle={
          <>
            <span className="block lg:hidden">{does}</span>
            {paid && <span className="block lg:hidden">{paid}</span>}
            <span className="block sm:hidden">{whoText(row)}</span>
            <span className="mt-1 block sm:hidden">{status}</span>
          </>
        }
      />
      <TD align="right" className="tabular text-ink">
        {keepUnit(amountLine(row))}
      </TD>
      <TD className="max-lg:hidden">{does}</TD>
      {row.kind === "ALLOWANCE" && <TD className="max-lg:hidden">{paid}</TD>}
      <TD className="whitespace-nowrap max-sm:hidden">{whoText(row)}</TD>
      <TD className="max-sm:hidden">{status}</TD>
      {editable && (
        <TD align="right" className="w-px">
          {!row.archived && (
            <span className="flex items-center justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="max-md:hidden"
                onClick={onToggle}
              >
                {row.active ? "Turn off" : "Turn on"}
              </Button>
              <RowActions label={`More for ${row.name}`} items={actions} />
            </span>
          )}
        </TD>
      )}
    </TR>
  );
}
