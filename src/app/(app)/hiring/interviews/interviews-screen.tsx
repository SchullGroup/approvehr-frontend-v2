"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  LoadState,
  SegmentedControl,
  Skeleton,
  Tabs,
  useToast,
  type RowActionItem,
} from "@/components/ui";
import {
  DiaryTable,
  type InterviewRow,
} from "@/components/hiring/interviews/diary-table";
import {
  InterviewChanges,
  type Change,
} from "@/components/hiring/interviews/interview-changes";
import { JoinButton } from "@/components/hiring/interviews/join-link";
import { INTERVIEW_STATUS } from "@/components/hiring/interviews/interview-card";
import { useMyDiary } from "@/components/hiring/interviews/my-diary";
import { PickCandidate } from "@/components/hiring/interviews/pick-candidate";
import {
  useDiary,
  usePastInterviews,
  type DiaryRow,
} from "@/components/hiring/interviews/use-diary";
import {
  ScheduleInterview,
  type ScheduleFor,
} from "@/components/hiring/schedule-interview";
import { ScorecardDialog } from "@/components/hiring/scorecard-dialog";
import { SourceBadge } from "@/components/hiring/source-badge";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { candidateHref } from "@/lib/hiring/candidate-href";
import type { ScorecardInput } from "@/lib/hiring/comms/model";
import type { InterviewView } from "@/lib/hiring/interviews/model";
import { usePermissions } from "@/lib/permissions";
import { useInterviewMutations } from "@/lib/store/recruitment";
import { useSession } from "@/lib/store/session";
import {
  MyInterviews,
  MyInterviewsScreen,
} from "../my-interviews/my-interviews-screen";

/**
 * Every interview, by what has to be done about it.
 *
 * Somebody with interviews of their own can look at only those, and starts there while
 * one of them needs something. A person who holds no hiring permission has only those,
 * and sees the same page with nothing else on it.
 */
export function InterviewsScreen() {
  const { can, loading } = usePermissions();

  if (loading) {
    return (
      <LedgerPage>
        <PageHeader title="Interviews" />
        <PageBody>
          <Skeleton className="h-64 w-full" />
          <span className="sr-only-focusable">Loading interviews</span>
        </PageBody>
      </LedgerPage>
    );
  }
  if (!can("MANAGE_HIRING") && !can("APPROVE_HIRING"))
    return <MyInterviewsScreen />;
  return <Diary canManage={can("MANAGE_HIRING")} />;
}

type Tab = "coming" | "finish" | "past";

/** What the staff route takes: the same scorecard, with the blank parts left out. */
const scorecardBody = (input: ScorecardInput) => ({
  recommendation: input.recommendation,
  ...(input.notes.trim() ? { notes: input.notes.trim() } : {}),
  ratings: input.ratings.map((rating) => ({
    competency: rating.competency,
    score: rating.score,
    weight: rating.weight,
    ...(rating.comment.trim() ? { comment: rating.comment.trim() } : {}),
  })),
});

