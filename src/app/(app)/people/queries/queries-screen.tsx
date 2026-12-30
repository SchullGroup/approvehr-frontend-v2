"use client";

import { GoHomeWhenOff } from "@/components/portal/go-home-when-off";
import { PageHeader } from "@/components/portal/shell";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, MessageSquareText } from "lucide-react";
import {
  Callout,
  EmptyState,
  Field,
  FilterBar,
  LoadState,
  RowActions,
  Select,
  StatusLine,
  Switch,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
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
import { QueriesOff } from "./queries-off";
import { StartQueryButton } from "./start-dialog";
import { queryRowHref, queryStanding } from "./words";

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
 * The register is **never** the caller's own query (the API leaves it out): somebody who works
 * queries and is also queried reads theirs under "Letters from HR" on their own profile. A manager
 * who drafts sees theirs above their drafts, only when there is one.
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

  const router = useRouter();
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

  /* The person's own record links here for one person. A filter like any other, so it is shown as
     one and is taken off the same way. */
  const about = register.data?.rows[0]?.subject.name;
  const applied: AppliedFilter[] = [
    ...(subjectId
      ? [
          {
            label: "Person",
            value: about ?? "One person",
            onClear: () => router.replace("/people/queries"),
          },
        ]
      : []),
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
  const narrowed = tab !== ALL || q !== "" || applied.length > 0;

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
    if (queries.known && !queries.on) return <GoHomeWhenOff />;
    return (
      <div className="flex flex-col gap-10">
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
    return canSettings ? <QueriesOff /> : <GoHomeWhenOff />;
  }

  return (
    <div className="flex flex-col gap-6">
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
          if (subjectId) router.replace("/people/queries");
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

      <LoadState
        loading={register.loading}
        error={register.error}
        subject="the queries register"
        onRetry={register.reload}
        hasData={register.data !== null}
        skeleton="table"
      >
        {register.data && register.data.rows.length === 0 ? (
          narrowed ? (
            <EmptyState
              plain
              icon={<MessageSquareText aria-hidden="true" className="size-5" />}
              title="No queries match"
            />
          ) : (
            <EmptyState
              icon={<MessageSquareText aria-hidden="true" className="size-5" />}
              title="No queries yet"
            />
          )
        ) : (
          register.data && (
            <TableWrap caption="Queries">
              <THead>
                <TH>Person</TH>
                <TH className="hidden md:table-cell">Query</TH>
                <TH>Status</TH>
              </THead>
              <TBody>
                {register.data.rows.map((row) => (
                  <RegisterRow key={row.id} row={row} tab={tab} />
                ))}
              </TBody>
            </TableWrap>
          )
        )}
      </LoadState>
    </div>
  );
}

/**
 * The quiet line under where a query stands, only where it says something the word does not: the
 * server's own sentence on the Waiting tab, where its date is the point; the outcome of a closed
 * one; that a draft is a manager's; that it is archived.
 */
function statusLines(row: ApiQuerySummary, tab: string): string[] {
  const lines: string[] = [];
  if (tab === "awaiting_reply" && row.replyStateLabel) {
    lines.push(row.replyStateLabel);
  }
  if (row.outcome) lines.push(OUTCOME_LABEL[row.outcome] ?? row.outcome);
  if (row.startedByManager && row.status === "DRAFT") {
    lines.push("A manager's draft");
  }
  if (row.archived) lines.push("Archived");
  return lines;
}

/** The whole row opens the query, at the reply once there is one. On a phone the letter's own line
    is under the name. */
function RegisterRow({ row, tab }: { row: ApiQuerySummary; tab: string }) {
  const router = useRouter();
  const standing = queryStanding(row);
  return (
    <TR interactive onClick={rowClick(() => router.push(queryRowHref(row)))}>
      <TDPrimary
        title={
          <Link href={queryRowHref(row)} className="hover:underline">
            {row.subject.name}
          </Link>
        }
        subtitle={
          <>
            <span className="hidden md:inline">{row.subject.employeeNo}</span>
            <span className="md:hidden">{row.subjectLine}</span>
          </>
        }
      />
      <TD className="hidden md:table-cell">
        <span className="block text-ink">{row.subjectLine}</span>
        {row.reference && (
          <span className="block text-meta text-muted">{row.reference}</span>
        )}
      </TD>
      <TD>
        <StatusLine tone={standing.tone}>{standing.word}</StatusLine>
        {statusLines(row, tab).map((line) => (
          <span key={line} className="block pl-4 text-meta text-muted">
            {line}
          </span>
        ))}
      </TD>
    </TR>
  );
}

/**
 * The page's title row. What is under the title depends on who is reading: a person's own letters
 * and a manager's drafts each get the one line that says what they are, and the people who work
 * queries know.
 */
export function QueriesHeader() {
  const canIssue = useCan("ISSUE_QUERIES");
  const canDecide = useCan("DECIDE_QUERIES");
  const canDraft = useCan("DRAFT_QUERIES");
  const queries = useQueriesSwitch();
  const works = canIssue || canDecide;
  return (
    <PageHeader
      title="Queries"
      {...(works
        ? {}
        : {
            subline: (
              <span>
                {canDraft
                  ? "You write the letter and HR reviews and issues it"
                  : "Letters from HR that ask you to explain something"}
              </span>
            ),
          })}
      action={
        <>
          <StartQueryButton />
          <RowActions
            label="More for queries"
            items={[
              {
                label: "Counts",
                icon: <BarChart3 />,
                href: "/people/queries/counts",
                available: works && queries.on,
              },
            ]}
          />
        </>
      }
    />
  );
}
