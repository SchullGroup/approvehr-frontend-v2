"use client";

import { formatDay } from "@/lib/time";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessagesSquare, Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  Modal,
  SegmentedControl,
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
  useToast,
  LoadState,
  rowClick,
  type StatusTone,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import {
  COVERAGE_LABELS,
  type ApiCadence,
  type ApiCoverageRow,
  type ApiCoverageState,
  type ApiOneOnOne,
} from "@/lib/api/one-on-ones";
import {
  useMyOneOnOnes,
  useOneOnOneCoverage,
  useOneOnOneMutations,
  useWhoICanStartWith,
} from "@/lib/store/one-on-ones";
import { useSession } from "@/lib/store/session";
import { useCan, useIsManager } from "@/lib/permissions";

/**
 * One-to-ones — mine, and (for HR) who is having them.
 *
 * ## Two tabs that answer two different questions, on purpose
 *
 * *Mine* is the conversations the reader is in. *Coverage* is whether they are
 * happening at all, across the company. The second exists **because** the first
 * is closed: HR cannot read a word of anybody's 1:1, and the honest answer to
 * that is not "so HR gets nothing" — it is that nobody has to read a private
 * conversation to know it is not happening.
 *
 * The Coverage tab is absent without `EDIT_RECORDS` rather than present and
 * refusing.
 *
 * ## Nothing here is derived from the reading permission
 *
 * Whether somebody may open a 1:1 is a property of the row — are they one of
 * the two people — and no permission can say it. So the list is whatever the
 * API returns, and the detail screen renders the API's own 403 sentence.
 *
 * ## What *is* derived from the reporting line
 *
 * Starting one, and only starting one. `POST /one-on-ones` accepts a person
 * when they report to the caller, so somebody with no reports cannot start
 * anything — and this screen used to offer them the button anyway, with a
 * picker containing every colleague in the company and a refusal behind each
 * one. That was the feedback, and it was right.
 *
 * `useIsManager()` now decides whether the control exists at all, and
 * `useWhoICanStartWith()` fills the picker from the same column the API
 * checks. Neither is a permission; both are the reporting line, which is the
 * thing that actually governs this module.
 */

const CADENCES: readonly ApiCadence[] = [
  "WEEKLY",
  "FORTNIGHTLY",
  "MONTHLY",
  "QUARTERLY",
];

const CADENCE_WORDS: Record<ApiCadence, string> = {
  WEEKLY: "Weekly",
  FORTNIGHTLY: "Every two weeks",
  MONTHLY: "Monthly",
  QUARTERLY: "Every quarter",
};

const STATE_DOT: Record<ApiCoverageState, StatusTone> = {
  UP_TO_DATE: "good",
  OVERDUE: "waiting",
  NEVER_MET: "waiting",
  NO_SERIES: "quiet",
  NO_MANAGER: "quiet",
};

export function OneOnOnesScreen() {
  const canSeeCompany = useCan("EDIT_RECORDS");
  /* The reporting line, not a permission — see the header. An administrator
     holding every grant in the catalogue and managing nobody still cannot
     start a one-to-one, and the API is the thing that says so. */
  const isManager = useIsManager();
  const [tab, setTab] = useState<"mine" | "coverage">("mine");
  const [starting, setStarting] = useState(false);

  const mutations = useOneOnOneMutations();
  const mine = useMyOneOnOnes();
  /* Only fetched when the tab is open *and* the permission is held — a
     company-wide read nobody is looking at is a request nobody asked for. */
  const coverage = useOneOnOneCoverage(canSeeCompany && tab === "coverage");

  return (
    <>
      <PageHeader
        title="One-to-ones"
        subline={<span>Only the two people in one can read it</span>}
        action={
          /* Absent, not present-and-refusing — twice over.
             ----------------------------------------------------------------
             With no API `mutations.start` can only ever throw the offline
             refusal. And with nobody reporting to you it can only ever throw
             the API's own "somebody who reports to you" 404, which is the
             failure the feedback described: the button was here for every
             employee and every choice inside it was refused.

             A button whose sole outcome is "that is refused" is a design
             failure two clicks earlier — this file already said that about the
             offline case and then did not apply it to the commoner one. */
          mutations.available && isManager ? (
            <Button
              size="sm"
              variant="accent"
              onClick={() => setStarting(true)}
            >
              <Plus aria-hidden="true" className="size-4" />
              Start one
            </Button>
          ) : undefined
        }
        tabs={
          canSeeCompany ? (
            <SegmentedControl
              label="What to show"
              value={tab}
              onChange={(value) => setTab(value as "mine" | "coverage")}
              options={[
                { value: "mine", label: "Mine" },
                { value: "coverage", label: "Whole company" },
              ]}
            />
          ) : undefined
        }
      />
      <PageBody>
        {tab === "mine" ? (
          <Mine read={mine} isManager={isManager} />
        ) : (
          <Coverage read={coverage} />
        )}
      </PageBody>
      {/* No `{starting && (...)}` gate — `Modal` inside decides visibility
          from its own `open` prop, so this stays mounted. */}
      <StartDialog
        open={starting}
        onClose={() => setStarting(false)}
        onDone={() => {
          setStarting(false);
          mine.reload();
        }}
      />
    </>
  );
}

