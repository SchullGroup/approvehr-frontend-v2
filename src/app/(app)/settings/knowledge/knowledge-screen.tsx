"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  Field,
  FilterBar,
  LEDGER_TABLE,
  LedgerSection,
  LoadState,
  Select,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type {
  ApiKbAnalytics,
  ApiKbArticle,
  KbArticleListParams,
} from "@/lib/api/knowledge";
import { useCan } from "@/lib/permissions";
import {
  useKbAnalytics,
  useKbArticles,
  useKbCategories,
} from "@/lib/store/knowledge";
import { useOrgTimezone, useSession } from "@/lib/store/session";
import { formatDateShort } from "@/lib/time";
import { PageMenu, RowMenu } from "../../people/attendance/page-menu";
import { ArticleForm, EditArticle } from "./article-form";
import { SectionsPanel } from "./sections-panel";

type Filter = "all" | "published" | "draft";
type Order = "views" | "updatedAt" | "title";

const SORTS: Record<
  Order,
  { sort: KbArticleListParams["sort"]; order: "asc" | "desc" }
> = {
  views: { sort: "views", order: "desc" },
  updatedAt: { sort: "updatedAt", order: "desc" },
  title: { sort: "title", order: "asc" },
};

const HEADING = {
  title: "Help articles",
  breadcrumb: [{ href: "/settings", label: "Settings" }],
};

/**
 * Keeping the help articles right.
 *
 * What staff searched for and did not find comes first, in their own words: it
 * is a better brief for the next article than anybody's opinion. Then the
 * articles readers said no to, then every article. The first two are here only
 * when there is something in them.
 *
 * When votes and searches are not being kept, the API says so in one sentence,
 * shown once. Nothing renders a zero for it: "nobody has voted" and "we cannot
 * read the votes" look the same and only one of them can be acted on.
 *
 * Opening an article to edit counts as one read of it, because the API counts a
 * read whenever a live article is fetched.
 */
export function KnowledgeScreen() {
  const { isConnected } = useSession();
  const canManage = useCan("MANAGE_SETTINGS");
  /* Said above the hooks that fetch, so nothing is requested for somebody the
     API would refuse. Everybody can read the articles themselves. */
  if (isConnected && !canManage)
    return (
      <>
        <PageHeader {...HEADING} />
        <PageBody>
          <EmptyState
            plain
            icon={<BookOpen aria-hidden="true" />}
            title="You cannot change the help articles"
            description="Changing them needs the “Change company settings” permission. Everybody can read them in the help centre."
            action={
              <ButtonLink href="/help/kb" variant="accent">
                Open the help centre
              </ButtonLink>
            }
          />
        </PageBody>
      </>
    );
  return <Articles />;
}

