"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Callout,
  ConfirmDialog,
  EmptyState,
  Field,
  FilterBar,
  LEDGER_TABLE,
  Select,
  Skeleton,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
  type AppliedFilter,
  LoadState,
} from "@/components/ui";
import { LoadMore } from "@/components/portal/load-more";
import { NoAccess } from "@/components/portal/require-permission";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { candidateHref } from "@/lib/hiring/candidate-href";
import { sentenceOf } from "@/lib/hiring/pipeline/errors";
import { channelLabel } from "@/lib/hiring/pipeline/filters";
import type { TalentEntry } from "@/lib/hiring/pipeline/model";
import {
  usePipelineGateway,
  useTags,
} from "@/lib/hiring/pipeline/use-pipeline";
import { usePermissions } from "@/lib/permissions";
import { usePagedList } from "@/lib/store/paged-list";
import { useDebounced } from "@/lib/use-debounced";

/**
 * People kept in mind for another job, across every job.
 *
 * It lists people, not applications, because whoever opens the next job asks "who have we
 * already met", and says for each one every job they have been in. Taking somebody out
 * asks first, and says that their applications are not changed.
 */

const CHANNELS = [
  "careers-page",
  "linkedin",
  "referral",
  "agency",
  "sourced",
  "x",
  "whatsapp",
  "facebook",
  "email",
] as const;

const OUTCOME_LABEL: Record<string, string> = {
  OFFER_MADE: "Offer made",
  HIRED: "Hired",
  REJECTED: "Turned down",
  WITHDRAWN: "Withdrew",
};

type Job = TalentEntry["applications"][number];

/** How it went, and why where that was given: "Rejected, not enough experience". */
const howItWent = (job: Job): string =>
  [
    OUTCOME_LABEL[job.outcome] ?? job.stageName ?? "Being considered",
    job.reason,
  ]
    .filter(Boolean)
    .join(": ");

export function TalentPoolScreen() {
  const { can, loading } = usePermissions();
  return (
    <LedgerPage>
      <PageHeader title="Talent pool" />
      <PageBody>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : can("MANAGE_HIRING") ? (
          <Pool />
        ) : (
          <NoAccess
            title="You cannot see the talent pool"
            what="This page"
            permission="MANAGE_HIRING"
          />
        )}
      </PageBody>
    </LedgerPage>
  );
}