function Diary({ canManage }: { canManage: boolean }) {
  /* The API takes a scorecard only from somebody with an employee record. */
  const { isConnected, employeeId } = useSession();
  const toast = useToast();
  const { submitScorecard } = useInterviewMutations();
  const diary = useDiary();
  const mine = useMyDiary();

  const [chosen, setChosen] = useState<Tab | null>(null);
  const [whose, setWhose] = useState<"mine" | "everyone" | null>(null);
  const [picking, setPicking] = useState(false);
  const [booking, setBooking] = useState<ScheduleFor | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const [scoring, setScoring] = useState<InterviewView | null>(null);

  const waiting = mine.toScore.length + mine.comingUp.length > 0;
  const hasOwn = waiting || mine.past.length > 0;
  const view = whose ?? (waiting ? "mine" : "everyone");
  const reload = () => {
    diary.reload();
    mine.reload();
  };

  const first: Tab =
    diary.comingUp.length === 0 && diary.toFinish.length > 0
      ? "finish"
      : "coming";
  const tab = chosen ?? first;
  const settled = !diary.loading && !mine.loading;

  const menuFor = (row: DiaryRow): RowActionItem[] => [
    {
      label: "Open the job",
      available: row.jobHref !== null,
      ...(row.jobHref ? { href: row.jobHref } : {}),
    },
    {
      label: "Change the time or place",
      available: canManage && row.view.status === "SCHEDULED",
      onSelect: () => setChange({ what: "move", interview: row.view }),
    },
    "separator",
    {
      label: "Cancel the interview",
      tone: "danger",
      available: canManage && row.view.status === "SCHEDULED",
      onSelect: () => setChange({ what: "cancel", interview: row.view }),
    },
  ];

  const comingUp: InterviewRow[] = diary.comingUp.map((row) => ({
    view: row.view,
    href: row.href,
    action: <JoinButton interview={row.view} />,
    menu: menuFor(row),
  }));
  const toFinish: InterviewRow[] = diary.toFinish.map((row) => {
    const waits = row.view.status === "SCHEDULED";
    return {
      view: row.view,
      href: row.href,
      status: ["waiting", waits ? "Needs closing" : "No scorecard"],
      action:
        canManage && waits ? (
          <Button
            variant="outline"
            size="sm"
            aria-label={`Close the interview with ${row.view.candidateName}`}
            onClick={() => setChange({ what: "close", interview: row.view })}
          >
            Close
          </Button>
        ) : canManage && isConnected && employeeId ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setScoring(row.view)}
          >
            Add scorecard
          </Button>
        ) : null,
      menu: menuFor(row),
    };
  });
  const schedule = (
    <Button
      variant={comingUp.length + toFinish.length > 0 ? "outline" : "accent"}
      size="sm"
      onClick={() => setPicking(true)}
    >
      <Plus aria-hidden="true" className="size-4" />
      Schedule interview
    </Button>
  );
  const none = comingUp.length + toFinish.length === 0;
  const theirs = hasOwn ? (
    <SegmentedControl
      label="Whose interviews"
      value={view}
      onChange={setWhose}
      options={[
        { value: "mine", label: "Mine" },
        { value: "everyone", label: "Everyone" },
      ]}
    />
  ) : undefined;

  return (
    <LedgerPage>
      <PageHeader
        title="Interviews"
        meta={<SourceBadge live={isConnected} />}
        action={canManage ? schedule : undefined}
      />
      <PageBody className="flex flex-col gap-4">
        {!settled ? (
          <LoadState loading error={null} subject="interviews" skeleton="table">
            {null}
          </LoadState>
        ) : view === "mine" ? (
          <MyInterviews
            mine={mine}
            hrefFor={(id) => candidateHref(id, "application")}
            aside={theirs}
          />
        ) : (
          <>
            <Tabs
              look="plain"
              value={tab}
              onChange={(next) => setChosen(next as Tab)}
              aside={theirs}
              items={[
                {
                  id: "coming",
                  label: "Coming up",
                  ...(comingUp.length > 0 ? { count: comingUp.length } : {}),
                },
                {
                  id: "finish",
                  label: "To finish",
                  ...(toFinish.length > 0 ? { count: toFinish.length } : {}),
                },
                { id: "past", label: "Past" },
              ]}
            />
            {tab === "past" ? (
              <Past />
            ) : (
              <LoadState
                loading={false}
                error={diary.error}
                subject="interviews"
                onRetry={reload}
                skeleton="table"
                hasData={!none}
              >
                {tab === "coming" ? (
                  comingUp.length > 0 ? (
                    <DiaryTable
                      caption="Interviews coming up"
                      rows={comingUp}
                      who="staff"
                    />
                  ) : (
                    <EmptyState
                      mood={none ? "start" : "nothing"}
                      title="Nothing is booked"
                    />
                  )
                ) : toFinish.length > 0 ? (
                  <DiaryTable
                    caption="Interviews to finish"
                    rows={toFinish}
                    who="staff"
                  />
                ) : (
                  <EmptyState
                    mood="caught-up"
                    title="Every interview is finished"
                  />
                )}
              </LoadState>
            )}
          </>
        )}
      </PageBody>

      <PickCandidate
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(who) => {
          setPicking(false);
          setBooking(who);
        }}
      />
      <ScheduleInterview
        who={booking}
        onClose={() => setBooking(null)}
        onScheduled={() => {
          setWhose("everyone");
          setChosen("coming");
          reload();
        }}
      />
      <InterviewChanges
        change={change}
        onClose={() => setChange(null)}
        onChanged={(how) => {
          /* It leaves this list for Past, so this is what says it went. */
          if (how === "no_show")
            toast.push({ tone: "success", title: "Marked as did not come" });
          reload();
        }}
      />
      <ScorecardDialog
        open={scoring !== null}
        onClose={() => setScoring(null)}
        {...(scoring ? { description: `For ${scoring.candidateName}` } : {})}
        onConfirm={async (input) => {
          if (!scoring) return;
          /* A refusal is thrown to the dialog, which keeps what was written. */
          await submitScorecard(scoring.id, scorecardBody(input));
          setScoring(null);
          toast.push({
            tone: "success",
            title: `Scorecard saved for ${scoring.candidateName}`,
          });
          reload();
        }}
      />
    </LedgerPage>
  );
}

const PAGE = 50;

/** Asked for only when somebody looks: it is three questions to the server. */
function Past() {
  const [size, setSize] = useState(PAGE);
  const past = usePastInterviews(size);
  return (
    <LoadState
      loading={past.loading}
      error={past.error}
      subject="past interviews"
      onRetry={past.reload}
      skeleton="table"
      hasData={past.rows.length > 0}
    >
      {past.rows.length === 0 ? (
        <EmptyState mood="nothing" title="No interview has happened yet" />
      ) : (
        <div className="flex flex-col items-start gap-4 [&>div]:w-full">
          <DiaryTable
            caption="Interviews that are over"
            who="staff"
            over
            rows={past.rows.map((row) => ({
              view: row.view,
              href: row.href,
              status: INTERVIEW_STATUS[row.view.status],
            }))}
          />
          {past.more && size < 200 && (
            <Button
              variant="outline"
              size="sm"
              loading={past.loading}
              onClick={() => setSize((was) => Math.min(was + PAGE, 200))}
            >
              Show earlier interviews
            </Button>
          )}
        </div>
      )}
    </LoadState>
  );
}