function Articles() {
  const sections = useKbCategories();
  const figures = useKbAnalytics();
  const { analytics, unavailable } = figures;

  const [filter, setFilter] = useState<Filter>("all");
  const [order, setOrder] = useState<Order>("views");
  const [search, setSearch] = useState("");
  const looking = search.trim();
  const articles = useKbArticles({
    status: filter,
    pageSize: 100,
    ...SORTS[order],
    ...(looking ? { q: looking } : {}),
  });

  /** What to call it, when it answers a search that found nothing. */
  const writing = useOpened<{ title: string }>();
  const editing = useOpened<{ id: string; title: string }>();
  const hiding = useOpened<ApiKbArticle>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const { editable } = articles;
  const write = (title = "") => writing.show({ title });
  /* Nothing narrowed and nothing there: the company has none. */
  const none =
    !articles.loading &&
    !articles.error &&
    articles.articles.length === 0 &&
    !looking &&
    filter === "all";

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setRefused(null);
    try {
      await action();
      figures.reload();
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        {...HEADING}
        subline={analytics ? factsOf(analytics.totals) : undefined}
        action={
          <>
            {editable && !none && (
              <Button variant="accent" onClick={() => write()}>
                Write an article
              </Button>
            )}
            <PageMenu
              label="More for help articles"
              items={[{ label: "Open the help centre", href: "/help/kb" }]}
            />
          </>
        }
      />

      <PageBody className="flex flex-col gap-10">
        {DEMO_ENABLED && !editable && (
          <p className="text-body-sm text-muted">
            Articles can be read here and not changed. Publishing one needs the
            API.
          </p>
        )}
        {unavailable && (
          <p className="text-body-sm text-muted">{unavailable}</p>
        )}

        {!unavailable && analytics && (
          <>
            <Unanswered
              misses={analytics.unansweredSearches}
              onWrite={editable ? write : undefined}
            />
            <SaidNo
              rows={analytics.leastHelpful}
              onFix={editable ? editing.show : undefined}
            />
          </>
        )}

        <LedgerSection title="Articles">
          <div className="flex flex-col gap-4">
            {!none && (
              <FilterBar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Find an article by title"
                searchLabel="Find an article by title"
                applied={[
                  ...(filter !== "all"
                    ? [
                        {
                          label: "Show",
                          value: filter === "draft" ? "Drafts" : "Live",
                          onClear: () => setFilter("all"),
                        },
                      ]
                    : []),
                  ...(order !== "views"
                    ? [
                        {
                          label: "Order",
                          value:
                            order === "title" ? "A to Z" : "Recently changed",
                          onClear: () => setOrder("views"),
                        },
                      ]
                    : []),
                ]}
              >
                <Field label="Which articles to show">
                  <Select
                    value={filter}
                    onChange={(event) =>
                      setFilter(event.target.value as Filter)
                    }
                  >
                    <option value="all">All</option>
                    <option value="published">Live</option>
                    <option value="draft">Drafts</option>
                  </Select>
                </Field>
                <Field label="Order">
                  <Select
                    value={order}
                    onChange={(event) => setOrder(event.target.value as Order)}
                  >
                    <option value="views">Most read</option>
                    <option value="updatedAt">Recently changed</option>
                    <option value="title">A to Z</option>
                  </Select>
                </Field>
              </FilterBar>
            )}

            <LoadState
              loading={articles.loading}
              error={articles.error}
              subject="the help articles"
              onRetry={articles.reload}
              hasData={articles.articles.length > 0}
              skeleton="table"
            >
              {none ? (
                <EmptyState
                  icon={<BookOpen aria-hidden="true" />}
                  title="No articles yet"
                  description="Start with the question people ask most."
                  action={
                    editable ? (
                      <Button variant="accent" onClick={() => write()}>
                        Write an article
                      </Button>
                    ) : undefined
                  }
                />
              ) : articles.articles.length === 0 ? (
                <p className="text-body-sm text-muted">
                  No article matches that.
                </p>
              ) : (
                <ArticleTable
                  rows={articles.articles}
                  votes={
                    !unavailable &&
                    articles.articles.some((row) => row.helpfulness !== null)
                  }
                  onEdit={editable ? editing.show : undefined}
                  onPublish={(row) => void run(() => articles.publish(row.id))}
                  onHide={(row) => {
                    setRefused(null);
                    hiding.show(row);
                  }}
                />
              )}
            </LoadState>

            {!hiding.open && <Refusal>{refused}</Refusal>}
            {articles.total > articles.articles.length &&
              articles.articles.length > 0 && (
                <p className="text-body-sm text-muted">
                  Showing {count(articles.articles.length)} of{" "}
                  {count(articles.total)}. Search for the rest.
                </p>
              )}
          </div>
        </LedgerSection>

        <SectionsPanel sections={sections} />
      </PageBody>

      <ConfirmDialog
        open={hiding.open}
        onClose={hiding.close}
        title={`Hide ${hiding.about?.title ?? "this article"}?`}
        confirmLabel="Hide it"
        tone="primary"
        loading={busy}
        notice={hiding.open ? refused : null}
        body="Staff stop seeing it straight away. Nothing is deleted, and you can publish it again."
        onConfirm={() =>
          void run(async () => {
            if (!hiding.about) return;
            await articles.hide(hiding.about.id);
            hiding.close();
          })
        }
      />

      {writing.about && (
        <ArticleForm
          key={writing.key}
          open={writing.open}
          article={null}
          suggestedTitle={writing.about.title}
          sections={sections.flat}
          onClose={writing.close}
          onCreate={async (body) => {
            await articles.create(body);
            figures.reload();
            writing.close();
          }}
        />
      )}

      {editing.about && (
        <EditArticle
          key={editing.key}
          open={editing.open}
          id={editing.about.id}
          sections={sections.flat}
          onClose={editing.close}
          onSave={async (id, body) => {
            await articles.update(id, body);
            figures.reload();
            editing.close();
          }}
        />
      )}
    </>
  );
}

/** "24 live, 3 drafts, 1,204 reads, 2 never opened", with the noughts left out. */
function factsOf(totals: ApiKbAnalytics["totals"]): string | undefined {
  const facts = [
    totals.published > 0 && `${count(totals.published)} live`,
    totals.drafts > 0 &&
      `${count(totals.drafts)} ${totals.drafts === 1 ? "draft" : "drafts"}`,
    totals.views > 0 &&
      `${count(totals.views)} ${totals.views === 1 ? "read" : "reads"}`,
    totals.neverRead > 0 && `${count(totals.neverRead)} never opened`,
  ].filter(Boolean);
  return facts.length > 0 ? facts.join(", ") : undefined;
}

