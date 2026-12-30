"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  FinishPage,
  useToast,
} from "@/components/ui";
import type {
  ApiCycle,
  ApiCycleActivated,
  ApiCycleFinalised,
  ApiCyclePublished,
} from "@/lib/api/performance";
import { dueLabel } from "@/lib/performance/due-time";
import {
  ARCHIVE_BODY,
  ARCHIVE_CONFIRM,
  END_EARLY_CONFIRM,
  archiveTitle,
  archivedToast,
  endEarlyBody,
  endEarlyTitle,
} from "@/lib/performance/period-end";
import { startQuestion } from "@/lib/performance/period-group";
import { useCycleMutations } from "@/lib/store/performance";
import { actionMessage } from "@/lib/use-action";
import { TOLD_WHERE, nudgeTitle, peerLine, type NudgeAudience } from "./nudge";
import { STAGE_MOVE, type StageMoveTarget } from "./stage-move";

/** What can be done to the whole period. Every one of them asks first. */
export type PeriodAct =
  | "start"
  | "remind"
  | "move"
  | "finalise"
  | "publish"
  | "end"
  | "archive"
  | "delete";

/** The ones that finish something, and end on a page of their own. */
export type PeriodFinish =
  | { kind: "started"; result: ApiCycleActivated }
  | { kind: "published"; result: ApiCyclePublished }
  /** Only where somebody was left: everybody done is a line, not a page. */
  | {
      kind: "finalised";
      finalised: number;
      left: ApiCycleFinalised["left"];
    };

/** "12 scores". */
export const scores = (count: number) =>
  count === 1 ? "1 score" : `${String(count)} scores`;

/** The button, wherever it is drawn. */
export const finaliseLabel = (count: number) => `Make ${scores(count)} final`;

const people = (count: number) =>
  count === 1 ? "1 person" : `${String(count)} people`;

