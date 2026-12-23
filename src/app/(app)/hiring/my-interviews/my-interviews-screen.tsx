"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  EmptyState,
  LEDGER_TABLE,
  LoadState,
  StatusLine,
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
  useToast,
  type StatusTone,
} from "@/components/ui";
import {
  DiaryTable,
  type InterviewRow,
} from "@/components/hiring/interviews/diary-table";
import { JoinButton } from "@/components/hiring/interviews/join-link";
import { useMyDiary } from "@/components/hiring/interviews/my-diary";
import { ScorecardDialog } from "@/components/hiring/scorecard-dialog";
import { SourceBadge } from "@/components/hiring/source-badge";
import { FitBadge } from "@/components/hiring/screening/fit-badge";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import type {
  MyApplicationRow,
  MyInterviewRow,
} from "@/lib/hiring/comms/model";
import { viewFromMyRow } from "@/lib/hiring/interviews/wire";
import { useMyAccess } from "@/lib/hiring/pipeline/use-comms";
import { usePipelineGateway } from "@/lib/hiring/pipeline/use-pipeline";
import { useSession } from "@/lib/store/session";
import { useLoaded } from "@/lib/use-loaded";

/**
 * The interviews an employee was asked to run, and the candidates behind them.
 *
 * ## The narrow door
 *
 * This is the whole of hiring that a panelist, or a hiring manager who holds no hiring
 * permission, can reach. They see a candidate's name, the job, the stage, their own
 * interviews and a CV. They do not see contact details, salary figures, answers,
 * history or offers, and they cannot move, turn down or email anybody.
 *
 * Which interviews are theirs is the API's answer, never this screen's. The API tells a
 * panelist nothing of what reminders have gone, so nothing here says.
 */

type Tab = "coming" | "score" | "past" | "candidates";

const howItWent = (row: MyInterviewRow): [StatusTone, string] =>
  row.status === "CANCELLED"
    ? ["quiet", "Cancelled"]
    : row.status === "NO_SHOW"
      ? ["quiet", "Did not come"]
      : ["good", "Scorecard in"];

export function MyInterviewsScreen() {
  const { isConnected } = useSession();
  const mine = useMyDiary();
  return (
    <LedgerPage>
      <PageHeader
        title="My interviews"
        meta={<SourceBadge live={isConnected} />}
      />
      <PageBody className="flex flex-col gap-4">
        <MyInterviews
          mine={mine}
          hrefFor={(id) => `/hiring/my-interviews/${id}`}
        />
      </PageBody>
    </LedgerPage>
  );
}