/** With no API there is nothing to show but the reason. */
function NotConnected({ why }: { why: string }) {
  return (
    <EmptyState
      plain
      icon={<MessagesSquare aria-hidden="true" />}
      title={why}
    />
  );
}

function Mine({
  read,
  isManager,
}: {
  read: ReturnType<typeof useMyOneOnOnes>;
  isManager: boolean;
}) {
  const router = useRouter();
  const { employeeId: me } = useSession();
  if (!read.available) return <NotConnected why={read.refusal} />;
  /* The one loading and failure rule, as a gate. */
  if (read.error || read.loading || !read.data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="your one-to-ones"
        onRetry={read.reload}
        missingMeans="module"
        skeleton="list"
      >
        {null}
      </LoadState>
    );
  }
  if (read.data.length === 0) {
    /* Two different nils: a manager has something to do and the button above
       says what; somebody with no reports is waiting on their own manager. */
    return isManager ? (
      <EmptyState
        icon={<MessagesSquare aria-hidden="true" />}
        title="No one-to-ones yet"
        description="Start one with somebody who reports to you."
      />
    ) : (
      <EmptyState
        mood="waiting"
        icon={<MessagesSquare aria-hidden="true" />}
        title="No one-to-ones yet"
        description="Your manager starts one, and it shows up here."
      />
    );
  }

  /* Whatever is slipping first, then the ones still running, then stopped. */
  const rows = [...read.data].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      (b.overdueDays ?? 0) - (a.overdueDays ?? 0),
  );

  return (
    <TableWrap>
      <THead>
        <TH>Person</TH>
        <TH className="hidden sm:table-cell">How often</TH>
        <TH>Next</TH>
        <TH className="hidden sm:table-cell" align="right">
          To do
        </TH>
      </THead>
      <TBody>
        {rows.map((series) => {
          const other =
            me !== null && me === series.employeeId
              ? series.managerName
              : series.employeeName;
          const href = `/people/one-on-ones/${series.id}`;
          return (
            <TR
              key={series.id}
              interactive
              onClick={rowClick(() => router.push(href))}
            >
              <TDPrimary
                avatar={other}
                title={<TextLink href={href}>{other}</TextLink>}
                subtitle={
                  series.meetings === 0
                    ? "No meetings yet"
                    : `${series.meetings} ${series.meetings === 1 ? "meeting" : "meetings"}`
                }
              />
              <TD className="hidden sm:table-cell">{series.cadenceLabel}</TD>
              <TD>
                <Due series={series} />
              </TD>
              <TD className="tabular hidden sm:table-cell" align="right">
                {series.openActions > 0 ? series.openActions : ""}
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}

/**
 * When the next one is due.
 *
 * **"Never met" is not "up to date"**, and it is not "overdue by nothing"
 * either. The API sends both fields as null for a pair that has never sat down,
 * so this renders a third thing rather than picking one of the two.
 */
function Due({ series }: { series: ApiOneOnOne }) {
  if (!series.active) return <StatusLine tone="quiet">Stopped</StatusLine>;
  if (series.lastHeldOn === null) {
    return <StatusLine tone="waiting">Not met yet</StatusLine>;
  }
  const late = series.overdueDays ?? 0;
  if (late > 0) {
    return (
      <StatusLine tone="waiting">
        {late} {late === 1 ? "day" : "days"} overdue
      </StatusLine>
    );
  }
  return <StatusLine tone="good">{formatDay(series.nextDueOn)}</StatusLine>;
}

/**
 * Who is meeting and who is not, and not a word of what was said.
 *
 * The API carries no note and no item in this response by construction; a
 * backend assertion reads the whole thing as JSON and fails if one appears.
 */
function Coverage({ read }: { read: ReturnType<typeof useOneOnOneCoverage> }) {
  if (!read.available) return <NotConnected why={read.refusal} />;
  if (read.error || read.loading || !read.data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="one-to-ones across the company"
        onRetry={read.reload}
        missingMeans="module"
        skeleton="table"
      >
        {null}
      </LoadState>
    );
  }

  const { rows, counts } = read.data;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-body-sm text-muted">
        <span className="font-medium text-ink">
          {counts.upToDate} of {counts.people}
        </span>{" "}
        up to date
        {counts.overdue > 0 && ` · ${counts.overdue} overdue`}
        {counts.neverMet > 0 && ` · ${counts.neverMet} never met`}
        {counts.noSeries > 0 && ` · ${counts.noSeries} not set up`}
      </p>
      <TableWrap>
        <THead>
          <TH>Person</TH>
          <TH className="hidden md:table-cell">Manager</TH>
          <TH className="hidden lg:table-cell">How often</TH>
          <TH className="hidden sm:table-cell">Last met</TH>
          <TH>Status</TH>
        </THead>
        <TBody>
          {rows.map((row) => (
            <CoverageRow key={row.employeeId} row={row} />
          ))}
        </TBody>
      </TableWrap>
    </div>
  );
}

function CoverageRow({ row }: { row: ApiCoverageRow }) {
  return (
    <TR>
      <TDPrimary
        avatar={row.employeeName}
        personId={row.employeeId}
        title={row.employeeName}
        subtitle={row.jobTitle}
      />
      <TD className="hidden md:table-cell">{row.managerName ?? "Nobody"}</TD>
      {/* Absent, not "0 days": a pair with no standing one-to-one has no
          cadence, which is a different fact from one set to weekly. */}
      <TD className="hidden lg:table-cell">
        {row.cadenceLabel ?? "Not set up"}
      </TD>
      <TD className="tabular hidden sm:table-cell">
        {row.lastHeldOn ? formatDay(row.lastHeldOn) : "Never"}
      </TD>
      <TD>
        <StatusLine tone={STATE_DOT[row.state]}>
          {COVERAGE_LABELS[row.state]}
        </StatusLine>
      </TD>
    </TR>
  );
}

/**
 * Start a standing one-to-one with one of your reports.
 *
 * ## The picker is your reports, and that took no second definition
 *
 * It used to be the whole directory, defended like this: *"the API refuses
 * anybody who is not a report, in its own words, and that refusal names the
 * rule. Filtering the list to reports here would need a second definition of
 * 'who reports to me' on this side, and the two would drift."*
 *
 * The premise was right and the conclusion was wrong. There is no second
 * definition, because the filter is not written here: `oneOnOnesApi.reports`
 * asks `/employees?managerId=<me>`, and `managerId` is the same column with
 * the same value that `POST /one-on-ones` compares before it accepts anybody.
 * One predicate, asked twice — see that function's header.
 *
 * What the old design cost: an employee opened a dialog listing every
 * colleague in the company, chose one, and got a 404 reading "somebody who
 * reports to you". Then chose another, and got it again. The refusal did name
 * the rule; naming a rule at the point of failure is not the same as an
 * interface that only offers what will work.
 */
function StartDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const mutations = useOneOnOneMutations();
  /* Fetched because the dialog is open — the hook takes `enabled` so a picker
     nobody has opened costs nothing. Tied to the real `open` prop, not a
     hardcoded `true`, now that this component stays mounted while closed:
     without this it would fetch on every page load whether or not anybody
     ever opens the dialog. */
  const reports = useWhoICanStartWith(open);
  const toast = useToast();
  const [employeeId, setEmployeeId] = useState("");
  const [cadence, setCadence] = useState<ApiCadence>("FORTNIGHTLY");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const people = reports.data ?? [];
  /* Three states, not two. The button that opens this dialog is already gated
     on `useIsManager()`, so a resolved empty list should be impossible — but
     "should be impossible" is how a dialog ends up with a select containing
     one option that says "Choose somebody". A team can also be archived
     between the sidebar answering and this opening. Say which it is. */
  const whoHelp =
    !reports.loading && people.length === 0
      ? "Nobody reports to you at the moment."
      : null;
  const whoError =
    reports.error && !reports.loading
      ? "Could not load who reports to you. Close this and try again."
      : null;

  const start = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await mutations.start(employeeId, cadence);
      toast.push({ tone: "success", title: "One-to-one started" });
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
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a one-to-one"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={employeeId === ""}
            onClick={() => void start()}
          >
            Start it
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="Who"
          {...(whoHelp ? { help: whoHelp } : {})}
          {...(whoError ? { error: whoError } : {})}
        >
          <Select
            value={employeeId}
            onChange={(event) => setEmployeeId(event.target.value)}
            disabled={people.length === 0}
          >
            <option value="">
              {reports.loading ? "Loading…" : "Choose somebody"}
            </option>
            {/* Name and job title. The disambiguator a real team needs — two
                Chinedus reporting to the same person is ordinary, and the old
                whole-directory list was least usable in exactly the companies
                big enough for that. */}
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.jobTitle
                  ? `${person.fullName}, ${person.jobTitle}`
                  : person.fullName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="How often">
          <Select
            value={cadence}
            onChange={(event) => setCadence(event.target.value as ApiCadence)}
          >
            {CADENCES.map((each) => (
              <option key={each} value={each}>
                {CADENCE_WORDS[each]}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-body-sm text-muted">
          You both see it, and the notes in it.
        </p>
        {failure && (
          <p role="alert" className="text-body-sm text-ink">
            {failure}
          </p>
        )}
      </div>
    </Modal>
  );
}