export function PeriodQuestions({
  act,
  period,
  nextStage,
  audience,
  covered,
  narrowed,
  notFinal,
  onAct,
  onClose,
  onDone,
  onFinish,
}: {
  act: PeriodAct | null;
  period: ApiCycle;
  nextStage: StageMoveTarget | undefined;
  /** Who still owes something, where that is known. */
  audience: NudgeAudience | null;
  covered: number | null;
  narrowed: boolean;
  /** How many scores are written and not final. */
  notFinal: number;
  /** Ask about something else instead of this. */
  onAct: (act: PeriodAct) => void;
  onClose: () => void;
  onDone: () => void;
  onFinish: (finish: PeriodFinish) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const periods = useCycleMutations();
  /* Kept while it closes, so the words do not change on the way out. */
  const [asked, setAsked] = useState<PeriodAct>("start");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [wasAct, setWasAct] = useState(act);
  if (act !== wasAct) {
    setWasAct(act);
    if (act !== null) {
      setAsked(act);
      setRefusal(null);
    }
  }

  const run = async (what: PeriodAct): Promise<void> => {
    switch (what) {
      case "start":
        onFinish({
          kind: "started",
          result: await periods.activate(period.id),
        });
        return;
      case "finalise": {
        const { finalised, left, notTold } = await periods.finaliseAll(
          period.id,
        );
        if (left.length > 0) {
          onFinish({ kind: "finalised", finalised, left });
          return;
        }
        toast.push({
          title: `${scores(finalised)} ${finalised === 1 ? "is" : "are"} final`,
          tone: "success",
          ...(notTold.length > 0
            ? {
                detail: `${someOf(notTold)} ${notTold.length === 1 ? "has" : "have"} no sign-in. Tell them yourself.`,
              }
            : {}),
        });
        return;
      }
      case "publish":
      case "end":
        onFinish({
          kind: "published",
          result: await periods.publish(period.id),
        });
        return;
      case "move":
        /* The steps above the list have moved, which says it. */
        if (nextStage) await periods.advance(period.id, nextStage);
        return;
      case "remind": {
        const result = await periods.remind(period.id);
        toast.push({
          title:
            result.outstanding === 0
              ? "Nobody is late"
              : `Reminded ${people(result.reminded)}`,
          tone: "success",
          /* Only what was not told, so a clean answer is the count alone. */
          ...(result.noAccount > 0
            ? {
                detail: `${people(result.noAccount)} ${result.noAccount === 1 ? "has" : "have"} no sign-in, so the reminder did not reach them.`,
              }
            : {}),
        });
        return;
      }
      case "archive": {
        await periods.archive(period.id);
        const words = archivedToast(period.name);
        toast.push({ ...words, tone: "success" });
        return;
      }
      case "delete":
        await periods.deleteCycle(period.id);
        toast.push({ title: `${period.name} deleted`, tone: "success" });
        router.push("/performance");
    }
  };

  const confirm = async () => {
    setBusy(true);
    setRefusal(null);
    try {
      await run(asked);
      onClose();
      if (asked !== "delete") onDone();
    } catch (error) {
      setRefusal(actionMessage(error));
      /* It goes a batch at a time, so some may be final already. */
      if (asked === "finalise") onDone();
    } finally {
      setBusy(false);
    }
  };

  const question = questionFor(asked, {
    period,
    nextStage,
    audience,
    covered,
    narrowed,
    notFinal,
    onAct,
  });
  if (!question) return null;
  return (
    <ConfirmDialog
      open={act !== null}
      onClose={onClose}
      onConfirm={() => void confirm()}
      loading={busy}
      tone={asked === "delete" ? "danger" : "primary"}
      title={question.title}
      confirmLabel={question.confirm}
      body={question.body}
      {...(refusal !== null ? { notice: refusal } : {})}
    />
  );
}

function questionFor(
  act: PeriodAct,
  {
    period,
    nextStage,
    audience,
    covered,
    narrowed,
    notFinal,
    onAct,
  }: {
    period: ApiCycle;
    nextStage: StageMoveTarget | undefined;
    audience: NudgeAudience | null;
    covered: number | null;
    narrowed: boolean;
    notFinal: number;
    onAct: (act: PeriodAct) => void;
  },
): { title: string; confirm: string; body: ReactNode } | null {
  switch (act) {
    case "start":
      return {
        title: `Start ${period.name}?`,
        confirm: "Start it",
        body: startQuestion(covered, narrowed),
      };
    case "remind":
      return {
        title: nudgeTitle(audience),
        confirm: "Remind",
        body: audience && (
          <div className="flex flex-col gap-3">
            {audience.names.length > 0 && (
              <ul
                aria-label="Who gets a reminder"
                className="flex max-h-56 flex-col gap-1 overflow-y-auto text-ink"
              >
                {audience.names.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            )}
            {peerLine(audience) && <p>{peerLine(audience)}</p>}
          </div>
        ),
      };
    case "move":
      return nextStage ? STAGE_MOVE[nextStage] : null;
    case "finalise":
      return {
        title: `${finaliseLabel(notFinal)}?`,
        confirm: "Make final",
        body: "Each person can see their score straight away. A final score cannot be changed.",
      };
    case "publish":
      return {
        title: `Publish ${period.name}?`,
        confirm: "Publish",
        body: (
          <div className="flex flex-col gap-4">
            <p>
              Everybody in it will be able to read what their manager wrote
              about them. This cannot be undone, and anybody with no score
              finishes with none.
            </p>
            {notFinal > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-ink">
                  {`${scores(notFinal)} ${notFinal === 1 ? "is" : "are"} not final yet`}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onAct("finalise")}
                >
                  {notFinal === 1 ? "Make it final" : "Make them final"}
                </Button>
              </div>
            )}
          </div>
        ),
      };
    case "end":
      return {
        title: endEarlyTitle(period.name),
        confirm: END_EARLY_CONFIRM,
        body: (
          <div className="flex flex-col gap-3">
            {endEarlyBody(audience ? audience.names.length : null).map(
              (line) => (
                <p key={line}>{line}</p>
              ),
            )}
          </div>
        ),
      };
    case "archive":
      return {
        title: archiveTitle(period.name),
        confirm: ARCHIVE_CONFIRM,
        body: ARCHIVE_BODY,
      };
    case "delete":
      return {
        title: `Delete ${period.name}?`,
        confirm: "Delete it",
        body: "Nobody has been sent anything for it yet. Deleting it removes its questions too, and this cannot be undone.",
      };
  }
}

