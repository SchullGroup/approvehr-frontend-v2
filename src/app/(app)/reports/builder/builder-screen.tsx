"use client";

import { permissionLabel } from "@/lib/store/permissions";
import { useEffect, useMemo, useState } from "react";
import { SearchX, Trash2 } from "lucide-react";
import {
  Button,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  Money,
  RowActions,
  Select,
  Spinner,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import {
  LEDGER_TABLE,
  LedgerSection,
  StatusLine,
} from "@/components/ui/ledger";
import { ExportButton } from "@/components/portal/export-button";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import { departments } from "@/lib/api/endpoints";
import { payrollApi } from "@/lib/api/payroll";
import {
  codeLabel,
  reportsApi,
  totalNote,
  type ApiCell,
  type ApiDataset,
  type ApiReportDefinition,
  type ApiReportResult,
  type ApiSavedReport,
} from "@/lib/api/reports";
import {
  useReportCatalogue,
  useReportMutations,
  useReportRun,
  useSavedReports,
} from "@/lib/store/reports-builder";

/**
 * Build a report.
 *
 * ## The two things on screen that nothing else in this product does
 *
 * **Every total says its own denominator.** `Over 240 rows. 31 have no figure
 * and are not in this total.` That sentence is the difference between a number
 * somebody can act on and one they will be wrong about — a `SUM` over a column
 * with absences in it is the sum of the rows that had a figure, and every
 * reporting tool on the market prints it bare.
 *
 * **A withheld column is named.** Somebody without `VIEW_SALARIES` running a
 * pay report gets the report, minus those columns, with a callout saying which
 * and why. Not a blank column, which invites a sum, and not an unexplained
 * refusal, which reads as a bug.
 *
 * ## Running is a button, never a keystroke
 *
 * A report can be a read over every person in the company. A builder that
 * re-ran on every column tick would fire one per click.
 */
export function ReportBuilderScreen() {
  const catalogue = useReportCatalogue();
  const saved = useSavedReports();
  const runner = useReportRun();

  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [groupBy, setGroupBy] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const dataset = useMemo(
    () => catalogue.data?.find((each) => each.id === datasetId) ?? null,
    [catalogue.data, datasetId],
  );

  const definition: ApiReportDefinition | null =
    dataset && columns.length > 0
      ? {
          dataset: dataset.id,
          columns,
          filters,
          ...(groupBy ? { groupBy } : {}),
        }
      : null;

  const choose = (id: string) => {
    setDatasetId(id);
    /* Columns, filters and a grouping all belong to the dataset that was open.
       Carrying them across would send column keys the new dataset has never
       heard of, and the API would refuse with a message about a rename that
       never happened. */
    setColumns([]);
    setFilters({});
    setGroupBy("");
    runner.clear();
  };

  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/reports", label: "Reports" }]}
        title="Build a report"
      />
      <PageBody>
        {!catalogue.available ? (
          <p className="text-muted">{catalogue.refusal}</p>
        ) : catalogue.error ? (
          <LoadFailure
            subject="what can be reported on"
            error={catalogue.error}
            onRetry={catalogue.reload}
          />
        ) : catalogue.loading || !catalogue.data ? (
          <Spinner label="Loading" />
        ) : (
          <div className="flex flex-col gap-12">
            <SavedList read={saved} />

            <fieldset className="max-w-2xl">
              <legend className="font-semibold text-ink">
                What do you want to look at?
              </legend>
              <div className="mt-3 divide-y divide-line border-y border-line">
                {catalogue.data.map((each) => (
                  <DatasetRow
                    key={each.id}
                    dataset={each}
                    chosen={each.id === datasetId}
                    onChoose={() => choose(each.id)}
                  />
                ))}
              </div>
            </fieldset>

            {dataset && (
              <div className="flex flex-col gap-8">
                <LedgerSection title="What to show">
                  <div className="grid gap-x-6 gap-y-3 pt-4 sm:grid-cols-2 lg:grid-cols-3">
                    {dataset.columns.map((column) => (
                      <Checkbox
                        key={column.key}
                        label={
                          column.available
                            ? column.label
                            : `${column.label}, needs ${column.permission ? `“${permissionLabel(column.permission)}”` : "a permission"}`
                        }
                        checked={columns.includes(column.key)}
                        disabled={!column.available}
                        onChange={(event) =>
                          setColumns((current) =>
                            event.target.checked
                              ? [...current, column.key]
                              : current.filter((key) => key !== column.key),
                          )
                        }
                      />
                    ))}
                  </div>
                </LedgerSection>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Filters
                    dataset={dataset}
                    filters={filters}
                    onChange={setFilters}
                  />
                  <Field label="Add up by" optional>
                    <Select
                      value={groupBy}
                      onChange={(event) => setGroupBy(event.target.value)}
                    >
                      <option value="">Nothing, one row each</option>
                      {dataset.columns
                        .filter(
                          (column) => column.groupable && column.available,
                        )
                        .map((column) => (
                          <option key={column.key} value={column.key}>
                            {column.label}
                          </option>
                        ))}
                    </Select>
                  </Field>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {definition ? (
                    <Button
                      variant="accent"
                      loading={runner.running}
                      onClick={() => void runner.run(definition)}
                    >
                      Show the report
                    </Button>
                  ) : (
                    <p className="text-body-sm text-muted">
                      Tick what you want to see.
                    </p>
                  )}
                  {runner.error && (
                    <p role="alert" className="text-body-sm text-ink">
                      {runner.error.message}
                    </p>
                  )}
                </div>
              </div>
            )}

            {runner.result && (
              <Result result={runner.result} onSave={() => setSaving(true)} />
            )}
          </div>
        )}
      </PageBody>
      {/* Always mounted: `Modal` decides from `open` whether to render.
          `definition` folds in — its check here is unrelated to `open`: it
          can go null after a run if the reader changes dataset/columns
          without re-running, which `SaveDialog` cannot act on regardless of
          whether the dialog is showing. */}
      <SaveDialog
        open={saving && definition !== null}
        definition={definition}
        onClose={() => setSaving(false)}
        onDone={() => {
          setSaving(false);
          saved.reload();
        }}
      />
    </>
  );
}

