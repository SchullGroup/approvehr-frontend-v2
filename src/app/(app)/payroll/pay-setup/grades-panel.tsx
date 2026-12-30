"use client";

import { useMemo, useState } from "react";
import { Archive, Pencil, Plus, RotateCcw, TrendingUp } from "lucide-react";
import {
  ApprovalMark,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  Drawer,
  EmptyState,
  FilterBar,
  LEDGER_TABLE,
  LoadState,
  Money,
  RowActions,
  Stat,
  StatGrid,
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
import { naira, type ApiGrade } from "@/lib/api/grades";
import {
  useGradeEmployees,
  useGradeIncrease,
  useGradeTotals,
  useGrades,
} from "@/lib/store/grades";
import { BandMeter } from "./band-position";
import { GradeDialog, RaiseDialog } from "./grade-dialogs";

const failure = (caught: unknown) =>
  caught instanceof ApiError
    ? caught.message
    : "Something went wrong. Try again.";

const people = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

/**
 * Salary grades: what they cost, and the ladder.
 *
 * Ordered by level and not by code: "SL-2" sorts above "M10" alphabetically and
 * below it in every real company, and the ladder is what has to be read.
 *
 * Somebody outside their own band is not an error. Three rises and no re-grade
 * puts a person above the top, a new joiner starts below the bottom, so it is
 * said quietly and the drawer shows who.
 */
export function GradesPanel() {
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const grades = useGrades({
    ...(showArchived ? { includeArchived: true } : {}),
    pageSize: 100,
  });
  const totals = useGradeTotals(grades.rows);
  const { canApply } = useGradeIncrease();
  const toast = useToast();

  const editing = useOpened<ApiGrade | "new">();
  const raising = useOpened<ApiGrade>();
  const viewing = useOpened<ApiGrade>();
  const archiving = useOpened<ApiGrade>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* The next free rung. Levels are only held by live grades, so max + 1 is
     always available and a new grade never collides on the way in. */
  const nextLevel = useMemo(
    () =>
      grades.rows.reduce(
        (highest, row) =>
          row.archived ? highest : Math.max(highest, row.level),
        0,
      ) + 1,
    [grades.rows],
  );

  const asked = query.trim().toLowerCase();
  const rows = grades.rows.filter((row) =>
    `${row.code} ${row.name}`.toLowerCase().includes(asked),
  );

  /* Nothing is totalled before the read answers, or after it fails. */
  const ready = !grades.loading && !grades.error && grades.rows.length > 0;

  async function archive() {
    if (!archiving.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await grades.archive(archiving.about.id);
      archiving.close();
      viewing.close();
    } catch (caught) {
      setRefused(failure(caught));
    } finally {
      setBusy(false);
    }
  }

  const actionsFor = (row: ApiGrade): RowActionItem[] =>
    row.archived
      ? [
          {
            label: "Restore",
            icon: <RotateCcw aria-hidden="true" />,
            available: grades.editable,
            onSelect: () =>
              void grades
                .restore(row.id)
                .catch((caught: unknown) =>
                  toast.push({ title: failure(caught), tone: "danger" }),
                ),
          },
        ]
      : [
          {
            label: "Give everyone a rise",
            icon: <TrendingUp aria-hidden="true" />,
            available: row.employees > 0 && canApply,
            onSelect: () => raising.show(row),
          },
          {
            label: "Edit",
            icon: <Pencil aria-hidden="true" />,
            available: grades.editable,
            onSelect: () => editing.show(row),
          },
          {
            label: "Archive",
            icon: <Archive aria-hidden="true" />,
            available: grades.editable,
            onSelect: () => {
              setRefused(null);
              archiving.show(row);
            },
          },
        ];

  return (
    <div className="flex flex-col gap-5">
      {ready && (
        <StatGrid>
          <Stat label="Salary grades" value={String(totals.grades)} />
          <Stat label="People on a grade" value={String(totals.employees)} />
          <Stat
            label="Cost a month"
            value={
              <Money
                amount={naira(totals.monthlyPayrollKobo)}
                decimals
                size="inherit"
                className="max-sm:text-body-md"
              />
            }
          />
          <Stat label="Outside their band" value={String(totals.outsideBand)} />
        </StatGrid>
      )}
      <Card>
        <CardHeader
          level={2}
          title="Salary grades"
          action={
            grades.editable &&
            grades.rows.length > 0 && (
              <Button
                variant="accent"
                size="sm"
                onClick={() => editing.show("new")}
              >
                <Plus aria-hidden="true" className="size-4" />
                Add a grade
              </Button>
            )
          }
        />
        <CardBody className="flex flex-col gap-4">
          <LoadState
            loading={grades.loading}
            error={grades.error}
            subject="the salary bands"
            onRetry={grades.reload}
            hasData={grades.rows.length > 0}
            skeleton="table"
          >
            {grades.rows.length === 0 && !showArchived ? (
              <EmptyState
                art={<ApprovalMark state="resting" size={104} />}
                title="No grades yet"
                {...(grades.editable
                  ? {
                      action: (
                        <Button
                          variant="accent"
                          onClick={() => editing.show("new")}
                        >
                          Add the first grade
                        </Button>
                      ),
                    }
                  : {})}
              />
            ) : (
              <>
                <FilterBar
                  search={query}
                  onSearchChange={setQuery}
                  searchPlaceholder="Search code or name"
                  searchLabel="Search grades"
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
                {rows.length === 0 ? (
                  <p className="py-2 text-body-sm text-muted">
                    No grade by that code or name.
                  </p>
                ) : (
                  <TableWrap
                    caption="Salary grades, ordered by level"
                    className={LEDGER_TABLE}
                  >
                    <THead>
                      <TH className="max-sm:hidden">Level</TH>
                      <TH className="max-sm:pl-0">Grade</TH>
                      <TH className="max-md:hidden">Band a month</TH>
                      <TH align="right" className="max-sm:hidden">
                        People
                      </TH>
                      <TH align="right">Cost a month</TH>
                      <TH>
                        <span className="sr-only">More</span>
                      </TH>
                    </THead>
                    <TBody>
                      {rows.map((row) => (
                        <GradeRow
                          key={row.id}
                          row={row}
                          actions={actionsFor(row)}
                          onView={() => viewing.show(row)}
                        />
                      ))}
                    </TBody>
                  </TableWrap>
                )}
              </>
            )}
          </LoadState>
        </CardBody>
      </Card>

      {editing.about && (
        <GradeDialog
          key={editing.key}
          open={editing.open}
          grade={editing.about === "new" ? null : editing.about}
          nextLevel={nextLevel}
          onClose={editing.close}
          onSubmit={async (body) => {
            if (editing.about === "new") await grades.create(body);
            else if (editing.about) await grades.update(editing.about.id, body);
            editing.close();
          }}
        />
      )}

      {raising.about && (
        <RaiseDialog
          key={raising.key}
          open={raising.open}
          grade={raising.about}
          onClose={raising.close}
          onApplied={() => {
            raising.close();
            viewing.close();
            void grades.reload();
          }}
        />
      )}

      {viewing.about && (
        <PeopleDrawer
          key={viewing.key}
          open={viewing.open}
          grade={
            grades.rows.find((row) => row.id === viewing.about?.id) ??
            viewing.about
          }
          actions={actionsFor(viewing.about)}
          onClose={viewing.close}
        />
      )}

      <ConfirmDialog
        open={archiving.open}
        onClose={archiving.close}
        title={`Archive ${archiving.about?.code ?? ""} ${archiving.about?.name ?? ""}?`}
        confirmLabel="Archive"
        tone="primary"
        loading={busy}
        notice={refused}
        body="It is hidden, not deleted, and its level is free for another grade. Move anybody still on it first."
        onConfirm={() => void archive()}
      />
    </div>
  );
}

function Band({ grade }: { grade: ApiGrade }) {
  return (
    <span className="tabular whitespace-nowrap">
      <Money amount={naira(grade.minGrossKobo)} decimals /> to{" "}
      <Money amount={naira(grade.maxGrossKobo)} decimals />
    </span>
  );
}

function GradeRow({
  row,
  actions,
  onView,
}: {
  row: ApiGrade;
  actions: RowActionItem[];
  onView: () => void;
}) {
  return (
    <TR interactive onClick={rowClick(onView)}>
      <TD className="tabular w-px max-sm:hidden">{row.level}</TD>
      <TDPrimary
        className="w-full max-sm:pl-0 sm:w-auto"
        title={
          <span className="flex flex-wrap items-center gap-x-3">
            <button
              type="button"
              onClick={onView}
              className="text-left font-medium text-ink underline-offset-4 hover:underline"
            >
              {row.code} {row.name}
            </button>
            {row.archived && <StatusLine tone="quiet">Archived</StatusLine>}
          </span>
        }
        subtitle={
          <>
            <span className="block sm:hidden">
              {`Level ${String(row.level)}, `}
              {row.employees === 0 ? "nobody on it" : people(row.employees)}
            </span>
            {row.outsideBand > 0 && (
              <StatusLine tone="waiting" className="mt-1 flex">
                {row.outsideBand} outside this band
              </StatusLine>
            )}
          </>
        }
      />
      <TD className="max-md:hidden">
        <Band grade={row} />
      </TD>
      <TD align="right" className="tabular max-sm:hidden">
        {row.employees || <span className="text-muted">Nobody</span>}
      </TD>
      <TD align="right" className="tabular">
        {row.employees > 0 && (
          <Money amount={naira(row.monthlyPayrollKobo)} decimals />
        )}
      </TD>
      <TD align="right" className="w-px">
        <RowActions label={`More for ${row.code}`} items={actions} />
      </TD>
    </TR>
  );
}

/** Who is on a grade, each against the band. */
function PeopleDrawer({
  open,
  grade,
  actions,
  onClose,
}: {
  open: boolean;
  grade: ApiGrade;
  actions: RowActionItem[];
  onClose: () => void;
}) {
  const band = {
    minGrossKobo: grade.minGrossKobo,
    midGrossKobo: grade.midGrossKobo,
    maxGrossKobo: grade.maxGrossKobo,
  };
  const { rows, loading, error } = useGradeEmployees(grade.id, band);
  const offered = actions.filter(
    (item) => item !== "separator" && item.available !== false,
  );
  const [first, ...rest] = offered;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${grade.code} ${grade.name}`}
      footer={
        first && first !== "separator" ? (
          <div className="flex w-full items-center gap-2">
            <Button variant="accent" onClick={() => first.onSelect?.()}>
              {first.label}
            </Button>
            {rest.length > 0 && (
              <RowActions
                className="ml-auto"
                label={`More for ${grade.code} here`}
                items={rest}
              />
            )}
          </div>
        ) : undefined
      }
    >
      <p className="text-body-md font-semibold text-ink">
        <Band grade={grade} />{" "}
        <span className="text-body-sm font-normal text-muted">a month</span>
      </p>
      <LoadState
        loading={loading}
        error={error}
        subject="the people on it"
        skeleton="list"
        className="mt-6"
      >
        {rows.length === 0 ? (
          <p className="border-t border-line py-4 text-body-sm text-muted">
            Nobody yet. Put somebody on it from their record.
          </p>
        ) : (
          <ul className="mt-6 divide-y divide-line border-t border-line">
            {rows.map((person) => (
              <li key={person.id} className="py-4">
                <p className="text-body-sm font-medium text-ink">
                  {person.name}
                </p>
                <p className="text-meta text-muted">{person.jobTitle}</p>
                <BandMeter
                  className="mt-2"
                  band={band}
                  grossKobo={person.grossMonthlyKobo}
                  placement={person.position}
                  size="sm"
                />
              </li>
            ))}
          </ul>
        )}
      </LoadState>
    </Drawer>
  );
}