/** A few names as they are, a long list by its first three. Everybody is in the table behind this. */
const someOf = (names: readonly string[]) =>
  names.length <= 5
    ? names.join(", ")
    : `${names.slice(0, 3).join(", ")} and ${String(names.length - 3)} more`;

/** The page a started or published period ends on, with the one thing next. */
export function PeriodFinishPage({
  finish,
  period,
  resultsHref,
  onFinalise,
  onClose,
}: {
  finish: PeriodFinish | null;
  period: ApiCycle;
  resultsHref: string | null;
  /** Ask to make the scores that are left final. */
  onFinalise: () => void;
  onClose: () => void;
}) {
  const [kept, setKept] = useState(finish);
  if (finish && finish !== kept) setKept(finish);
  if (!kept) return null;

  if (kept.kind === "started") {
    const { result } = kept;
    const without = result.withoutAgreedObjectives.length;
    const due = dueLabel(period);
    return (
      <FinishPage
        open={finish !== null}
        onClose={onClose}
        about={period.name}
        title={`${period.name} has started`}
        line={
          <>
            <p>
              {`${people(result.participants)} ${result.participants === 1 ? "has" : "have"} a form. ${people(result.notified)} told ${TOLD_WHERE}.`}
            </p>
            {without > 0 && (
              <p className="mt-1">
                {`${people(without)} ${without === 1 ? "has" : "have"} no agreed objective yet`}
              </p>
            )}
          </>
        }
        actions={
          <>
            <Button variant="accent" onClick={onClose}>
              See who is in it
            </Button>
            {without > 0 && (
              <ButtonLink variant="outline" href="/performance/kpis">
                Open objectives
              </ButtonLink>
            )}
          </>
        }
        after={[
          {
            label: "Everybody writes their self-appraisal",
            ...(due ? { detail: `Due ${due}` } : {}),
          },
          { label: "Their managers appraise them" },
          { label: "You review the scores and publish" },
        ]}
      />
    );
  }

  if (kept.kind === "finalised") {
    return (
      <FinishPage
        open={finish !== null}
        onClose={onClose}
        about={period.name}
        title={
          kept.finalised === 0
            ? "No scores were made final"
            : `${scores(kept.finalised)} ${kept.finalised === 1 ? "is" : "are"} final`
        }
        line={
          <>
            <p>{`${people(kept.left.length)} left for you to open`}</p>
            <ul className="mt-4 flex max-h-72 flex-col gap-3 overflow-y-auto text-left">
              {kept.left.map((one) => (
                <li key={one.employeeId}>
                  <Link
                    href={`/performance/periods/${period.id}/people/${one.employeeId}`}
                    className="font-medium text-ink underline-offset-4 hover:underline"
                  >
                    {one.employeeName}
                  </Link>
                  <p className="text-body-sm text-muted">{one.reason}</p>
                </li>
              ))}
            </ul>
          </>
        }
        actions={
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        }
      />
    );
  }

  const { result } = kept;
  const left = result.notFinalised.length;
  return (
    <FinishPage
      open={finish !== null}
      onClose={onClose}
      about={period.name}
      title={`${period.name} is published`}
      line={
        <>
          <p>People can now read what their manager wrote about them.</p>
          {result.unscored.length > 0 && (
            <p className="mt-2">
              {`${people(result.unscored.length)} ${result.unscored.length === 1 ? "finishes" : "finish"} with no score: ${someOf(result.unscored)}`}
            </p>
          )}
          {left > 0 && (
            <p className="mt-2">
              {`${people(left)} cannot see their score until it is final: ${someOf(result.notFinalised)}`}
            </p>
          )}
        </>
      }
      actions={
        left > 0 ? (
          <>
            <Button variant="accent" onClick={onFinalise}>
              {finaliseLabel(left)}
            </Button>
            <Button variant="outline" onClick={onClose}>
              Not now
            </Button>
          </>
        ) : resultsHref !== null ? (
          <>
            <ButtonLink variant="accent" href={resultsHref}>
              See the results
            </ButtonLink>
            <Button variant="outline" onClick={onClose}>
              Not now
            </Button>
          </>
        ) : (
          <Button variant="accent" onClick={onClose}>
            Done
          </Button>
        )
      }
    />
  );
}
