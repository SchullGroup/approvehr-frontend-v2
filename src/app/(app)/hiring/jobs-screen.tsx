"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, Lock, Megaphone, Plus } from "lucide-react";
import {
  ButtonLink,
  EmptyState,
  FilterBar,
  LEDGER_TABLE,
  LedgerHead,
  LoadState,
  Modal,
  RowActions,
  rowClick,
  Skeleton,
  StatusLine,
  TableWrap,
  Tabs,
  TBody,
  TD,
  TDPrimary,
  TextLink,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { BackHome } from "@/components/portal/require-permission";
import { FeatureOffLine } from "@/components/portal/feature-off-line";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { advertHref, jobRows, type JobRow } from "@/lib/hiring/jobs/jobs";
import { usePermissions } from "@/lib/permissions";
import { useCareersAnalytics, usePostings } from "@/lib/store/careers";
import { useRequisitions } from "@/lib/store/recruitment";
import { PostingEditor } from "./postings/posting-editor";

/** The list is short enough to read below this; a search box would be furniture. */
const SEARCH_FROM = 9;
const PAGE = 100;

/**
 * Recruitment opens on its jobs: one row each, with its advert folded in.
 *
 * It used to open on four totals that Job adverts and Interviews repeated, and a
 * table of adverts rather than jobs. The one figure left is the one somebody can
 * act on: how many people have applied and not been looked at.
 */
export function JobsScreen() {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <LedgerPage>
        <PageHeader title="Jobs" />
        <PageBody>
          <Skeleton className="h-72 w-full" />
          <span className="sr-only">Loading your jobs</span>
        </PageBody>
      </LedgerPage>
    );
  }

  const canManage = can("MANAGE_HIRING");
  const canApprove = can("APPROVE_HIRING");

  if (!canManage && !canApprove) {
    return (
      <LedgerPage>
        <PageHeader title="Jobs" />
        <PageBody>
          <EmptyState
            plain
            icon={<Lock aria-hidden="true" />}
            title="Recruitment is not part of your role"
            description="Whoever manages access can add it."
            action={<BackHome />}
          />
        </PageBody>
      </LedgerPage>
    );
  }

  return <Jobs canManage={canManage} canApprove={canApprove} />;
}

type View = "current" | "closed";