function Pool() {
  const gateway = usePipelineGateway();
  const tags = useTags();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim(), 300);
  const [tagId, setTagId] = useState("");
  const [source, setSource] = useState("");
  const [leaving, setLeaving] = useState<TalentEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const key = JSON.stringify([gateway.mode, query, tagId, source]);
  const fetchPage = useCallback(
    async (cursor: string | null, signal: AbortSignal) => {
      const page = await gateway.talentPool.list(
        {
          ...(query ? { q: query } : {}),
          ...(tagId ? { tagId } : {}),
          ...(source ? { source } : {}),
          cursor,
          pageSize: 25,
        },
        signal,
      );
      return { rows: page.entries, total: page.total, next: page.next };
    },
    // The key is the identity of the question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, gateway],
  );
  const list = usePagedList<TalentEntry>({
    key,
    fetchPage,
    idOf: (entry) => entry.candidateId,
  });

  const stale = list.settling || search.trim() !== query;
  const chips: AppliedFilter[] = [
    ...(tagId
      ? [
          {
            label: "Tag",
            value: tags.items.find((t) => t.id === tagId)?.name ?? "Selected",
            onClear: () => setTagId(""),
          },
        ]
      : []),
    ...(source
      ? [
          {
            label: "Heard about us from",
            value: channelLabel(source),
            onClear: () => setSource(""),
          },
        ]
      : []),
  ];
  const narrowed = chips.length > 0 || search.trim() !== "";

  async function leave(entry: TalentEntry) {
    setBusy(true);
    setRefused(null);
    try {
      await gateway.talentPool.remove(entry.candidateId);
      list.remove(entry.candidateId);
      setLeaving(null);
    } catch (error) {
      setRefused(sentenceOf(error));
    } finally {
      setBusy(false);
    }
  }

  const jobs = (entry: TalentEntry) => (
    <ul
      aria-label={`Jobs ${entry.name} has been in`}
      className="flex flex-col gap-1.5"
    >
      {entry.applications.map((job) => (
        <li key={job.id}>
          <TextLink
            href={candidateHref(job.id, "application")}
            className="text-ink"
          >
            {job.role}
          </TextLink>
          <span className="block text-body-sm text-muted">
            {howItWent(job)}
          </span>
        </li>
      ))}
    </ul>
  );

  /** Why they were kept, then their tags, in words. */
  const notes = (entry: TalentEntry) => (
    <>
      {entry.note && <span className="block text-body">{entry.note}</span>}
      {entry.tags.length > 0 && (
        <span className="block text-body-sm text-muted">
          {entry.tags.map((tag) => tag.name).join(", ")}
        </span>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-5">
      {(list.rows.length > 0 || narrowed || list.loading) && (
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Name or email"
          searchLabel="Find somebody in the talent pool"
          applied={chips}
          onClearAll={() => {
            setSearch("");
            setTagId("");
            setSource("");
          }}
        >
          <Field label="Tag">
            <Select
              value={tagId}
              onChange={(event) => setTagId(event.target.value)}
            >
              <option value="">Any tag</option>
              {tags.items.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Heard about us from">
            <Select
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              <option value="">Anywhere</option>
              {CHANNELS.map((channel) => (
                <option key={channel} value={channel}>
                  {channelLabel(channel)}
                </option>
              ))}
            </Select>
          </Field>
        </FilterBar>
      )}

      <LoadState
        loading={list.loading}
        subject="the talent pool"
        error={list.error}
        onRetry={list.reload}
        skeleton="table"
      >
        {list.rows.length === 0 && !stale ? (
          <EmptyState
            mood={narrowed ? "search" : "nothing"}
            title={narrowed ? "Nobody matches" : "Nobody is in it yet"}
            description={
              narrowed
                ? undefined
                : "When a good candidate is not right for one job, choose Keep in talent pool on them."
            }
          />
        ) : (
          <div
            aria-busy={stale}
            className={
              stale
                ? "flex flex-col gap-3 opacity-60 transition-opacity"
                : "flex flex-col gap-3 transition-opacity"
            }
          >
            <TableWrap
              caption="People kept in mind for another job"
              className={LEDGER_TABLE}
            >
              <THead>
                <TH>Person</TH>
                <TH className="max-sm:hidden">Jobs they were in</TH>
                <TH className="max-md:hidden">Notes</TH>
                <TH>
                  <span className="sr-only">Take out</span>
                </TH>
              </THead>
              <TBody>
                {list.rows.map((entry) => {
                  const latest = entry.applications[0];
                  const href = latest
                    ? candidateHref(latest.id, "application")
                    : null;
                  return (
                    <TR
                      key={entry.candidateId}
                      interactive={href !== null}
                      {...(href
                        ? { onClick: rowClick(() => router.push(href)) }
                        : {})}
                    >
                      <TDPrimary
                        avatar={entry.name}
                        avatarTone="accent"
                        title={
                          href ? (
                            <TextLink href={href} className="text-ink">
                              {entry.name}
                            </TextLink>
                          ) : (
                            entry.name
                          )
                        }
                        subtitle={
                          <>
                            <span className="wrap-anywhere max-sm:hidden">
                              {entry.email}
                            </span>
                            {/* The columns after this one are not on a phone. */}
                            {entry.applications.map((job) => (
                              <span key={job.id} className="block sm:hidden">
                                <TextLink
                                  href={candidateHref(job.id, "application")}
                                  className="text-ink"
                                >
                                  {job.role}
                                </TextLink>
                                <span className="block">{howItWent(job)}</span>
                              </span>
                            ))}
                            <span className="block md:hidden">
                              {notes(entry)}
                            </span>
                          </>
                        }
                      />
                      <TD className="max-sm:hidden">{jobs(entry)}</TD>
                      <TD className="max-w-xs max-md:hidden">{notes(entry)}</TD>
                      <TD align="right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          aria-label={`Take ${entry.name} out of the talent pool`}
                          onClick={() => {
                            setRefused(null);
                            setLeaving(entry);
                          }}
                        >
                          Take out
                        </Button>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </TableWrap>

            {(list.hasMore || list.moreError) && (
              <LoadMore
                shown={list.rows.length}
                total={list.total}
                noun={["person", "people"]}
                hasMore={list.hasMore}
                loading={list.loadingMore}
                error={list.moreError}
                onLoadMore={list.loadMore}
              />
            )}
          </div>
        )}
      </LoadState>

      <ConfirmDialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title={
          leaving
            ? `Take ${leaving.name} out of the talent pool?`
            : "Take out of the talent pool?"
        }
        body={
          <>
            Their applications and the tags on them are not changed.
            {refused && <Callout tone="danger">{refused}</Callout>}
          </>
        }
        confirmLabel="Take out"
        tone="primary"
        loading={busy}
        onConfirm={() => {
          if (leaving) void leave(leaving);
        }}
      />
    </div>
  );
}