/** What people looked for and did not find. Each one can become an article. */
function Unanswered({
  misses,
  onWrite,
}: {
  misses: ApiKbAnalytics["unansweredSearches"];
  onWrite: ((title: string) => void) | undefined;
}) {
  const timeZone = useOrgTimezone();
  if (misses.length === 0) return null;
  return (
    <LedgerSection title="Searches that found nothing">
      <ul className="divide-y divide-line border-y border-line">
        {misses.map((miss) => (
          <li
            key={miss.term}
            className="flex items-center justify-between gap-4 py-3 text-body-sm"
          >
            <span className="min-w-0">
              <span className="block font-medium break-words text-ink">
                {sentence(miss.term)}
              </span>
              <span className="block text-muted">
                {miss.searches === 1 ? "Once" : `${count(miss.searches)} times`}
                , last on {formatDateShort(miss.lastSearchedAt, timeZone)}
              </span>
            </span>
            {onWrite && (
              <Button
                variant="outline"
                size="sm"
                aria-label={`Write an article for ${miss.term}`}
                onClick={() => onWrite(sentence(miss.term))}
              >
                Write it
              </Button>
            )}
          </li>
        ))}
      </ul>
    </LedgerSection>
  );
}

function SaidNo({
  rows,
  onFix,
}: {
  rows: ApiKbAnalytics["leastHelpful"];
  onFix: ((row: { id: string; title: string }) => void) | undefined;
}) {
  if (rows.length === 0) return null;
  return (
    <LedgerSection title="Where readers said no">
      <ul className="divide-y divide-line border-y border-line">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex items-center justify-between gap-4 py-3 text-body-sm"
          >
            <span className="min-w-0">
              <span className="block font-medium break-words text-ink">
                {row.title}
              </span>
              <span className="tabular block text-muted">
                {row.notHelpful} said no
                {row.helpful > 0 && `, ${String(row.helpful)} said yes`}
              </span>
            </span>
            {onFix && (
              <Button
                variant="outline"
                size="sm"
                aria-label={`Fix ${row.title}`}
                onClick={() => onFix(row)}
              >
                Fix it
              </Button>
            )}
          </li>
        ))}
      </ul>
    </LedgerSection>
  );
}

function ArticleTable({
  rows,
  votes,
  onEdit,
  onPublish,
  onHide,
}: {
  rows: ApiKbArticle[];
  /** False when votes are not being kept, and while nobody has voted. */
  votes: boolean;
  onEdit: ((row: { id: string; title: string }) => void) | undefined;
  onPublish: (row: ApiKbArticle) => void;
  onHide: (row: ApiKbArticle) => void;
}) {
  return (
    <TableWrap caption="Help articles" className={LEDGER_TABLE}>
      <THead>
        <TH>Article</TH>
        <TH className="max-sm:hidden">Status</TH>
        <TH align="right" className="max-md:hidden">
          Reads
        </TH>
        {votes && (
          <TH align="right" className="max-md:hidden">
            Found it helpful
          </TH>
        )}
        <TH align="right">
          <span className="sr-only">Actions</span>
        </TH>
      </THead>
      <TBody>
        {rows.map((row) => {
          const status =
            row.status === "published" ? (
              <StatusLine tone="good">Live</StatusLine>
            ) : (
              <StatusLine tone="waiting">Draft</StatusLine>
            );
          return (
            <TR
              key={row.id}
              {...(onEdit
                ? { interactive: true, onClick: rowClick(() => onEdit(row)) }
                : {})}
            >
              <TDPrimary
                title={
                  onEdit ? (
                    <button
                      type="button"
                      className="text-left"
                      onClick={() => onEdit(row)}
                    >
                      {row.title}
                    </button>
                  ) : (
                    row.title
                  )
                }
                subtitle={
                  <>
                    {row.categoryName}
                    <span className="mt-1 block sm:hidden">{status}</span>
                  </>
                }
              />
              <TD className="max-sm:hidden">{status}</TD>
              <TD align="right" className="max-md:hidden">
                {row.views > 0 ? (
                  count(row.views)
                ) : (
                  <span className="text-muted">None</span>
                )}
              </TD>
              {votes && (
                <TD align="right" className="max-md:hidden">
                  <Helpful row={row} />
                </TD>
              )}
              <TD align="right">
                <RowMenu
                  label={`More for ${row.title}`}
                  items={[
                    {
                      label: "Edit",
                      onSelect: () => onEdit?.(row),
                      available: onEdit !== undefined,
                    },
                    {
                      label: "Read it",
                      href: `/help/kb/${row.slug}`,
                      available: row.status === "published",
                    },
                    {
                      label: "Publish",
                      onSelect: () => onPublish(row),
                      available: onEdit !== undefined && row.status === "draft",
                    },
                    {
                      label: "Hide from staff",
                      onSelect: () => onHide(row),
                      available:
                        onEdit !== undefined && row.status === "published",
                    },
                  ]}
                />
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}

function Helpful({ row }: { row: ApiKbArticle }) {
  const votes = row.helpful + row.notHelpful;
  if (votes === 0) return <span className="text-muted">No votes</span>;
  return (
    <>
      {row.helpfulness}% of {count(votes)}
    </>
  );
}

/**
 * `1,200`, grouped by hand. Not `toLocaleString`: this renders on the server
 * too, and two locales would produce two strings for the same number.
 */
const count = (value: number): string =>
  value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "how do i…" becomes "How do i…". */
const sentence = (term: string): string =>
  term.charAt(0).toUpperCase() + term.slice(1);
