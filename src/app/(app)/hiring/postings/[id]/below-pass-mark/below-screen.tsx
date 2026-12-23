"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import {
  Button,
  ButtonLink,
  Checkbox,
  EmptyState,
  Field,
  FilterBar,
  LoadState,
  Select,
  Skeleton,
  TextLink,
  useToast,
  type AppliedFilter,
} from "@/components/ui";
import { LoadMore } from "@/components/portal/load-more";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import {
  BulkBar,
  BulkResults,
  type BulkChoice,
} from "@/components/hiring/bulk-bar";
import { EveryoneDialog } from "@/components/hiring/bulk-dialogs";
import { RejectDialog } from "@/components/hiring/reject-dialog";

import { KeepDialog } from "@/components/hiring/screening/keep-dialog";

import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import { useEmailReadiness } from "@/lib/hiring/pipeline/use-comms";
import { useBulkSelection } from "@/lib/hiring/pipeline/use-bulk-selection";
import { useRejectionReasons } from "@/lib/hiring/pipeline/use-pipeline";
import type {
  BelowFilters,
  BelowKind,
  BelowOutcome,
  BelowRow,
  BelowState,
  BelowTarget,
} from "@/lib/hiring/screening/model";
import { count } from "@/lib/hiring/screening/score";
import { useScreeningGateway } from "@/lib/hiring/screening/use-gateway";
import {
  useBelowCount,
  useBelowList,
  usePassMark,
} from "@/lib/hiring/screening/use-screening";
import { usePermissions } from "@/lib/permissions";
import { usePosting } from "@/lib/store/careers-form";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { useDebounced } from "@/lib/use-debounced";
import { candidateHref } from "@/lib/hiring/candidate-href";

/**
 * The people below the pass mark, for a person to confirm.
 *
 * ## Nobody is rejected until you press the button
 *
 * The pass mark and the knockout answers **flag** people. This is where they are
 * gathered, with the reason each one is here, and a person reads them, keeps the
 * ones who should stay, and rejects the rest in bulk, with a reason from the
 * company's own list. The line at the top says so, and so does the dialog.
 *
 * ## The same dialog as everywhere else
 *
 * Rejecting here is the rejecting the board and the queue do: a structured reason
 * is required, and the **"Send decline emails" tick starts off every time it
 * opens**. Nothing is emailed by a selection, by a pass mark or by a count.
 *
 * ## "Everyone" is a number somebody confirmed
 *
 * Ticking everything shown offers to take everyone the filters match, names the
 * exact count, and asks. The action then carries that count, and if the list
 * changed in the meantime nothing is done and the person is told.
 */

const HOME = [{ href: "/hiring", label: "Jobs" }];

const REASON_OPTIONS: { value: BelowKind; label: string }[] = [
  { value: "FIT", label: "Fit score" },
  { value: "ASSESSMENT", label: "Assessment result" },
  { value: "KNOCKOUT", label: "A flagged answer" },
];

const STATE_OPTIONS: { value: BelowState; label: string }[] = [
  { value: "WAITING", label: "Waiting to be screened" },
  { value: "IN_PIPELINE", label: "Already in the pipeline" },
];

/** One per click. The same key is the same action, so a double click is one. */
const newKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

export function BelowScreen({ id }: { id: string }) {
  const { can, loading } = usePermissions();
  return (
    <LedgerPage>
      {!loading && can("MANAGE_HIRING") ? (
        <Below id={id} />
      ) : (
        <>
          <PageHeader title="Below the pass mark" breadcrumb={HOME} />
          <PageBody>
            {loading ? (
              <>
                <Skeleton className="h-40 w-full" />
                <span className="sr-only-focusable">Loading</span>
              </>
            ) : (
              <EmptyState
                plain
                icon={<Lock aria-hidden="true" />}
                title="You cannot open this list"
                description="Ask whoever runs hiring to add you."
                action={
                  <ButtonLink href="/hiring" variant="secondary" size="sm">
                    Back to jobs
                  </ButtonLink>
                }
              />
            )}
          </PageBody>
        </>
      )}
    </LedgerPage>
  );
}

