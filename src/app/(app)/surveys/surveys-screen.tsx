"use client";

import { formatDay } from "@/lib/time";
import { useState } from "react";
import { ClipboardList, EyeOff } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Illustration,
  LoadState,
  RowActions,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import {
  LEDGER_TABLE,
  LedgerSection,
  StatusLine,
  type StatusTone,
} from "@/components/ui/ledger";
import { useCan } from "@/lib/permissions";
import type { ApiSurvey } from "@/lib/api/surveys";
import {
  DEMO_SURVEY_HEADING,
  DEMO_SURVEY_REASON,
  useMySurveys,
  useSurveyActions,
  useSurveys,
} from "@/lib/store/surveys";
import { AnswerDialog } from "./answer-dialog";
import { ResultsPanel } from "./results-panel";

/**
 * Surveys — one route, two readers.
 *
 * PARITY Rule 1: one route per concept, narrowed by role rather than by URL.
 * An employee sees what they have been asked; somebody holding
 * `MANAGE_SETTINGS` sees that **and** the surveys they are running. The
 * incumbent ships these as separate pages and that is how you end up with a
 * hundred and twenty routes.
 *
 * The employee half is first on the page for everybody, including the
 * administrator, because a survey waiting on *you* is the thing that needs
 * doing and a list of surveys you are running is a thing you are looking at.
 */
export function SurveysScreen() {
  const mine = useMySurveys();
  const canManage = useCan("MANAGE_SETTINGS");
  /* The company's list is the administrator's: anybody else was refused it
     on every visit, with a console error (UAT 23 Nov, SELF-25). */
  const running = useSurveys(canManage);
  const [answering, setAnswering] = useState<string | null>(null);
  const [showing, setShowing] = useState<ApiSurvey | null>(null);

  if (mine.unavailable) {
    return (
      <p className="max-w-prose text-muted">
        {DEMO_SURVEY_HEADING} {DEMO_SURVEY_REASON}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-12">
      <LedgerSection title="For you to answer">
        <LoadState
          loading={mine.loading}
          error={mine.error}
          subject="the surveys you have been asked"
          onRetry={mine.reload}
          hasData={mine.invites.length > 0}
          skeleton="list"
        >
          {mine.invites.length === 0 ? (
            <EmptyState
              plain
              art={<Illustration name="shrug" />}
              title="Nothing to answer"
            />
          ) : (
            <ul className="divide-y divide-line">
              {mine.invites.map((invite) => (
                <li
                  key={invite.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4"
                >
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-medium text-ink">{invite.title}</p>
                    {invite.description && (
                      <p className="mt-0.5 text-body-sm text-body">
                        {invite.description}
                      </p>
                    )}
                    {/* The promise, wherever the survey appears and not only on
                        the form: somebody decides whether to open it at all
                        partly on this. */}
                    <p className="mt-1 flex flex-wrap gap-x-3 text-body-sm text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        {invite.anonymous && (
                          <EyeOff aria-hidden="true" className="size-3.5" />
                        )}
                        {invite.anonymous ? "Anonymous" : "Your name is on it"}
                      </span>
                      <span>
                        {invite.questionCount}{" "}
                        {invite.questionCount === 1 ? "question" : "questions"}
                      </span>
                      {invite.closesAt && (
                        <span>Closes {formatDay(invite.closesAt)}</span>
                      )}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={() => setAnswering(invite.id)}
                  >
                    Answer
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </LoadState>
      </LedgerSection>

      {canManage && <RunningPanel state={running} onShow={setShowing} />}

      {answering && (
        <AnswerDialog surveyId={answering} onClose={() => setAnswering(null)} />
      )}
      {showing && (
        <ResultsPanel survey={showing} onClose={() => setShowing(null)} />
      )}
    </div>
  );
}

const STATUS: Record<ApiSurvey["status"], { tone: StatusTone; label: string }> =
  {
    DRAFT: { tone: "quiet", label: "Draft" },
    OPEN: { tone: "moving", label: "Open" },
    CLOSED: { tone: "good", label: "Closed" },
  };

function RunningPanel({
  state,
  onShow,
}: {
  state: ReturnType<typeof useSurveys>;
  onShow: (survey: ApiSurvey) => void;
}) {
  const actions = useSurveyActions();
  const [closing, setClosing] = useState<ApiSurvey | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  async function close(survey: ApiSurvey) {
    setBusy(true);
    setRefused(null);
    try {
      await actions.close(survey.id);
      setAsking(false);
    } catch (e) {
      setRefused(
        e instanceof Error ? e.message : "Could not close it. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <LedgerSection title="Your company's surveys">
      <LoadState
        loading={state.loading}
        error={state.error}
        subject="your company's surveys"
        onRetry={state.reload}
        hasData={state.surveys.length > 0}
        skeleton="table"
      >
        {state.surveys.length === 0 ? (
          <EmptyState
            plain
            mood="documents"
            icon={<ClipboardList aria-hidden="true" className="size-5" />}
            title="No surveys yet"
          />
        ) : (
          <TableWrap
            className={LEDGER_TABLE}
            caption="Surveys this company is running"
          >
            <THead>
              <TH>Survey</TH>
              <TH>Answers</TH>
              <TH className="hidden sm:table-cell">Status</TH>
              <TH>
                <span className="sr-only">Actions</span>
              </TH>
            </THead>
            <TBody>
              {state.surveys.map((survey) => (
                <TR key={survey.id} interactive onClick={() => onShow(survey)}>
                  <TDPrimary
                    title={
                      <button
                        type="button"
                        className="text-left font-medium text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                        onClick={(event) => {
                          event.stopPropagation();
                          onShow(survey);
                        }}
                      >
                        {survey.title}
                      </button>
                    }
                    subtitle={
                      <span className="flex flex-wrap gap-x-3">
                        <span>
                          {survey.anonymous ? "Anonymous" : "With names"}
                        </span>
                        <span className="sm:hidden">
                          {STATUS[survey.status].label}
                        </span>
                      </span>
                    }
                  />
                  <TD className="tabular">
                    {survey.status === "DRAFT"
                      ? "Not sent"
                      : `${String(survey.responded)} of ${String(survey.invited)}`}
                  </TD>
                  <TD className="hidden sm:table-cell">
                    <StatusLine tone={STATUS[survey.status].tone}>
                      {STATUS[survey.status].label}
                    </StatusLine>
                  </TD>
                  <TD
                    className="text-right"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <RowActions
                      label={`More actions for ${survey.title}`}
                      items={[
                        {
                          label: "See the answers",
                          onSelect: () => onShow(survey),
                        },
                        ...(survey.status === "OPEN"
                          ? [
                              {
                                label: "Close it",
                                onSelect: () => {
                                  setRefused(null);
                                  setClosing(survey);
                                  setAsking(true);
                                },
                              },
                            ]
                          : []),
                      ]}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
      </LoadState>

      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`Close ${closing?.title ?? "this survey"}?`}
        body="Nobody can answer it after this."
        confirmLabel="Close survey"
        cancelLabel="Keep it open"
        tone="primary"
        loading={busy}
        {...(refused ? { notice: refused } : {})}
        onConfirm={() => closing && void close(closing)}
      />
    </LedgerSection>
  );
}