function DatasetRow({
  dataset,
  chosen,
  onChoose,
}: {
  dataset: ApiDataset;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <label
      className={`flex items-start gap-3.5 py-3.5 ${dataset.available ? "cursor-pointer" : ""}`}
    >
      <input
        type="radio"
        name="dataset"
        value={dataset.id}
        checked={chosen}
        disabled={!dataset.available}
        onChange={onChoose}
        className="mt-1 size-4 shrink-0 accent-accent"
      />
      <span className="min-w-0">
        <span
          className={`block font-medium ${dataset.available ? "text-ink" : "text-muted"}`}
        >
          {dataset.label}
        </span>
        {/* Listed rather than hidden: a dataset that vanishes without a
            permission reads as a product that does not have it, and then
            nobody asks. */}
        <span className="mt-0.5 block text-body-sm text-muted">
          {dataset.available ? (
            dataset.rowIs
          ) : (
            <>
              Needs{" "}
              {dataset.needs
                .map((key) => `“${permissionLabel(key)}”`)
                .join(" or ")}
            </>
          )}
        </span>
      </span>
    </label>
  );
}

/**
 * A `select` whose options are this company's own rows.
 *
 * Fetched once per builder rather than per filter, and only for the sources a
 * dataset actually declares — a leave report should not pull the payroll runs.
 */
