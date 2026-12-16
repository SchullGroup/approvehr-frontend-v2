"use client";

import { GoHomeWhenOff } from "@/components/portal/go-home-when-off";
import { PageHeader } from "@/components/portal/shell";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquareText } from "lucide-react";
import {
  Callout,
  Card,
  EmptyState,
  Field,
  FilterBar,
  LoadState,
  RowActions,
  Select,
  Switch,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
  TextLink,
  rowClick,
  type AppliedFilter,
  type TabItem,
} from "@/components/ui";
import {
  OUTCOME_LABEL,
  REGISTER_STATE_LABEL,
  isModuleOff,
  type ApiQuerySummary,
  type QueryRegisterState,
} from "@/lib/api/queries";
import { queryHref } from "@/lib/api/query-ties";
import { useCan } from "@/lib/permissions";
import {
  DEMO_QUERY_HEADING,
  DEMO_QUERY_REASON,
  useQueriesSwitch,
  useQueryRegister,
} from "@/lib/store/queries";
import { useDebounced } from "@/lib/use-debounced";
import { MyDrafts } from "./my-drafts";
import { MyLetters } from "./my-letters";
import { StartQueryButton } from "./start-dialog";
import { STATUS_WORD } from "./words";

const ALL = "all";
const NONE = "none";

/**
 * Five tabs, no counts. "No reply in time" and "Withdrawn" are not places to go to but things to
 * narrow by, so they are a filter behind the filter button (and a plain-text mark on the row).
 */
const TABS: TabItem[] = [
  { id: ALL, label: "All queries" },
  ...(["draft", "awaiting_reply", "replied", "closed"] as const).map((id) => ({
    id,
    label: REGISTER_STATE_LABEL[id],
  })),
];

/** The two states that are filters rather than tabs. */
const EXTRA_STATES = ["no_reply_by_deadline", "withdrawn"] as const;
type ExtraState = (typeof EXTRA_STATES)[number];

/**
 * The Queries page, one route for every reader: what it shows depends on who is asking.
 *
 * ## Who gets what
 *
 * - **`ISSUE_QUERIES` or `DECIDE_QUERIES`, either one: the register**, every query in the company.
 * - **`DRAFT_QUERIES` and neither of those (a line manager):** their own drafts.
 * - **Everybody else: the letters addressed to them** (`MyLetters`). That is every employee and
 *   every manager, and it is the answer to "where do I see a query that was issued to me?".
 *
 * The register is **never** the caller's own query (the API leaves it out), so somebody who works
 * queries and is also queried sees their own letters above the register (`MyLetters alongside`),
 * and only when there is one. The "Letters from HR" card on the profile shows the same letters.
 *
 * ## "No reply in time" is a label, and the register says it in the API's words
 *
 * It is worked out from the reply-by time on every read and is not a state. It is a filter
 * and a plain-text mark on the row, and the Waiting tab carries the API's own sentence
 * ("No reply by 14 Nov 2026, 5:00 pm."). It is never red and never says refused, ignored or
 * failed: a missing reply can be a missed notification, leave, or a phone with no data. A person
 * who was served on paper, or who has no sign-in, shows no more than a clock.
 */
