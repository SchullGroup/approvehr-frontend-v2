"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  FilterBar,
  Input,
  LEDGER_TABLE,
  LoadState,
  RowActions,
  Select,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
  useToast,
  type AppliedFilter,
  type StatusTone,
} from "@/components/ui";
import {
  BulkBar,
  BulkResults,
  type BulkChoice,
} from "@/components/hiring/bulk-bar";
import { EveryoneDialog } from "@/components/hiring/bulk-dialogs";
import { RejectDialog } from "@/components/hiring/reject-dialog";
import { PostingScreeningNote } from "@/components/hiring/screening/posting-note";
import {
  ScoreFilterFields,
  useScoreFilterState,
} from "@/components/hiring/screening/score-filters";
import { LoadMore } from "@/components/portal/load-more";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiApplication, ApplicationStatus } from "@/lib/api/careers";
import { downloadCsv, toCsv } from "@/lib/csv";
import { candidateHref } from "@/lib/hiring/candidate-href";
import { sourceLabel } from "@/lib/hiring/form-wire";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import type { BulkOutcome, BulkProgress } from "@/lib/hiring/pipeline/model";
import {
  QUEUE_BULK_MAX,
  confirmedRows,
  queueCsvRows,
  runQueue,
} from "@/lib/hiring/pipeline/queue-bulk";
import { useBulkSelection } from "@/lib/hiring/pipeline/use-bulk-selection";
import { useRejectionReasons } from "@/lib/hiring/pipeline/use-pipeline";
import { scoresAreSent } from "@/lib/hiring/screening/score";
import {
  queueMatching,
  useApplications,
  useCareersAnalytics,
  usePostingIndex,
  usePostings,
  useScreeningActions,
  type ApplicationFilters,
} from "@/lib/store/careers";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort, formatDay } from "@/lib/time";
import { useDebounced } from "@/lib/use-debounced";
import { PlaceDialog } from "./place-dialog";
import { reasonText } from "./reason-text";

/** Everybody who has applied, for finding one person or doing many at once. */

const STATUS: Record<ApplicationStatus, [StatusTone, string]> = {
  RECEIVED: ["waiting", "New"],
  ADVANCED: ["moving", "Moved forward"],
  DECLINED: ["quiet", "Turned down"],
  WITHDRAWN: ["quiet", "Withdrew"],
};

/** Whoever has moved forward is known by their candidate record from then on. */
const hrefOf = (row: ApiApplication): string =>
  row.candidateId
    ? candidateHref(row.candidateId, "candidate")
    : candidateHref(row.id, "applicant");