function useFilterOptions(dataset: ApiDataset | null) {
  const sources = useMemo(
    () =>
      new Set(
        (dataset?.filters ?? [])
          .map((filter) => filter.optionsFrom)
          .filter((source): source is "departments" | "payrollRuns" =>
            Boolean(source),
          ),
      ),
    [dataset],
  );
  const [options, setOptions] = useState<
    Record<string, { value: string; label: string }[]>
  >({});

  useEffect(() => {
    if (sources.size === 0) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      const next: Record<string, { value: string; label: string }[]> = {};
      try {
        if (sources.has("departments")) {
          const tree = await departments.tree(false, controller.signal);
          next["departments"] = tree.flat.map((each) => ({
            value: each.id,
            label: each.name,
          }));
        }
        if (sources.has("payrollRuns")) {
          const { runs } = await payrollApi.runs(
            { take: 24 },
            controller.signal,
          );
          next["payrollRuns"] = runs.map((run) => ({
            value: run.id,
            /* The period and the status, because "which run" on a month with
               an off-cycle one beside it is otherwise unanswerable. */
            label: `${run.period}, ${run.status.toLowerCase()}`,
          }));
        }
        if (!cancelled) setOptions(next);
      } catch {
        /* An options list that will not load leaves the filter empty and says
           so below, rather than taking the whole builder down with it. */
        if (!cancelled) setOptions({});
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [sources]);

  return options;
}

function Filters({
  dataset,
  filters,
  onChange,
}: {
  dataset: ApiDataset;
  filters: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  const fetched = useFilterOptions(dataset);
  if (dataset.filters.length === 0) return null;
  return (
    <>
      {dataset.filters.map((filter) => (
        <Field
          key={filter.key}
          label={filter.label}
          {...(filter.required ? { required: true } : { optional: true })}
          {...(filter.note ? { help: filter.note } : {})}
        >
          {filter.kind === "select" ? (
            <Select
              value={filters[filter.key] ?? ""}
              onChange={(event) =>
                onChange({ ...filters, [filter.key]: event.target.value })
              }
            >
              <option value="">{filter.required ? "Choose one" : "Any"}</option>
              {(filter.options ?? []).map((option) => (
                <option key={option} value={option}>
                  {codeLabel(option)}
                </option>
              ))}
              {(fetched[filter.optionsFrom ?? ""] ?? []).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              type={filter.kind === "date" ? "date" : "text"}
              value={filters[filter.key] ?? ""}
              onChange={(event) =>
                onChange({ ...filters, [filter.key]: event.target.value })
              }
            />
          )}
        </Field>
      ))}
    </>
  );
}

/** One cell. Money is money; an absence is an em dash and never a zero. */
function Cell({ value, kind }: { value: ApiCell; kind: string }) {
  if (value === null) return <span className="text-faint">—</span>;
  if (kind === "money" && typeof value === "number") {
    return <Money amount={value / 100} decimals />;
  }
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  return <>{String(value)}</>;
}

function Result({
  result,
  onSave,
}: {
  result: ApiReportResult;
  onSave: () => void;
}) {
  return (
    <LedgerSection
      title={
        result.grouped
          ? `By ${result.grouped.label.toLowerCase()}`
          : `${result.rowCount.toLocaleString()} ${result.rowCount === 1 ? "row" : "rows"}`
      }
      action={
        <Button variant="outline" size="sm" onClick={onSave}>
          Save this report
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {result.withheld.length > 0 && (
          <div className="pt-3">
            {result.withheld.map((each) => (
              <p key={each.key} className="text-body-sm text-muted">
                {each.label} is left out: {each.reason}
              </p>
            ))}
          </div>
        )}
        {result.truncated && (
          <p className="pt-3">
            <StatusLine tone="waiting" className="whitespace-normal">
              This is only the first part. Narrow it down to see the rest.
            </StatusLine>
          </p>
        )}

        {result.rows.length === 0 ? (
          <EmptyState
            plain
            mood="search"
            icon={<SearchX aria-hidden="true" />}
            title="Nothing matched"
          />
        ) : (
          <>
            <div className="hidden sm:block">
              <TableWrap className={LEDGER_TABLE}>
                <THead>
                  {result.columns.map((column) => (
                    <TH key={column.key}>{column.label}</TH>
                  ))}
                </THead>
                <TBody>
                  {result.rows.map((row, index) => (
                    <TR key={index}>
                      {row.map((cell, cellIndex) => (
                        <TD key={cellIndex}>
                          <Cell
                            value={cell}
                            kind={result.columns[cellIndex]?.kind ?? "text"}
                          />
                        </TD>
                      ))}
                    </TR>
                  ))}
                </TBody>
              </TableWrap>
            </div>

            {/* A report's columns are whatever the reader chose, so there is no
                fixed shape to design a card around — the first column stands
                in for a title (it is what the reader put first) and every
                other column is a label/value row, generic over any dataset. */}
            <ul className="divide-y divide-line sm:hidden">
              {result.rows.map((row, index) => (
                <li
                  key={index}
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
                >
                  {row.length > 0 && (
                    <p className="text-body-sm font-medium text-ink">
                      <Cell
                        value={row[0] ?? null}
                        kind={result.columns[0]?.kind ?? "text"}
                      />
                    </p>
                  )}
                  {row.slice(1).map((cell, cellIndex) => (
                    <div
                      key={cellIndex + 1}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="text-body-sm text-muted">
                        {result.columns[cellIndex + 1]?.label}
                      </span>
                      <span className="text-body-sm text-ink">
                        <Cell
                          value={cell}
                          kind={result.columns[cellIndex + 1]?.kind ?? "text"}
                        />
                      </span>
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          </>
        )}

        {result.totals.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <p className="text-body-sm font-semibold text-ink">Totals</p>
            {result.totals.map((total) => {
              const column = result.columns.find(
                (each) => each.key === total.column,
              );
              return (
                <p key={total.column} className="text-body-sm text-body">
                  <span className="text-muted">
                    {column?.label ?? total.column}:
                  </span>{" "}
                  {/* Never rendered as 0. `null` means nothing was present,
                      which is a different fact from a total of nothing. */}
                  {total.value === null ? (
                    <span className="text-muted">no figure recorded</span>
                  ) : column?.kind === "money" ? (
                    <Money amount={total.value / 100} decimals />
                  ) : (
                    total.value
                  )}
                  <span className="ml-2 text-body-sm text-muted">
                    {totalNote(total)}
                  </span>
                </p>
              );
            })}
          </div>
        )}
      </div>
    </LedgerSection>
  );
}

function SavedList({ read }: { read: ReturnType<typeof useSavedReports> }) {
  const mutations = useReportMutations();
  const [removing, setRemoving] = useState<ApiSavedReport | null>(null);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  if (!read.available || read.loading) return null;
  if (read.error) {
    return (
      <LoadFailure
        subject="your saved reports"
        error={read.error}
        onRetry={read.reload}
      />
    );
  }
  if (!read.data || read.data.length === 0) return null;

  return (
    <LedgerSection title="Saved reports">
      <ul className="divide-y divide-line">
        {read.data.map((report) => (
          <li key={report.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">{report.name}</p>
              <p className="flex flex-wrap gap-x-3 text-body-sm text-muted">
                <span>{report.datasetLabel ?? "No longer available"}</span>
                {report.shared && <span>Shared</span>}
                {report.description && <span>{report.description}</span>}
              </p>
            </div>
            <ExportButton
              label="Download"
              download={() => reportsApi.download(report.id, report.name)}
            />
            {report.mine && (
              <RowActions
                label={`More for ${report.name}`}
                items={[
                  {
                    label: "Delete",
                    icon: <Trash2 aria-hidden="true" className="size-4" />,
                    tone: "danger" as const,
                    onSelect: () => {
                      setRefused(null);
                      setRemoving(report);
                      setAsking(true);
                    },
                  },
                ]}
              />
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Delete ${removing?.name ?? "this report"}?`}
        body={
          removing?.shared
            ? "Everybody it is shared with loses it too."
            : "This cannot be undone."
        }
        confirmLabel="Delete"
        loading={deleting}
        {...(refused ? { notice: refused } : {})}
        onConfirm={() => {
          if (!removing) return;
          setDeleting(true);
          setRefused(null);
          mutations.remove(removing.id).then(
            () => {
              setDeleting(false);
              setAsking(false);
              read.reload();
            },
            (error: unknown) => {
              setDeleting(false);
              setRefused(
                error instanceof ApiError
                  ? error.message
                  : "Could not delete it. Try again.",
              );
            },
          );
        }}
      />
    </LedgerSection>
  );
}

function SaveDialog({
  open,
  definition,
  onClose,
  onDone,
}: {
  open: boolean;
  /** Null while closed, or if the reader has since invalidated the run. */
  definition: ApiReportDefinition | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useReportMutations();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Save this report"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={name.trim() === ""}
            onClick={() => {
              void (async () => {
                if (!definition) return;
                setBusy(true);
                setFailure(null);
                try {
                  await mutations.save({
                    name,
                    ...(description ? { description } : {}),
                    definition,
                    shared,
                  });
                  onDone();
                } catch (error) {
                  setFailure(
                    error instanceof ApiError
                      ? error.message
                      : "Something went wrong. Try again.",
                  );
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Save report
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" required>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Pay by department"
          />
        </Field>
        <Field label="What it is for" optional>
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Checkbox
          label="Share it with everybody"
          checked={shared}
          onChange={(event) => setShared(event.target.checked)}
        />
        {/* Sharing never widens a permission: the API leaves out the columns a
            reader may not see and tells them which. */}
        {shared && (
          <p className="text-body-sm text-muted">
            People only see the parts they are allowed to see.
          </p>
        )}
        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}