export function QueriesScreen({ subjectId }: { subjectId?: string }) {
  const canIssue = useCan("ISSUE_QUERIES");
  const canDecide = useCan("DECIDE_QUERIES");
  const canDraft = useCan("DRAFT_QUERIES");
  const canSettings = useCan("MANAGE_SETTINGS");
  const queries = useQueriesSwitch();

  const [tab, setTab] = useState<string>(ALL);
  const [text, setText] = useState("");
  const [extra, setExtra] = useState<ExtraState | null>(null);
  const [archived, setArchived] = useState(false);
  const [byManagers, setByManagers] = useState(false);
  const q = useDebounced(text.trim(), 250);

  const works = canIssue || canDecide;
  const register = useQueryRegister(
    {
      ...(extra
        ? { state: extra as QueryRegisterState }
        : tab !== ALL
          ? { state: tab as QueryRegisterState }
          : {}),
      ...(q ? { q } : {}),
      ...(subjectId ? { subjectId } : {}),
      ...(byManagers ? { startedByManager: true } : {}),
      ...(archived || subjectId ? { includeArchived: true } : {}),
    },
    works && queries.on,
  );

  const applied: AppliedFilter[] = [
    ...(extra
      ? [
          {
            label: "Status",
            value: REGISTER_STATE_LABEL[extra],
            onClear: () => setExtra(null),
          },
        ]
      : []),
    ...(archived
      ? [
          {
            label: "Show",
            value: "Archived",
            onClear: () => setArchived(false),
          },
        ]
      : []),
    ...(byManagers
      ? [
          {
            label: "Drafted by",
            value: "Managers",
            onClear: () => setByManagers(false),
          },
        ]
      : []),
  ];

  if (register.unavailable) {
    return (
      <Callout tone="info" title={DEMO_QUERY_HEADING}>
        {DEMO_QUERY_REASON}
      </Callout>
    );
  }

  /* A line manager given the drafting permission and neither of the others: one route, a different
     reader. Their screen is their own drafts and nothing of the company's register. */
  if (!works && canDraft) {
    if (queries.known && !queries.on) return <ModuleOff canSettings={false} />;
    return (
      <div className="flex flex-col gap-4">
        <MyLetters alongside />
        <MyDrafts />
      </div>
    );
  }

  /* Everybody else: the letters addressed to them. Not a refusal, because the row is theirs. */
  if (!works) return <MyLetters />;

  /* The server is the authority on the switch, and the sidebar's copy of it is a default until the
     read lands: a refusal that says `module_off` wins over a flag that has not arrived. */
  if (isModuleOff(register.error) || (queries.known && !queries.on)) {
    return <ModuleOff canSettings={canSettings} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {subjectId && (
        <p className="text-body-sm text-body">
          Showing the queries about one person.{" "}
          <TextLink href="/people/queries">Show all queries</TextLink>
        </p>
      )}
      <Tabs
        items={TABS}
        value={extra ? ALL : tab}
        onChange={(next) => {
          setExtra(null);
          setTab(next);
        }}
      />
      <FilterBar
        search={text}
        onSearchChange={setText}
        searchLabel="Search all queries"
        searchPlaceholder="Search by person, reference or subject"
        applied={applied}
        onClearAll={() => {
          setExtra(null);
          setArchived(false);
          setByManagers(false);
        }}
      >
        <Field label="Status">
          <Select
            value={extra ?? NONE}
            onChange={(event) =>
              setExtra(
                event.target.value === NONE
                  ? null
                  : (event.target.value as ExtraState),
              )
            }
          >
            <option value={NONE}>Any</option>
            {EXTRA_STATES.map((state) => (
              <option key={state} value={state}>
                {REGISTER_STATE_LABEL[state]}
              </option>
            ))}
          </Select>
        </Field>
        <Switch
          label="Show archived"
          checked={archived}
          onChange={(event) => setArchived(event.target.checked)}
        />
        <Switch
          label="Drafted by managers"
          checked={byManagers}
          onChange={(event) => setByManagers(event.target.checked)}
        />
      </FilterBar>

      <Card>
        <LoadState
          loading={register.loading}
          error={register.error}
          subject="the queries register"
          onRetry={register.reload}
          hasData={register.data !== null}
          skeleton="list"
        >
          {register.data && register.data.rows.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText aria-hidden="true" className="size-5" />}
              title={tab === ALL && !q ? "No queries yet" : "No queries match"}
              description={
                tab === ALL && !q
                  ? "A query you issue appears here, as a draft first."
                  : "Try another filter, or clear the search."
              }
            />
          ) : (
            register.data && (
              <>
                <div className="hidden md:block">
                  <TableWrap caption="Queries">
                    <THead>
                      <TH>Person</TH>
                      <TH>Query</TH>
                      <TH>Status</TH>
                      <TH>Outcome</TH>
                    </THead>
                    <TBody>
                      {register.data.rows.map((row) => (
                        <RegisterRow key={row.id} row={row} tab={tab} />
                      ))}
                    </TBody>
                  </TableWrap>
                </div>
                <ul className="divide-y divide-line md:hidden">
                  {register.data.rows.map((row) => (
                    <RegisterCard key={row.id} row={row} tab={tab} />
                  ))}
                </ul>
              </>
            )
          )}
        </LoadState>
      </Card>
    </div>
  );
}

/**
 * Where a query stands, as plain words: one name per state. The server's own sentence for the
 * reply (with its date) is shown on the Waiting tab, where it is the point, and not repeated on
 * every row of the others. "No reply in time" is a plain mark wherever it applies, never a colour.
 */
function statusLines(row: ApiQuerySummary, tab: string): string[] {
  const lines: string[] = [];
  if (tab === "awaiting_reply" && row.replyStateLabel) {
    lines.push(row.replyStateLabel);
  } else if (row.replyState === "no_reply_by_deadline") {
    lines.push("No reply in time");
  }
  if (row.archived) lines.push("Archived");
  if (row.startedByManager && row.status === "DRAFT") {
    lines.push("A manager's draft");
  }
  return lines;
}

