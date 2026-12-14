"use client";

import { BackHome } from "@/components/portal/require-permission";
import { formatDay } from "@/lib/time";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Copy,
  ExternalLink,
  Lock,
  Megaphone,
  Plus,
  Search,
  FileText,
  Pencil,
} from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  Callout,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Input,
  LoadState,
  SegmentedControl,
  Skeleton,
  Stat,
  StatGrid,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  formatMoney,
  useToast,
  RowActions,
  type RowActionItem,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { PublishAdvertDialog } from "@/components/hiring/publish-advert-dialog";
import { ApiError } from "@/lib/api/client";
import {
  EMPLOYMENT_TYPE_LABEL,
  careersPath,
  careersUrl,
  LIVE_TONE,
  liveOf,
  naira,
  requisitionClosedNote,
  type ApiPosting,
  type ApiPostingTally,
  type CreatePostingBody,
  type PostingStatus,
  type UpdatePostingBody,
} from "@/lib/api/careers";
import { usePermissions } from "@/lib/permissions";
import { useCareersAnalytics, usePostings } from "@/lib/store/careers";
import { PostingEditor } from "./posting-editor";

/**
 * Job adverts.
 *
 * The list, the editor, and the link to hand somebody. Applications live one
 * route across at `/hiring/postings/applications`, because a queue is worked
 * top-down by whoever is screening and an advert is written once by whoever is
 * hiring — different jobs, different days.
 *
 * ## What the row says, and why
 *
 * Three facts decide what to do next with an advert and all three are on the
 * row: whether it is live, how many people are waiting to be screened, and
 * whether there is an approved role behind it. The last one is the quiet one —
 * an advert with no approved role collects applications perfectly well and then
 * cannot pass anybody into the pipeline, so it is flagged on the row rather than
 * discovered at the moment somebody presses Advance.
 */
export function PostingsScreen() {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <>
        <PageHeader
          title="Job adverts"
          breadcrumb={[{ href: "/hiring", label: "Hiring" }]}
        />
        <PageBody>
          <Skeleton className="h-40 w-full" />
          <span className="sr-only-focusable">Loading your adverts</span>
        </PageBody>
      </>
    );
  }

  if (!can("MANAGE_HIRING")) {
    return (
      <>
        <PageHeader
          title="Job adverts"
          breadcrumb={[{ href: "/hiring", label: "Hiring" }]}
        />
        <PageBody>
          <Card>
            <EmptyState
              plain
              icon={<Lock aria-hidden="true" />}
              title="You cannot see the adverts"
              description="Applications hold a stranger's phone number and salary expectation, so they are kept to whoever hires. Ask whoever manages access to add hiring to your role."
              action={<BackHome />}
            />
          </Card>
        </PageBody>
      </>
    );
  }

  return <Adverts />;
}

/* -------------------------------------------------------------------------- */

/* A filter on the stored status, so "Published" and not "Live": a published
   advert past its closing date is in it, and its row says "Closed on …"
   (U90 / PERF-10). */
const STATUS_FILTERS: { value: PostingStatus | "ALL"; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "PUBLISHED", label: "Published" },
  { value: "DRAFT", label: "Drafts" },
  { value: "CLOSED", label: "Closed" },
];

/**
 * A pay range, written out in full.
 *
 * Two decimals and thousands separators, never abbreviated: somebody reconciles
 * a band against an offer letter, and ₦4.2m is not a figure you can do that
 * with. Returns null when neither end is set, which is normal here — plenty of
 * Nigerian adverts do not quote pay.
 */
function salaryBand(
  minKobo: number | null,
  maxKobo: number | null,
): string | null {
  const min =
    minKobo === null
      ? null
      : formatMoney(naira(minKobo), "NGN", { decimals: true });
  const max =
    maxKobo === null
      ? null
      : formatMoney(naira(maxKobo), "NGN", { decimals: true });
  if (min && max) return min === max ? min : `${min} – ${max}`;
  if (min) return `${min} and up`;
  if (max) return `Up to ${max}`;
  return null;
}