/** Somebody's own lists: the whole of their page, and "Mine" on the page of everybody's. */
export function MyInterviews({
  mine,
  hrefFor,
  aside,
}: {
  mine: ReturnType<typeof useMyDiary>;
  /** Where a candidate opens: by application. */
  hrefFor: (applicationId: string) => string;
  /** On the tabs' own line, at its right edge. */
  aside?: ReactNode;
}) {
  const gateway = usePipelineGateway();
  const toast = useToast();
  const access = useMyAccess();
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [scoring, setScoring] = useState<MyInterviewRow | null>(null);

  const applications = useLoaded(
    `my-applications:${gateway.mode}`,
    true,
    (signal) =>
      gateway.mine.applications(
        { includeClosed: false, page: 1, pageSize: 100 },
        signal,
      ),
  );
  const candidates = applications.data?.rows ?? [];

  const nothing = access.data !== null && !access.data.hasAnyAccess;
  const first: Tab =
    mine.toScore.length > 0
      ? "score"
      : mine.comingUp.length === 0 && candidates.length > 0
        ? "candidates"
        : "coming";
  const tab = chosen ?? first;

  const rowOf = (row: MyInterviewRow): InterviewRow => ({
    view: viewFromMyRow(row),
    href: hrefFor(row.applicationId),
  });
  const lists: Record<
    Exclude<Tab, "candidates">,
    { rows: InterviewRow[]; caption: string; empty: ReactNode }
  > = {
    coming: {
      caption: "Your interviews coming up",
      rows: mine.comingUp.map((row) => ({
        ...rowOf(row),
        action: <JoinButton interview={viewFromMyRow(row)} />,
      })),
      empty: <EmptyState mood="nothing" title="Nothing is booked with you" />,
    },
    score: {
      caption: "Interviews waiting for your scorecard",
      rows: mine.toScore.map((row) => ({
        ...rowOf(row),
        status: ["waiting", "Scorecard due"],
        action: (
          <Button variant="outline" size="sm" onClick={() => setScoring(row)}>
            Add scorecard
          </Button>
        ),
      })),
      empty: <EmptyState mood="caught-up" title="Every scorecard is in" />,
    },
    past: {
      caption: "Your past interviews",
      rows: mine.past.map((row) => ({ ...rowOf(row), status: howItWent(row) })),
      empty: (
        <EmptyState mood="nothing" title="No interview has happened yet" />
      ),
    },
  };

  return (
    <>
      {nothing ? (
        <EmptyState
          mood="waiting"
          title="No interviews are yours yet"
          description="They appear here when somebody asks you to run one, or makes you the hiring manager for a job."
        />
      ) : (
        <>
          <Tabs
            look="plain"
            value={tab}
            onChange={(next) => setChosen(next as Tab)}
            aside={aside}
            items={[
              {
                id: "score",
                label: "Needs your scorecard",
                ...(mine.toScore.length > 0
                  ? { count: mine.toScore.length }
                  : {}),
              },
              {
                id: "coming",
                label: "Coming up",
                ...(mine.comingUp.length > 0
                  ? { count: mine.comingUp.length }
                  : {}),
              },
              { id: "past", label: "Past" },
              ...(candidates.length > 0
                ? [
                    {
                      id: "candidates",
                      label: "Candidates",
                      count: candidates.length,
                    },
                  ]
                : []),
            ]}
          />
          {tab === "candidates" ? (
            <Candidates rows={candidates} hrefFor={hrefFor} />
          ) : (
            <LoadState
              loading={mine.loading}
              error={mine.error}
              subject="my interviews"
              onRetry={mine.reload}
              missingMeans="module"
              skeleton="table"
            >
              {lists[tab].rows.length > 0 ? (
                <DiaryTable
                  caption={lists[tab].caption}
                  rows={lists[tab].rows}
                  who="panelist"
                  over={tab === "past"}
                />
              ) : (
                lists[tab].empty
              )}
            </LoadState>
          )}
        </>
      )}

      <ScorecardDialog
        open={scoring !== null}
        onClose={() => setScoring(null)}
        description="Only you and the hiring manager see what you write."
        onConfirm={async (input) => {
          if (!scoring) return;
          /* A refusal is thrown to the dialog, which keeps what was written. */
          await gateway.mine.submitScorecard(scoring.interviewId, input);
          setScoring(null);
          toast.push({
            tone: "success",
            title: `Scorecard saved for ${scoring.candidateName}`,
          });
          mine.reload();
          applications.reload();
        }}
      />
    </>
  );
}

/** Everybody in a stage they sit on, or up for a job they hire for. */
function Candidates({
  rows,
  hrefFor,
}: {
  rows: readonly MyApplicationRow[];
  hrefFor: (applicationId: string) => string;
}) {
  const router = useRouter();
  /* Only where the job lets this person see scores: the API leaves it out otherwise. */
  const scored = rows.some((row) => row.fit);
  return (
    <TableWrap caption="Candidates you can see" className={LEDGER_TABLE}>
      <THead>
        <TH>Person</TH>
        <TH>Stage</TH>
        <TH className="max-sm:hidden">You are</TH>
        {scored && <TH className="max-sm:hidden">Fit</TH>}
        <TH className="max-md:hidden">Your scorecards</TH>
      </THead>
      <TBody>
        {rows.map((row) => {
          const href = hrefFor(row.id);
          return (
            <TR
              key={row.id}
              interactive
              onClick={rowClick(() => router.push(href))}
            >
              <TDPrimary
                avatar={row.candidateName}
                avatarTone="accent"
                title={
                  <TextLink href={href} className="text-ink">
                    {row.candidateName}
                  </TextLink>
                }
                subtitle={row.role}
              />
              <TD>{row.stageName}</TD>
              <TD className="max-sm:hidden">{row.roles.join(", ")}</TD>
              {scored && (
                <TD className="max-sm:hidden">
                  {row.fit && <FitBadge fit={row.fit} />}
                </TD>
              )}
              <TD className="max-md:hidden">
                {row.scorecardsOwed > 0 && (
                  <StatusLine tone="waiting">
                    {row.scorecardsOwed === 1
                      ? "1 to add"
                      : `${String(row.scorecardsOwed)} to add`}
                  </StatusLine>
                )}
              </TD>
            </TR>
          );
        })}
      </TBody>
    </TableWrap>
  );
}