function Jobs({
  canManage,
  canApprove,
}: {
  canManage: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const roles = useRequisitions({ pageSize: PAGE });
  const postings = usePostings();
  const analytics = useCareersAnalytics();
  const [view, setView] = useState<View>("current");
  const [search, setSearch] = useState("");
  const [advertOnly, setAdvertOnly] = useState(false);
  const [sources, setSources] = useState(false);

  const tallies = analytics.analytics?.perPosting;
  const rows = useMemo(
    () => jobRows(roles.requisitions, postings.postings, tallies ?? []),
    [roles.requisitions, postings.postings, tallies],
  );

  const current = rows.filter((row) => !row.finished);
  const closed = rows.filter((row) => row.finished);
  const shownView: View = closed.length > 0 ? view : "current";
  const inView = shownView === "current" ? current : closed;
  const needle = search.trim().toLowerCase();
  const shown = needle
    ? inView.filter((row) =>
        `${row.title} ${row.detail}`.toLowerCase().includes(needle),
      )
    : inView;

  const loading = roles.loading || postings.loading || analytics.loading;
  const error = roles.error ?? postings.error ?? analytics.error;
  const none = !loading && !error && rows.length === 0;

  const newJob = (variant: "accent" | "outline") => (
    <ButtonLink href="/hiring/requisitions/new" variant={variant} size="sm">
      <Plus aria-hidden="true" className="size-4" />
      New job
    </ButtonLink>
  );

  const heard = analytics.analytics?.perSource ?? [];

  return (
    <LedgerPage>
      <PageHeader
        title="Jobs"
        action={
          canManage &&
          !none && (
            <>
              {newJob("outline")}
              <RowActions
                label="More for jobs"
                items={[
                  {
                    label: "Advert without a job",
                    icon: <Megaphone aria-hidden="true" className="size-4" />,
                    available: postings.editable,
                    onSelect: () => setAdvertOnly(true),
                  },
                  {
                    label: "Where applicants come from",
                    icon: <BarChart3 aria-hidden="true" className="size-4" />,
                    available: heard.length > 0,
                    onSelect: () => setSources(true),
                  },
                ]}
              />
            </>
          )
        }
      />
      <PageBody className="flex flex-col gap-8">
        <FeatureOffLine feature="hiring" />
        <LoadState
          loading={loading}
          error={error}
          subject="your jobs"
          onRetry={() => {
            roles.reload();
            void postings.reload();
            analytics.reload();
          }}
          skeleton="table"
          hasData={rows.length > 0}
        >
          {none ? (
            <EmptyState
              mood="start"
              title="No jobs yet"
              action={canManage ? newJob("accent") : undefined}
            />
          ) : (
            <div className="flex flex-col gap-8">
              <Lead
                rows={current}
                canManage={canManage}
                pending={
                  canApprove
                    ? current.filter((row) => row.rank === 0)
                    : undefined
                }
              />

              <div className="flex flex-col gap-4">
                {closed.length > 0 && (
                  <Tabs
                    look="plain"
                    items={[
                      {
                        id: "current",
                        label: "Current",
                        count: current.length,
                      },
                      { id: "closed", label: "Closed", count: closed.length },
                    ]}
                    value={shownView}
                    onChange={(id) => setView(id as View)}
                  />
                )}
                {inView.length >= SEARCH_FROM && (
                  <FilterBar
                    search={search}
                    onSearchChange={setSearch}
                    searchPlaceholder="Search jobs"
                    searchLabel="Search jobs by title, department or place"
                  />
                )}
                {shown.length > 0 ? (
                  <JobsTable rows={shown} />
                ) : (
                  <p className="text-body-sm text-muted">
                    {needle ? "No job matches that." : "No current jobs."}
                  </p>
                )}
                {roles.total > roles.requisitions.length && (
                  <p className="text-meta text-muted">
                    Showing the newest {roles.requisitions.length} of{" "}
                    {roles.total} jobs.
                  </p>
                )}
              </div>
            </div>
          )}
        </LoadState>
      </PageBody>

      <PostingEditor
        open={advertOnly}
        onClose={() => setAdvertOnly(false)}
        onCreate={async (body) => {
          const made = await postings.create(body);
          router.push(advertHref(made.id));
          return true;
        }}
        onUpdate={() => Promise.resolve(false)}
      />

      <Modal
        open={sources}
        onClose={() => setSources(false)}
        title="Where applicants come from"
        size="sm"
      >
        <dl className="divide-y divide-line">
          {heard.map((row) => (
            <div
              key={row.source}
              className="flex items-baseline justify-between gap-4 py-2.5 text-body-sm"
            >
              <dt className="min-w-0 break-words text-ink">{row.source}</dt>
              <dd className="tabular shrink-0 text-muted">
                {row.applications} · {row.share}%
              </dd>
            </div>
          ))}
        </dl>
      </Modal>
    </LedgerPage>
  );
}

const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-NG")} ${n === 1 ? one : many}`;

/** The one thing waiting on this person, or nothing at all. */
function Lead({
  rows,
  pending,
  canManage,
}: {
  rows: readonly JobRow[];
  pending: readonly JobRow[] | undefined;
  canManage: boolean;
}) {
  const fresh = rows.reduce((n, row) => n + row.fresh, 0);
  const [first] = pending ?? [];

  if (first) {
    return (
      <LedgerHead
        title={
          pending!.length === 1
            ? "Waiting for your approval"
            : `${String(pending!.length)} jobs waiting for your approval`
        }
        figure={
          <p className="text-h3 font-semibold text-balance text-ink sm:text-h2">
            {first.title}
          </p>
        }
        subline={first.detail || undefined}
        action={
          <ButtonLink href={first.href} variant="accent">
            Review this job
          </ButtonLink>
        }
      />
    );
  }

  if (!canManage || fresh === 0) return null;
  const jobs = rows.filter((row) => row.fresh > 0);
  return (
    <LedgerHead
      title={fresh === 1 ? "New applicant" : "New applicants"}
      figure={
        <p className="tabular text-h2 font-semibold text-ink sm:text-h1">
          {fresh.toLocaleString("en-NG")}
        </p>
      }
      subline={
        jobs.length === 1
          ? jobs[0]!.title
          : `Across ${plural(jobs.length, "job", "jobs")}`
      }
      action={
        <ButtonLink href="/hiring/candidates" variant="accent">
          {fresh === 1 ? "Review applicant" : "Review applicants"}
        </ButtonLink>
      }
    />
  );
}

function JobsTable({ rows }: { rows: readonly JobRow[] }) {
  const router = useRouter();
  return (
    <>
      <div className="hidden sm:block">
        <TableWrap className={LEDGER_TABLE} caption="Your jobs">
          <THead>
            <TH>Job</TH>
            <TH>Status</TH>
            <TH align="right">New</TH>
            <TH align="right">Applied</TH>
            <TH align="right">Openings</TH>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR
                key={row.key}
                interactive
                onClick={rowClick(() => router.push(row.href))}
              >
                <TDPrimary
                  title={
                    <TextLink href={row.href} className="text-ink">
                      {row.title}
                    </TextLink>
                  }
                  subtitle={row.detail}
                />
                <TD>
                  <StatusLine tone={row.tone}>{row.status}</StatusLine>
                </TD>
                <TD
                  align="right"
                  className={
                    row.fresh > 0
                      ? "tabular font-semibold text-ink"
                      : "tabular text-faint"
                  }
                >
                  {row.fresh}
                </TD>
                <TD
                  align="right"
                  className={row.applied > 0 ? "tabular" : "tabular text-faint"}
                >
                  {row.applied}
                </TD>
                <TD align="right" className="tabular">
                  {row.openings ?? ""}
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>

      <ul className="divide-y divide-line border-y border-line sm:hidden">
        {rows.map((row) => (
          <li key={row.key} className="relative py-4">
            <div className="flex items-start justify-between gap-4">
              <TextLink
                href={row.href}
                className="min-w-0 break-words text-body-md text-ink after:absolute after:inset-0"
              >
                {row.title}
              </TextLink>
              {row.fresh > 0 && (
                <span className="tabular shrink-0 text-body-sm font-semibold text-ink">
                  {row.fresh} new
                </span>
              )}
            </div>
            {row.detail && (
              <p className="mt-0.5 text-meta text-muted">{row.detail}</p>
            )}
            <div className="mt-2 flex items-center justify-between gap-4 text-body-sm">
              <StatusLine tone={row.tone}>{row.status}</StatusLine>
              {row.applied > 0 && (
                <span className="tabular text-muted">
                  {row.applied} applied
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