export function AllApplicants({
  job,
  onJob,
  views,
  startStatus,
}: {
  job: string;
  onJob: (postingId: string) => void;
  views: React.ReactNode;
  startStatus: ApplicationStatus | "ALL";
}) {
  const [status, setStatus] = useState<ApplicationStatus | "ALL">(startStatus);
  const [source, setSource] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [search, setSearch] = useState("");
  const score = useScoreFilterState();
  const query = useDebounced(search.trim(), 300);
  const backwards = from !== "" && to !== "" && from > to;

  const postings = usePostings();
  const index = usePostingIndex(postings.postings);
  const sources = useCareersAnalytics();
  const filters: ApplicationFilters = {
    ...(status === "ALL" ? {} : { status }),
    ...(job ? { postingId: job } : {}),
    ...(source ? { source } : {}),
    ...(query ? { q: query } : {}),
    ...(from && !backwards ? { from } : {}),
    ...(to && !backwards ? { to } : {}),
    ...(flagged ? { flagged } : {}),
    ...(duplicate ? { duplicate } : {}),
    ...score.filters,
    sort: score.sort,
  };
  const people = useApplications(filters);
  const stale = people.settling || search.trim() !== query;
  const [results, setResults] = useState<{
    what: string;
    outcome: BulkOutcome;
  } | null>(null);

  const sourceOptions = useMemo(
    () =>
      (sources.analytics?.perSource ?? [])
        .map((entry) => entry.source)
        .filter((name) => name !== "Not given"),
    [sources.analytics],
  );

  /* A score only means something against one job's criteria. */
  const chooseJob = (next: string) => {
    onJob(next);
    if (next === "") score.dropAdvertOnly();
  };

  const chip = (
    on: boolean,
    label: string,
    value: string,
    onClear: () => void,
  ): AppliedFilter[] => (on ? [{ label, value, onClear }] : []);
  const applied: AppliedFilter[] = [
    ...chip(job !== "", "Job", index.get(job)?.title ?? "One job", () =>
      chooseJob(""),
    ),
    ...chip(
      status !== "ALL",
      "Status",
      status === "ALL" ? "" : STATUS[status][1],
      () => setStatus("ALL"),
    ),
    ...chip(source !== "", "Came from", sourceLabel(source) ?? source, () =>
      setSource(""),
    ),
    ...chip(from !== "", "Applied from", from && formatDay(from), () =>
      setFrom(""),
    ),
    ...chip(to !== "", "Applied to", to && formatDay(to), () => setTo("")),
    ...chip(flagged, "Showing", "Answers to check", () => setFlagged(false)),
    ...chip(duplicate, "Showing", "Applied before", () => setDuplicate(false)),
    ...score.chips,
  ];
  const narrowed = applied.length > 0 || search.trim() !== "";
  const clearAll = () => {
    chooseJob("");
    setStatus("ALL");
    setSource("");
    setFrom("");
    setTo("");
    setFlagged(false);
    setDuplicate(false);
    setSearch("");
    score.clear();
  };

  return (
    <LedgerPage>
      <PageHeader title="Candidates" />
      <PageBody className="flex flex-col gap-5">
        <div className="flex">{views}</div>
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Find a name or email"
          searchLabel="Find somebody by name or email"
          applied={applied}
          onClearAll={clearAll}
          {...(narrowed ? { count: people.total ?? undefined } : {})}
          noun={["person", "people"]}
        >
          <Field label="Job">
            <Select
              value={job}
              onChange={(event) => chooseJob(event.target.value)}
            >
              <option value="">All jobs</option>
              {postings.postings.map((posting) => (
                <option key={posting.id} value={posting.id}>
                  {posting.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as ApplicationStatus | "ALL")
              }
            >
              <option value="ALL">Any</option>
              {Object.entries(STATUS).map(([value, [, label]]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Came from">
            <Select
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              <option value="">Anywhere</option>
              {sourceOptions.map((name) => (
                <option key={name} value={name}>
                  {sourceLabel(name) ?? name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Applied from">
            <Input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field
            label="Applied to"
            {...(backwards ? { error: "That is before the first date." } : {})}
          >
            <Input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
          {scoresAreSent(
            people.applications,
            score.narrowed || score.sort !== "newest",
          ) && <ScoreFilterFields state={score} needsAdvert={job === ""} />}
          <div className="flex flex-col justify-end gap-2.5 pb-1.5">
            <Checkbox
              label="Answers to check"
              checked={flagged}
              onChange={(event) => setFlagged(event.target.checked)}
            />
            <Checkbox
              label="Applied before"
              checked={duplicate}
              onChange={(event) => setDuplicate(event.target.checked)}
            />
          </div>
        </FilterBar>

        {job && <PostingScreeningNote postingId={job} />}

        {results && (
          <BulkResults
            what={results.what}
            outcome={results.outcome}
            onDismiss={() => setResults(null)}
          />
        )}

        <LoadState
          loading={people.loading}
          subject="candidates"
          error={people.error}
          onRetry={() => void people.reload()}
          skeleton="table"
        >
          {people.applications.length === 0 && !stale ? (
            <EmptyState
              plain
              mood={narrowed ? "search" : "waiting"}
              title={narrowed ? "Nobody matches" : "Nobody has applied yet"}
              action={
                narrowed ? (
                  <Button variant="secondary" size="sm" onClick={clearAll}>
                    Clear filters
                  </Button>
                ) : (
                  <ButtonLink href="/hiring" variant="secondary" size="sm">
                    Go to jobs
                  </ButtonLink>
                )
              }
            />
          ) : (
            <Rows
              key={JSON.stringify(filters)}
              people={people}
              needsJob={(row) =>
                index.get(row.postingId)?.requisitionId === null
              }
              filters={filters}
              chips={applied}
              stale={stale}
              onResults={setResults}
            />
          )}
        </LoadState>
      </PageBody>
    </LedgerPage>
  );
}

/* ------------------------------------------------------------------- the rows */

function Rows({
  people,
  needsJob,
  filters,
  chips,
  stale,
  onResults,
}: {
  people: ReturnType<typeof useApplications>;
  /** Their advert was never tied to a job, so moving them on has to ask. */
  needsJob: (row: ApiApplication) => boolean;
  filters: ApplicationFilters;
  chips: AppliedFilter[];
  stale: boolean;
  onResults: (results: { what: string; outcome: BulkOutcome } | null) => void;
}) {
  const router = useRouter();
  const timeZone = useOrgTimezone();
  const toast = useToast();
  const reasons = useRejectionReasons();
  const screening = useScreeningActions();
  const selection = useBulkSelection("queue");
  const [dialog, setDialog] = useState<
    "advance" | "decline" | "everyone" | null
  >(null);
  const [one, setOne] = useState<{
    row: ApiApplication;
    act: "place" | "decline";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<BulkProgress | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const rows = people.applications;
  const fresh = rows
    .filter((row) => row.status === "RECEIVED")
    .map((row) => row.id);
  const scored = rows.some((row) => row.fit?.fit.score != null);
  const total = people.total ?? rows.length;
  const beyond =
    !selection.everyone && people.hasMore && selection.allOf(fresh);
  /* The list's own count is how many would be moved or turned down only when it
     holds new people and nobody else. */
  const onlyNew = filters.status === "RECEIVED";
  const more = beyond && onlyNew ? total : 0;
  const offer =
    more > rows.length && more <= QUEUE_BULK_MAX ? { count: more } : null;

  /** Exactly who the bar counted, or a refusal that says the list has changed. */
  async function chosen(): Promise<ApiApplication[]> {
    if (!selection.everyone)
      return rows.filter((row) => selection.picked.has(row.id));
    const found = await queueMatching(
      filters,
      QUEUE_BULK_MAX + 1,
      new AbortController().signal,
    );
    return confirmedRows(found, selection.everyone.count).filter(
      (row) => row.status === "RECEIVED",
    );
  }

  async function run(
    what: string,
    act: (row: ApiApplication) => Promise<void>,
  ) {
    setBusy(true);
    setProgress(null);
    onResults(null);
    setProblem(null);
    try {
      const outcome = await runQueue({
        rows: await chosen(),
        act,
        onProgress: setProgress,
      });
      onResults({ what, outcome });
      selection.clear();
      setDialog(null);
      await people.reload();
    } catch (error) {
      setProblem(sentenceOf(error));
      setDialog(null);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function exportChosen() {
    try {
      const sheet = queueCsvRows(await chosen());
      downloadCsv("candidates.csv", toCsv(sheet.headers, sheet.rows));
      toast.push({ title: "Downloaded candidates.csv", tone: "success" });
    } catch (error) {
      setProblem(sentenceOf(error));
    }
  }

  async function forward(row: ApiApplication, requisitionId?: string) {
    setBusy(true);
    setProblem(null);
    try {
      const result = await people.advance(
        row.id,
        requisitionId ? { requisitionId } : {},
      );
      router.push(candidateHref(result.candidateId, "candidate"));
    } catch (error) {
      setProblem(sentenceOf(error));
    } finally {
      setBusy(false);
    }
  }

  const n = selection.size.toLocaleString("en-NG");
  const who = `${n} ${selection.size === 1 ? "person" : "people"}`;
  const tick = (row: ApiApplication) => (
    <Checkbox
      hiddenLabel={`Select ${row.name}`}
      checked={selection.isSelected(row.id)}
      disabled={Boolean(selection.everyone) || busy}
      onChange={() => selection.toggle(row.id)}
    />
  );
  const menu = (row: ApiApplication) => (
    <RowActions
      label={`Actions for ${row.name}`}
      items={[
        {
          label: "Move forward",
          onSelect: () =>
            needsJob(row) ? setOne({ row, act: "place" }) : void forward(row),
        },
        {
          label: "Turn down",
          tone: "danger",
          onSelect: () => setOne({ row, act: "decline" }),
        },
      ]}
    />
  );

  return (
    <>
      <BulkBar
        selection={selection}
        busy={busy}
        progress={progress}
        offer={offer ? { count: offer.count, where: "in this list" } : null}
        onChoose={(choice: BulkChoice) => {
          setProblem(null);
          if (choice === "move") setDialog("advance");
          else if (choice === "reject") setDialog("decline");
          else if (choice === "everyone") setDialog("everyone");
          else if (choice === "export") void exportChosen();
          else if (choice === "clear") selection.clear();
        }}
        choices={["move", "reject", "export", "clear"]}
        labels={{ move: "Move forward", reject: "Turn down" }}
      />
      {more > QUEUE_BULK_MAX && (
        <p className="text-body-sm text-muted">
          You can do {QUEUE_BULK_MAX} people at a time. Filter the list first.
        </p>
      )}
      {beyond && !onlyNew && (
        <p className="text-body-sm text-muted">
          To choose everybody new, filter the list to New first.
        </p>
      )}
      {problem && !one && (
        <p role="alert" className="text-body-sm text-ink">
          {problem}
        </p>
      )}

      <div
        aria-busy={stale}
        className={stale ? "opacity-60 transition-opacity" : undefined}
      >
        <div className="hidden sm:block">
          <TableWrap className={LEDGER_TABLE} caption="Candidates">
            <THead>
              {fresh.length > 0 && (
                <TH className="w-10">
                  <Checkbox
                    hiddenLabel="Select everybody new on this page"
                    checked={selection.allOf(fresh)}
                    indeterminate={selection.someOf(fresh)}
                    disabled={Boolean(selection.everyone) || busy}
                    onChange={() => selection.toggleMany(fresh)}
                  />
                </TH>
              )}
              <TH>Name</TH>
              <TH>Job</TH>
              <TH>Status</TH>
              {scored && <TH align="right">Fit</TH>}
              <TH align="right">Applied</TH>
              {fresh.length > 0 && (
                <TH className="w-12">
                  <span className="sr-only">Actions</span>
                </TH>
              )}
            </THead>
            <TBody>
              {rows.map((row) => {
                const [tone, label] = STATUS[row.status];
                const isNew = row.status === "RECEIVED";
                return (
                  <TR
                    key={row.id}
                    interactive
                    onClick={rowClick(() => router.push(hrefOf(row)))}
                  >
                    {fresh.length > 0 && <TD>{isNew && tick(row)}</TD>}
                    <TDPrimary
                      title={
                        <TextLink href={hrefOf(row)} className="text-ink">
                          {row.name}
                        </TextLink>
                      }
                      subtitle={row.email}
                    />
                    <TD>{row.postingTitle}</TD>
                    <TD>
                      <StatusLine tone={tone}>{label}</StatusLine>
                    </TD>
                    {scored && (
                      <TD align="right" className="tabular font-semibold">
                        {row.fit?.fit.score ?? ""}
                      </TD>
                    )}
                    <TD align="right" className="tabular whitespace-nowrap">
                      {formatDateShort(row.appliedAt, timeZone)}
                    </TD>
                    {fresh.length > 0 && (
                      <TD align="right">{isNew && menu(row)}</TD>
                    )}
                  </TR>
                );
              })}
            </TBody>
          </TableWrap>
        </div>

        <ul className="divide-y divide-line border-y border-line sm:hidden">
          {rows.map((row) => {
            const [tone, label] = STATUS[row.status];
            return (
              <li key={row.id} className="relative py-4">
                <div className="flex items-start justify-between gap-4">
                  <TextLink
                    href={hrefOf(row)}
                    className="min-w-0 break-words text-body-md text-ink after:absolute after:inset-0"
                  >
                    {row.name}
                  </TextLink>
                  <span className="tabular shrink-0 text-meta text-muted">
                    {formatDateShort(row.appliedAt, timeZone)}
                  </span>
                </div>
                <p className="mt-0.5 text-meta text-muted">
                  {row.postingTitle}
                </p>
                <div className="mt-2 text-body-sm">
                  <StatusLine tone={tone}>{label}</StatusLine>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <LoadMore
        shown={rows.length}
        total={people.total}
        noun={["person", "people"]}
        hasMore={people.hasMore}
        loading={people.loadingMore}
        error={people.moreError}
        onLoadMore={people.loadMore}
      />

      <ConfirmDialog
        open={dialog === "advance"}
        onClose={() => setDialog(null)}
        title={`Move ${who} forward?`}
        body="Each goes to the first stage of the job they applied for."
        confirmLabel="Move forward"
        tone="primary"
        loading={busy}
        onConfirm={() =>
          void run("Moved forward", async (row) => {
            await screening.advance(row.id, {});
          })
        }
      />
      <RejectDialog
        open={dialog === "decline"}
        onClose={() => setDialog(null)}
        subject={who}
        title={`Turn ${who} down?`}
        confirmLabel="Turn down"
        reasons={reasons.items}
        busy={busy}
        onConfirm={(choice) =>
          void run("Turned down", async (row) => {
            await screening.decline(row.id, reasonText(reasons.items, choice));
          })
        }
      />
      <EveryoneDialog
        open={dialog === "everyone" && offer !== null}
        onClose={() => setDialog(null)}
        count={offer?.count ?? 0}
        where="in this list"
        applied={chips}
        onConfirm={() => {
          if (!offer) return;
          selection.chooseEveryone(offer.count);
          setDialog(null);
        }}
      />

      <PlaceDialog
        who={one?.act === "place" ? one.row : null}
        busy={busy}
        refused={problem}
        onClose={() => {
          setOne(null);
          setProblem(null);
        }}
        onConfirm={(requisitionId) =>
          one && void forward(one.row, requisitionId)
        }
      />
      <RejectDialog
        open={one?.act === "decline"}
        onClose={() => {
          setOne(null);
          setProblem(null);
        }}
        subject={one?.row.name ?? ""}
        title={`Turn ${one?.row.name ?? "them"} down?`}
        confirmLabel="Turn down"
        reasons={reasons.items}
        busy={busy}
        error={problem}
        onConfirm={(choice) => {
          if (!one) return;
          setBusy(true);
          setProblem(null);
          people
            .decline(one.row.id, reasonText(reasons.items, choice))
            .then(() => setOne(null))
            .catch((error: unknown) => setProblem(sentenceOf(error)))
            .finally(() => setBusy(false));
        }}
      />
    </>
  );
}