function Adverts() {
  const [status, setStatus] = useState<PostingStatus | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<ApiPosting | null>(null);
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState<ApiPosting | null>(null);
  /* Kept apart from whether the dialog is open, so its title and preview do
     not blank while it closes. */
  const [publishing, setPublishing] = useState<ApiPosting | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const askToPublish = (posting: ApiPosting) => {
    setPublishing(posting);
    setPublishOpen(true);
  };
  const [copied, setCopied] = useState<string | null>(null);

  const postings = usePostings(status === "ALL" ? {} : { status });
  const analytics = useCareersAnalytics();
  const toast = useToast();

  /** Per-advert waiting counts, so the row can carry the badge with no second call. */
  const tallies = useMemo(() => {
    const byId = new Map<string, ApiPostingTally>();
    for (const entry of analytics.analytics?.perPosting ?? [])
      byId.set(entry.postingId, entry);
    return byId;
  }, [analytics.analytics]);

  /* Filtered here rather than on the server: the whole list is already loaded,
     and a request per keystroke would be slower than the filter. */
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return postings.postings;
    return postings.postings.filter(
      (posting) =>
        posting.title.toLowerCase().includes(needle) ||
        posting.summary.toLowerCase().includes(needle) ||
        (posting.location ?? "").toLowerCase().includes(needle),
    );
  }, [postings.postings, search]);

  /** Every write reports its own failure — the API's message is the useful part. */
  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      /* The stat cards read the analytics call, a different request from the
         list the row came from: `usePostings` reloads itself after a write, so
         the row turns Live while "Live adverts" kept the old count until a
         page reload. Ask again now that the write has landed. */
      analytics.reload();
      toast.push({ title: success, tone: "success" });
      return true;
    } catch (error) {
      toast.push({
        title: "That did not work",
        tone: "danger",
        detail:
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Try again.",
      });
      return false;
    }
  };

  async function copyLink(posting: ApiPosting) {
    const url = careersUrl(posting.publicPath);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(posting.id);
      window.setTimeout(() => setCopied(null), 2500);
    } catch {
      toast.push({
        title: "Could not copy it",
        tone: "warning",
        detail: url,
      });
    }
  }

  const totals = analytics.analytics?.totals;

  return (
    <>
      <PageHeader
        title="Job adverts"
        breadcrumb={[{ href: "/hiring", label: "Hiring" }]}
        action={
          <>
            <ButtonLink
              href="/hiring/postings/settings"
              variant="secondary"
              size="sm"
            >
              Careers page settings
            </ButtonLink>
            <ButtonLink
              href="/hiring/postings/applications"
              variant="secondary"
              size="sm"
            >
              Applications
              {totals && totals.waiting > 0 ? ` (${totals.waiting})` : ""}
            </ButtonLink>
            {postings.editable && (
              <Button
                variant="accent"
                size="sm"
                onClick={() => setCreating(true)}
              >
                <Plus aria-hidden="true" className="size-4" />
                New advert
              </Button>
            )}
          </>
        }
      />

      <PageBody className="flex flex-col gap-6">
        {DEMO_ENABLED && !postings.editable && (
          <Callout tone="warning" title="Read-only in demo mode">
            These adverts come from the seeded roles. Writing one needs the API,
            because publishing puts a statement out in the company&rsquo;s name.
          </Callout>
        )}

        {/* Not while the figures are on their way, or when they could not be
            read: four dashes under four headings summarise nothing. */}
        {totals && (
          <StatGrid>
            <Stat
              label="Live adverts"
              value={String(totals.live)}
              hint={`${totals.postings} written in total`}
            />
            <Link
              href="/hiring/postings/applications?status=ALL"
              className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Stat
                label="Applications"
                value={String(totals.applications)}
                className="transition-colors group-hover:border-accent"
              />
            </Link>
            <Link
              href="/hiring/postings/applications?status=RECEIVED"
              className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Stat
                label="Waiting to screen"
                value={String(totals.waiting)}
                trend={
                  totals.waiting > 0
                    ? { direction: "down", label: "Nobody has looked" }
                    : undefined
                }
                className="transition-colors group-hover:border-accent"
              />
            </Link>
            <Link
              href="/hiring/postings/applications?status=ADVANCED"
              className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Stat
                label="Screened in"
                value={
                  totals.advanceRate === null ? "—" : `${totals.advanceRate}%`
                }
                hint={
                  totals.advanceRate === null
                    ? "Nobody screened yet"
                    : "of everyone screened"
                }
                className="transition-colors group-hover:border-accent"
              />
            </Link>
          </StatGrid>
        )}

        <Card>
          <CardHeader
            title="Your adverts"
            description="A draft is private. Publishing puts it on your careers page."
            action={
              /* `flex-col` below `sm`, not just `flex-wrap`: `CardHeader`
                 wraps this whole block in a `shrink-0` div, whose own
                 minimum width is its *unwrapped* content size — the
                 SegmentedControl (241px) and the Input (192px) side by
                 side, 441px, which is wider than the card at 375px however
                 much this div's own `flex-wrap` would like to wrap them.
                 Stacking the two children in a column makes this block's
                 preferred width the wider of the two (241px) rather than
                 their sum, which fits. */
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <SegmentedControl
                  label="Filter adverts by status"
                  options={STATUS_FILTERS}
                  value={status}
                  onChange={setStatus}
                />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Find an advert"
                  aria-label="Find an advert"
                  icon={<Search aria-hidden="true" />}
                  className="sm:w-48"
                />
              </div>
            }
          />

          {/* "No adverts yet" with a New advert button is a statement about the
              company, so it waits for the answer: it used to follow a failed
              request, directly under the failure callout. */}
          <LoadState
            loading={postings.loading}
            error={postings.error}
            subject="your adverts"
            onRetry={postings.reload}
            hasData={postings.postings.length > 0}
            skeleton="list"
            className="p-4"
          >
            {rows.length === 0 ? (
              <EmptyState
                mood={postings.postings.length === 0 ? "start" : "search"}
                icon={<Megaphone aria-hidden="true" />}
                title={
                  postings.postings.length === 0
                    ? "No adverts yet"
                    : "Nothing matches that"
                }
                description={
                  postings.postings.length === 0
                    ? "Write one, publish it, and applications arrive here instead of in your inbox."
                    : undefined
                }
                action={
                  postings.editable && postings.postings.length === 0 ? (
                    <Button variant="accent" onClick={() => setCreating(true)}>
                      <Plus aria-hidden="true" className="size-4" />
                      New advert
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="hidden sm:block">
                  <TableWrap caption="Every job advert, newest first">
                    <THead>
                      <TH>Role</TH>
                      <TH>Status</TH>
                      <TH align="right">Applications</TH>
                      <TH>Pay</TH>
                      <TH>Closes</TH>
                      <TH>
                        <span className="sr-only-focusable">Actions</span>
                      </TH>
                    </THead>
                    <TBody>
                      {rows.map((posting) => (
                        <AdvertRow
                          key={posting.id}
                          posting={posting}
                          waiting={tallies.get(posting.id)?.waiting ?? 0}
                          editable={postings.editable}
                          copied={copied === posting.id}
                          onCopy={() => void copyLink(posting)}
                          onEdit={() => setEditing(posting)}
                          onPublish={() => askToPublish(posting)}
                          onClose={() => setClosing(posting)}
                        />
                      ))}
                    </TBody>
                  </TableWrap>
                </div>

                <ul className="divide-y divide-line sm:hidden">
                  {rows.map((posting) => (
                    <AdvertCard
                      key={posting.id}
                      posting={posting}
                      waiting={tallies.get(posting.id)?.waiting ?? 0}
                      editable={postings.editable}
                      copied={copied === posting.id}
                      onCopy={() => void copyLink(posting)}
                      onEdit={() => setEditing(posting)}
                      onPublish={() => askToPublish(posting)}
                      onClose={() => setClosing(posting)}
                    />
                  ))}
                </ul>
              </>
            )}
          </LoadState>

          {postings.total > postings.postings.length && (
            <CardBody className="border-t border-line">
              <p className="text-body-sm text-muted">
                Showing the newest {postings.postings.length} of{" "}
                {postings.total}.
              </p>
            </CardBody>
          )}
        </Card>

        <SourceTable
          rows={analytics.analytics?.perSource ?? []}
          loading={analytics.loading}
        />
      </PageBody>

      <PostingEditor
        open={creating || editing !== null}
        posting={editing ?? undefined}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onCreate={(body: CreatePostingBody) =>
          run(() => postings.create(body), "Draft saved")
        }
        onUpdate={(id: string, body: UpdatePostingBody) =>
          run(() => postings.update(id, body), "Advert saved")
        }
      />

      <PublishAdvertDialog
        posting={publishing}
        open={publishOpen}
        busy={publishBusy}
        onClose={() => setPublishOpen(false)}
        onPublish={() => {
          if (!publishing) return;
          const advert = publishing;
          setPublishBusy(true);
          void run(
            () => postings.publish(advert.id),
            `${advert.title} is live`,
          ).then((done) => {
            setPublishBusy(false);
            if (done) setPublishOpen(false);
          });
        }}
      />

      <ConfirmDialog
        open={closing !== null}
        onClose={() => setClosing(null)}
        title={`Take ${closing?.title ?? ""} down?`}
        confirmLabel="Close advert"
        tone="danger"
        onConfirm={() => {
          if (!closing) return;
          const advert = closing;
          void (async () => {
            try {
              const waiting = await postings.close(advert.id);
              /* Same reason as in `run`: closing changes "Live adverts". */
              analytics.reload();
              setClosing(null);
              toast.push({
                title: `${advert.title} is off your careers page`,
                tone: "success",
                detail:
                  waiting > 0
                    ? `${waiting} ${waiting === 1 ? "person is" : "people are"} still waiting to be screened.`
                    : undefined,
              });
            } catch (error) {
              toast.push({
                title: "That did not work",
                tone: "danger",
                detail:
                  error instanceof ApiError
                    ? error.message
                    : "Something went wrong. Try again.",
              });
            }
          })();
        }}
        body="Nobody new can apply. Everyone who already did stays in the queue."
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

type AdvertProps = {
  posting: ApiPosting;
  waiting: number;
  editable: boolean;
  copied: boolean;
  onCopy: () => void;
  onEdit: () => void;
  onPublish: () => void;
  onClose: () => void;
};

/** Everything a row used to carry as buttons, in one menu. */
function advertActions({
  posting,
  editable,
  copied,
  onCopy,
  onEdit,
  onPublish,
  onClose,
}: AdvertProps): RowActionItem[] {
  /* Copying a link and opening the page follow whether it is live; closing
     follows the stored status, which is what Close changes. */
  const isLive = liveOf(posting).state === "LIVE";
  const published = posting.status === "PUBLISHED";
  return [
    {
      label: "Form and links",
      icon: <FileText aria-hidden="true" className="size-4" />,
      href: `/hiring/postings/${posting.id}`,
    },
    ...(isLive
      ? [
          {
            label: copied ? "Copied" : "Copy link",
            icon: <Copy aria-hidden="true" className="size-4" />,
            onSelect: onCopy,
          },
          {
            label: "Open the advert page",
            icon: <ExternalLink aria-hidden="true" className="size-4" />,
            href: careersPath(posting.publicPath),
            external: true,
          },
        ]
      : []),
    ...(editable
      ? [
          "separator" as const,
          {
            label: "Edit",
            icon: <Pencil aria-hidden="true" className="size-4" />,
            onSelect: onEdit,
          },
          ...(posting.status === "DRAFT"
            ? [{ label: "Publish", onSelect: onPublish }]
            : []),
          ...(posting.status === "CLOSED"
            ? [{ label: "Publish again", onSelect: onPublish }]
            : []),
          ...(published ? [{ label: "Close", onSelect: onClose }] : []),
        ]
      : []),
  ];
}

/** One line for who and what, one for where. Everything else is a click away. */
function advertSubtitle(posting: ApiPosting): string {
  return [
    posting.requisitionReference ?? "No approved role",
    EMPLOYMENT_TYPE_LABEL[posting.employmentType],
    posting.location,
    requisitionClosedNote(posting.requisitionStatus),
  ]
    .filter(Boolean)
    .join(" · ");
}

function AdvertRow(props: AdvertProps) {
  const { posting, waiting } = props;
  /* Never abbreviated. Somebody reconciles a salary band against an offer
     letter, and ₦4.2m is not a figure you can do that with. */
  const band = salaryBand(posting.salaryMinKobo, posting.salaryMaxKobo);

  return (
    <TR>
      <TDPrimary title={posting.title} subtitle={advertSubtitle(posting)} />

      <TD>
        <Badge tone={LIVE_TONE[liveOf(posting).state]} size="sm" dot>
          {liveOf(posting).label}
        </Badge>
      </TD>

      <TD align="right">
        {posting.applicationCount > 0 ? (
          <Link
            href={`/hiring/postings/applications?posting=${posting.id}&status=ALL`}
            className="tabular text-body-sm font-medium text-accent-text hover:underline underline-offset-4"
          >
            {posting.applicationCount}
          </Link>
        ) : (
          <span className="tabular text-body-sm text-ink">
            {posting.applicationCount}
          </span>
        )}
        {waiting > 0 && (
          <TextLink
            href={`/hiring/postings/applications?posting=${posting.id}`}
            className="mt-0.5 block text-meta font-normal"
          >
            {waiting} waiting
          </TextLink>
        )}
      </TD>

      <TD>
        <span className="tabular whitespace-nowrap text-body-sm text-body">
          {band ?? "Not stated"}
        </span>
      </TD>

      <TD>
        <span className="tabular whitespace-nowrap text-body-sm text-body">
          {posting.closesOn ? formatDay(posting.closesOn) : "Open"}
        </span>
      </TD>

      <TD align="right">
        <RowActions
          label={`More actions for ${posting.title}`}
          items={advertActions(props)}
        />
      </TD>
    </TR>
  );
}

/** The mobile card for one advert: the same facts, two lines, the same menu. */
function AdvertCard(props: AdvertProps) {
  const { posting, waiting } = props;
  const band = salaryBand(posting.salaryMinKobo, posting.salaryMaxKobo);

  return (
    <li className="flex items-start justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-ink">
          {posting.title}
          <Badge tone={LIVE_TONE[liveOf(posting).state]} size="sm" dot>
            {liveOf(posting).label}
          </Badge>
        </p>
        <p className="mt-0.5 text-meta text-muted">
          {[
            advertSubtitle(posting),
            `${String(posting.applicationCount)} applications`,
            waiting > 0 ? `${String(waiting)} waiting` : null,
            band,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <RowActions
        label={`More actions for ${posting.title}`}
        items={advertActions(props)}
      />
    </li>
  );
}

/* -------------------------------------------------------------------------- */

/** Where applications come from. The only data that says which channel works. */
function SourceTable({
  rows,
  loading,
}: {
  rows: { source: string; applications: number; share: number }[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <Card>
        <CardHeader title="Where applications come from" />
        <CardBody>
          <Skeleton className="h-20 w-full" />
        </CardBody>
      </Card>
    );
  }

  if (rows.length === 0) return null;

  return (
    <Card>
      <CardHeader
        title="Where applications come from"
        description="Answered by whoever applied. Most people leave it blank."
      />
      <div className="hidden sm:block">
        <TableWrap className="rounded-none border-0">
          <THead>
            <TH>Heard about it from</TH>
            <TH align="right">Applications</TH>
            <TH align="right">Share</TH>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.source}>
                <TDPrimary title={row.source} />
                <TD align="right">
                  <span className="tabular">{row.applications}</span>
                </TD>
                <TD align="right">
                  <span className="tabular">{row.share}%</span>
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>

      <ul className="divide-y divide-line sm:hidden">
        {rows.map((row) => (
          <li
            key={row.source}
            className="flex items-center justify-between gap-3 p-4"
          >
            <span className="text-body-sm font-medium text-ink">
              {row.source}
            </span>
            <span className="tabular text-body-sm text-muted">
              {row.applications} · {row.share}%
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