function outcomeWord(row: ApiQuerySummary): string {
  return row.outcome ? (OUTCOME_LABEL[row.outcome] ?? row.outcome) : "None";
}

function RegisterRow({ row, tab }: { row: ApiQuerySummary; tab: string }) {
  const router = useRouter();
  const href = queryHref(row.id);
  const lines = statusLines(row, tab);
  return (
    <TR interactive onClick={rowClick(() => router.push(href))}>
      <TDPrimary
        title={
          <Link href={queryHref(row.id)} className="hover:underline">
            {row.subject.name}
          </Link>
        }
        subtitle={row.subject.employeeNo}
      />
      <TD>
        <span className="block text-body-sm text-ink">{row.subjectLine}</span>
        {row.reference && (
          <span className="block text-meta text-muted">{row.reference}</span>
        )}
      </TD>
      <TD>
        <span className="block text-body-sm text-ink">
          {STATUS_WORD[row.status]}
        </span>
        {lines.map((line) => (
          <span key={line} className="block text-meta text-muted">
            {line}
          </span>
        ))}
      </TD>
      <TD>
        <span
          className={
            row.outcome ? "text-body-sm text-ink" : "text-body-sm text-muted"
          }
        >
          {outcomeWord(row)}
        </span>
        {/* The reply and the files that came with it are on the query's own page, and nothing in
            this table said so: the only link in a row is the person's name, which does not read as
            one. Only a reply that was sent gets this, so "Waiting for a reply" never offers a page
            with nothing on it. */}
        {(row.replyState === "replied_on_time" ||
          row.replyState === "replied_late") && (
          <TextLink
            href={`/people/queries/${row.id}#reply`}
            className="mt-1 inline-block text-body-sm"
          >
            Read the reply
          </TextLink>
        )}
      </TD>
    </TR>
  );
}

/** Below `md` a row is a card: four columns do not fit a phone, and a table that scrolls sideways hides the last one. */
function RegisterCard({ row, tab }: { row: ApiQuerySummary; tab: string }) {
  const router = useRouter();
  const href = queryHref(row.id);
  const lines = statusLines(row, tab);
  return (
    <li
      className="flex cursor-pointer flex-col gap-1 px-4 py-3 active:bg-canvas"
      onClick={rowClick<HTMLLIElement>(() => router.push(href))}
    >
      <Link
        href={queryHref(row.id)}
        className="text-body-sm font-medium text-ink hover:underline"
      >
        {row.subject.name}
      </Link>
      <span className="text-body-sm text-ink">{row.subjectLine}</span>
      {row.reference && (
        <span className="text-meta text-muted">{row.reference}</span>
      )}
      <span className="text-meta text-muted">
        {[
          STATUS_WORD[row.status],
          ...lines,
          row.outcome ? outcomeWord(row) : "",
        ]
          .filter(Boolean)
          .join(" \u00b7 ")}
      </span>
    </li>
  );
}

/**
 * The page's title row. The register has a way back to the directory; a person reading their own
 * letters has no use for one (the directory is not theirs to open) and gets a line saying what the
 * page is, because "Queries" does not say it to somebody who has never met one.
 */
export function QueriesHeader() {
  const canIssue = useCan("ISSUE_QUERIES");
  const canDecide = useCan("DECIDE_QUERIES");
  const works = canIssue || canDecide;
  return (
    <PageHeader
      title="Queries"
      {...(works
        ? {
            breadcrumb: [
              { href: "/people", label: "Employees" },
              { href: "/people/queries", label: "Queries" },
            ],
          }
        : {
            description:
              "Letters from HR that ask you to explain something, and what you replied.",
          })}
      action={
        <div className="flex items-center gap-2">
          {works && (
            <RowActions
              label="More for queries"
              triggerText="More"
              items={[{ label: "Counts", href: "/people/queries/counts" }]}
            />
          )}
          <StartQueryButton />
        </div>
      }
    />
  );
}

function ModuleOff({ canSettings }: { canSettings: boolean }) {
  if (!canSettings) return <GoHomeWhenOff />;
  return (
    <EmptyState
      icon={<MessageSquareText aria-hidden="true" className="size-5" />}
      title="Queries are switched off for your company"
      description="Nothing has been deleted. An administrator can turn them on under Settings."
      {...(canSettings
        ? {
            action: (
              <TextLink href="/settings/queries">
                Open Queries settings
              </TextLink>
            ),
          }
        : {})}
    />
  );
}