function Below({ id }: { id: string }) {
  const gateway = useScreeningGateway();
  const advert = usePosting(id);
  const toast = useToast();
  const reasons = useRejectionReasons();
  const readiness = useEmailReadiness(true);
  const passMark = usePassMark(id);
  const total = useBelowCount(id);

  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim(), 300);
  const [reason, setReason] = useState<BelowKind | "">("");
  const [state, setState] = useState<BelowState | "">("");

  const filters: BelowFilters = {
    ...(query ? { q: query } : {}),
    ...(reason ? { reason } : {}),
    ...(state && gateway.supports.belowState ? { state } : {}),
  };
  const list = useBelowList(id, filters);
  const scope = JSON.stringify([id, filters]);
  const selection = useBulkSelection(scope);

  const [rejecting, setRejecting] = useState(false);
  const [everyoneAsk, setEveryoneAsk] = useState(false);
  const [keeping, setKeeping] = useState<BelowRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [keepError, setKeepError] = useState<string | null>(null);
  const [keepBusy, setKeepBusy] = useState(false);
  const [results, setResults] = useState<{
    what: string;
    outcome: BelowOutcome;
  } | null>(null);

  const screening = `/hiring/postings/${id}?tab=screening`;
  const crumbs = [
    ...HOME,
    { href: screening, label: advert.posting?.title ?? "Advert" },
  ];

  const stale = list.settling || search.trim() !== query;
  const rows = list.rows;
  const ids = rows.map((row) => row.id);
  const shownTotal = list.total ?? rows.length;
  const emailsSupported = readiness.data?.supported === true;

  const applied: AppliedFilter[] = [
    ...(reason
      ? [
          {
            label: "Below because of",
            value: REASON_OPTIONS.find((o) => o.value === reason)?.label ?? "",
            onClear: () => setReason(""),
          },
        ]
      : []),
    ...(state && gateway.supports.belowState
      ? [
          {
            label: "Where they are",
            value: STATE_OPTIONS.find((o) => o.value === state)?.label ?? "",
            onClear: () => setState(""),
          },
        ]
      : []),
  ];
  const narrowed = applied.length > 0 || search.trim() !== "";
  const clearAll = () => {
    setSearch("");
    setReason("");
    setState("");
  };

  const offer =
    !selection.everyone &&
    list.hasMore &&
    shownTotal > rows.length &&
    selection.allOf(ids)
      ? { count: shownTotal }
      : null;

  const target = (): BelowTarget =>
    selection.everyone
      ? {
          kind: "filter",
          postingId: id,
          filters,
          expected: selection.everyone.count,
        }
      : { kind: "ids", postingId: id, ids: [...selection.picked] };

  async function reject(choice: {
    reasonId: string;
    note: string | null;
    sendEmail: boolean;
  }) {
    setBusy(true);
    setProgress(null);
    setRejectError(null);
    setResults(null);
    try {
      const outcome = await gateway.below.reject({
        target: target(),
        decision: {
          reasonId: choice.reasonId,
          note: choice.note,
          /* Only ever true when the person ticked it in the dialog. */
          sendEmails: choice.sendEmail,
        },
        idempotencyKey: newKey(),
        signal: new AbortController().signal,
        onProgress: setProgress,
      });
      /* The dialog said, before the tick was acted on, that nothing would leave. The
         API records each such email as not sent, so the result says that, and never
         "queued", which reads as on its way. */
      const blocked = readiness.data?.blockedBy ?? [];
      setResults({
        what: "Turned down",
        outcome:
          choice.sendEmail && outcome.emailed !== null && blocked.length > 0
            ? {
                ...outcome,
                emailed: 0,
                emailNote: `No email was sent. ${blocked.join(" ")} The decision is recorded, and each email is recorded as not sent on the person's record.`,
              }
            : outcome,
      });
      selection.clear();
      setRejecting(false);
      list.reload();
      total.reload();
    } catch (error) {
      setRejectError(sentenceOf(error));
      toast.push({
        title: "Nobody was turned down",
        tone: "danger",
        detail: sentenceOf(error),
      });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function keep(row: BelowRow, why: string) {
    setKeepBusy(true);
    setKeepError(null);
    try {
      await gateway.below.keep(row.id, why);
      list.remove(row.id);
      list.reload();
      total.reload();
      setKeeping(null);
      toast.push({
        title: `${row.name} is kept in the running`,
        tone: "success",
        detail: "Your reason is on their record.",
      });
    } catch (error) {
      setKeepError(sentenceOf(error));
    } finally {
      setKeepBusy(false);
    }
  }

  function choose(choice: BulkChoice) {
    if (choice === "reject") {
      setRejectError(null);
      setRejecting(true);
    } else if (choice === "everyone") setEveryoneAsk(true);
    else if (choice === "clear") selection.clear();
  }

  const n = selection.size.toLocaleString("en-NG");
  const people = `${n} ${selection.size === 1 ? "person" : "people"}`;
  const noPassMark =
    passMark.mark !== null &&
    passMark.mark.fitMin === null &&
    passMark.mark.assessmentMin === null &&
    !passMark.mark.flagKnockouts;

  return (
    <>
      <PageHeader
        title="Below the pass mark"
        breadcrumb={crumbs}
        {...(total.count && total.count.below > 0
          ? {
              subline: `${count(total.count.below)} of ${count(total.count.total)} ${total.count.total === 1 ? "applicant" : "applicants"}. Nobody is turned down until you do it.`,
            }
          : {})}
        action={
          <ButtonLink href={screening} variant="outline">
            Change the pass mark
          </ButtonLink>
        }
      />

      <PageBody className="flex flex-col gap-5">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Find a name or email"
          searchLabel="Find an applicant by name or email"
          applied={applied}
          onClearAll={clearAll}
          count={list.total ?? undefined}
          noun={["person", "people"]}
        >
          <Field label="Below because of">
            <Select
              value={reason}
              onChange={(event) =>
                setReason(event.target.value as BelowKind | "")
              }
            >
              <option value="">Any reason</option>
              {REASON_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          {gateway.supports.belowState && (
            <Field label="Where they are">
              <Select
                value={state}
                onChange={(event) =>
                  setState(event.target.value as BelowState | "")
                }
              >
                <option value="">Anywhere</option>
                {STATE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </FilterBar>

        {results && (
          <BulkResults
            what={results.what}
            outcome={results.outcome}
            onDismiss={() => setResults(null)}
          />
        )}

        <LoadState
          loading={list.loading}
          subject="this list"
          error={list.error}
          onRetry={() => list.reload()}
          skeleton="table"
        >
          {rows.length === 0 && !stale ? (
            <EmptyState
              mood={narrowed ? "search" : noPassMark ? "start" : "all-clear"}
              plain
              title={
                narrowed
                  ? "Nobody matches"
                  : noPassMark
                    ? "There is no pass mark yet"
                    : "Nobody is below the pass mark"
              }
              action={
                narrowed ? (
                  <Button variant="secondary" size="sm" onClick={clearAll}>
                    Clear filters
                  </Button>
                ) : noPassMark ? (
                  <ButtonLink href={screening} variant="accent" size="sm">
                    Set a pass mark
                  </ButtonLink>
                ) : undefined
              }
            />
          ) : (
            <>
              <BulkBar
                selection={selection}
                busy={busy}
                progress={progress}
                offer={
                  offer ? { count: offer.count, where: "in this list" } : null
                }
                onChoose={choose}
                choices={["reject", "clear"]}
                labels={{ reject: "Turn down" }}
              />
              <div
                aria-busy={stale}
                className={
                  stale
                    ? "border-t border-line opacity-60 transition-opacity"
                    : "border-t border-line transition-opacity"
                }
              >
                <div className="border-b border-line py-3">
                  <Checkbox
                    label="Everyone here"
                    checked={selection.allOf(ids)}
                    indeterminate={selection.someOf(ids)}
                    disabled={Boolean(selection.everyone) || busy}
                    onChange={() => selection.toggleMany(ids)}
                  />
                </div>
                <ul className="divide-y divide-line border-b border-line">
                  {rows.map((row) => (
                    <BelowPerson
                      key={row.id}
                      row={row}
                      selected={selection.isSelected(row.id)}
                      selectable={!selection.everyone && !busy}
                      onToggle={() => selection.toggle(row.id)}
                      onKeep={() => {
                        setKeepError(null);
                        setKeeping(row);
                      }}
                    />
                  ))}
                </ul>
              </div>
              <LoadMore
                shown={rows.length}
                total={list.total}
                noun={["person", "people"]}
                hasMore={list.hasMore}
                loading={list.loadingMore}
                error={list.moreError}
                onLoadMore={list.loadMore}
              />
            </>
          )}
        </LoadState>
      </PageBody>

      <RejectDialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        subject={people}
        title={`Turn ${people} down?`}
        confirmLabel="Turn down"
        reasons={reasons.items}
        busy={busy}
        error={rejectError}
        emailOffer={
          emailsSupported
            ? {
                label: "Email them",
                blockedBy: readiness.data?.blockedBy ?? [],
              }
            : null
        }
        onConfirm={(choice) => void reject(choice)}
      />

      <EveryoneDialog
        open={everyoneAsk && offer !== null}
        onClose={() => setEveryoneAsk(false)}
        count={offer?.count ?? 0}
        where="below the pass mark here"
        applied={applied}
        onConfirm={() => {
          if (!offer) return;
          selection.chooseEveryone(offer.count);
          setEveryoneAsk(false);
        }}
      />

      <KeepDialog
        open={keeping !== null}
        onClose={() => setKeeping(null)}
        name={keeping?.name ?? "this person"}
        busy={keepBusy}
        error={keepError}
        onConfirm={(why) => keeping && void keep(keeping, why)}
      />
    </>
  );
}

/** One person, and why they are here. Their record holds everything else. */
function BelowPerson({
  row,
  selected,
  selectable,
  onToggle,
  onKeep,
}: {
  row: BelowRow;
  selected: boolean;
  selectable: boolean;
  onToggle: () => void;
  onKeep: () => void;
}) {
  const timeZone = useOrgTimezone();
  return (
    <li className="flex items-start gap-3 py-4">
      <Checkbox
        className="mt-0.5"
        hiddenLabel={`Select ${row.name}`}
        checked={selected}
        disabled={!selectable}
        onChange={onToggle}
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <TextLink
            href={candidateHref(row.id, "applicant")}
            className="text-body-md text-ink"
          >
            {row.name}
          </TextLink>
          <span className="text-meta text-muted">
            {row.stage
              ? `At ${row.stage}`
              : `Applied ${formatDateShort(row.appliedAt, timeZone)}`}
          </span>
        </p>
        <ul className="mt-1 text-body-sm text-body">
          {row.reasons.map((reason) => (
            <li key={reason.kind}>{reason.text}</li>
          ))}
          {row.flagged.map((answer) => (
            <li key={answer.question}>
              {answer.question} Answered {answer.answer}.
            </li>
          ))}
        </ul>
      </div>
      <Button variant="outline" size="sm" onClick={onKeep}>
        Keep
        <span className="sr-only"> {row.name}</span>
      </Button>
    </li>
  );
}
