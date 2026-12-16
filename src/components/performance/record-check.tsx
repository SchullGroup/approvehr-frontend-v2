"use client";

import { Badge, BarChart, Disclosure, Spinner } from "@/components/ui";
import type { Point } from "@/components/ui/chart";
import { SuggestButton } from "@/components/performance/suggestions";
import type {
  ApiClaim,
  ApiClaims,
  ApiReviewFlag,
  ApiReviewStatus,
} from "@/lib/api/performance";
import { useReviewFlag } from "@/lib/store/performance";
import { useAutoReviewNote, type SuggestState } from "@/lib/store/ai";

export const pct = (bp: number) => `${(bp / 100).toFixed(1)}%`;
export const points = (bp: number) =>
  `${bp > 0 ? "+" : bp < 0 ? "−" : ""}${Math.abs(bp / 100).toFixed(1)} pts`;

// Exact, never rounded: the note quotes these same figures.
export const exactPct = (bp: number) => `${String(bp / 100)}%`;
export const exactPoints = (bp: number) =>
  `${bp > 0 ? "+" : bp < 0 ? "−" : ""}${String(Math.abs(bp) / 100)} pts`;

/** Whole percent, for reading: 60.71% is "61%". Exact figures stay in tooltips. */
export const wholePct = (bp: number) => `${String(Math.round(bp / 100))}%`;
/** "16 points", "1 point": always with its unit, never signed. */
export const pointsWord = (bp: number) => {
  const n = Math.round(Math.abs(bp) / 100);
  return `${String(n)} ${n === 1 ? "point" : "points"}`;
};
/** A signed move for a chart label: "−6.4", "+2". */
export const signedPoints = (bp: number) => {
  const n = Math.round(Math.abs(bp) / 10) / 10;
  return `${bp > 0 ? "+" : bp < 0 ? "−" : ""}${String(n)}`;
};

export const STATUS: Record<
  ApiReviewStatus,
  { label: string; tone: "warning" | "neutral" }
> = {
  below: { label: "Below the evidence", tone: "warning" },
  above: { label: "Above the evidence", tone: "warning" },
  matches: { label: "Matches the evidence", tone: "neutral" },
  unclear: { label: "Can't tell", tone: "neutral" },
};

export function StatusBadge({ status }: { status: ApiReviewStatus }) {
  /* "Can't tell" is the absence of a verdict, and a badge beside the title for
     an absence is noise on every review of a company that has little to compare
     against. The Evidence line on the HR tab already says "not enough evidence"
     for anybody who goes looking. */
  if (status === "unclear") return null;
  return (
    <Badge tone={STATUS[status].tone} size="sm" dot>
      {STATUS[status].label}
    </Badge>
  );
}

export function NotePanel({ state }: { state: SuggestState }) {
  if (state.loading) {
    return (
      <div className="flex items-center gap-2 text-body-sm text-muted">
        <Spinner size="sm" />
        Writing a note
      </div>
    );
  }
  if (state.error)
    return <p className="text-body-sm text-danger-text">{state.error}</p>;
  const outcome = state.outcome;
  if (!outcome) return null;
  if (!outcome.available)
    return <p className="text-body-sm text-muted">{outcome.reason}</p>;
  const note = outcome.suggestions[0];
  if (!note) return null;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-canvas p-3">
      <p className="text-body-sm font-semibold text-ink">{note.title}</p>
      <p className="text-body-sm text-body">{note.detail}</p>
      <p className="text-meta text-muted">Written by AI.</p>
    </div>
  );
}

export function RecordCheck({
  cycleId,
  flag,
  active = true,
  claims: given,
  gapShown = false,
}: {
  cycleId: string;
  flag: ApiReviewFlag;
  active?: boolean;
  /** Pass when the caller already holds them; otherwise they are fetched. */
  claims?: ApiClaims | null;
  /** True when the gap is already on screen beside this panel. */
  gapShown?: boolean;
}) {
  const fetched = useReviewFlag(
    cycleId,
    flag.employeeId,
    active && given === undefined,
  );
  const claims = given === undefined ? fetched.claims : given;
  const { objectives, peers, history } = flag.evidence;
  const candidates: (Point | null)[] = [
    objectives.scoreBp === null
      ? null
      : {
          label: `Objectives, ${String(objectives.agreed)} agreed`,
          value: objectives.scoreBp,
        },
    peers?.averageBp == null
      ? null
      : {
          label: `Peer feedback, ${String(peers.responses)} colleagues`,
          value: peers.averageBp,
        },
    history
      ? {
          label: `Previous periods, ${String(history.periods)}`,
          value: history.averageBp,
        }
      : null,
  ];
  const sources = candidates.filter(
    (source): source is Point => source !== null,
  );
  const flagged = flag.status === "below" || flag.status === "above";
  const note = useAutoReviewNote(cycleId, flag.employeeId, active && flagged);
  const failed =
    note.error !== null || (note.outcome !== null && !note.outcome.available);
  const noted =
    note.outcome?.available === true && note.outcome.suggestions.length > 0;
  // Without a note, the evidence is the only account of the figure.
  const evidenceOpen = !noted && !note.loading;

  return (
    <div className="flex flex-col gap-4">
      {flagged && (note.loading || note.outcome || note.error) && (
        <div className="flex flex-col gap-2">
          <NotePanel state={note} />
          {failed && (
            <div>
              <SuggestButton
                label="Try again"
                loading={note.loading}
                onClick={note.retry}
              />
            </div>
          )}
        </div>
      )}

      <p className="flex flex-wrap gap-x-6 gap-y-1 text-body-sm text-muted">
        <span>
          Score{" "}
          <span className="font-semibold text-ink">
            {exactPct(flag.markBp)}
          </span>
        </span>
        <span>
          Evidence suggests{" "}
          <span className="font-semibold text-ink">
            {flag.expectedBp === null
              ? "not enough evidence"
              : exactPct(flag.expectedBp)}
          </span>
        </span>
        {!gapShown && flag.gapBp !== null && (
          <span>
            Gap{" "}
            <span
              className={`font-semibold ${flagged ? "text-warning-text" : "text-ink"}`}
            >
              {exactPoints(flag.gapBp)}
            </span>
          </span>
        )}
      </p>

      {/* Only when there are some: a section that says "None, and here is
          why" is an empty section with a sentence in it. */}
      {flagged && flag.patterns.length > 0 && (
        <div>
          <p className="mb-1 text-meta font-semibold text-faint">
            Patterns that apply
          </p>
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-body">
            {flag.patterns.map((pattern) => (
              <li key={pattern.text}>{pattern.text}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {claims && (claims.manager.length > 0 || claims.employee) && (
          <Disclosure title="What each side wrote" dense region={false}>
            <ClaimsView claims={claims} />
          </Disclosure>
        )}
        {/* Only the sources that have a figure, as bars. A source with none is
            left out, not drawn as an empty bar or a line saying "none": the
            headline above already says "not enough evidence" when there is
            nothing to chart, and then there is no section at all. */}
        {sources.length > 0 && (
          <Disclosure
            key={evidenceOpen ? "open" : "closed"}
            title="How the evidence figure is worked out"
            dense
            region={false}
            defaultOpen={evidenceOpen}
          >
            <BarChart
              points={sources}
              format={exactPct}
              scaleMax={10000}
              caption="Where the evidence figure comes from"
            />
          </Disclosure>
        )}
      </div>
    </div>
  );
}

function ClaimsView({ claims }: { claims: ApiClaims }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-3">
        <p className="text-meta font-semibold text-faint">Manager’s claim</p>
        {claims.manager.length ? (
          claims.manager.map((claim) => (
            <ClaimBox key={claim.author} claim={claim} by={claim.author} />
          ))
        ) : (
          <p className="text-body-sm text-muted">Not recorded</p>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <p className="text-meta font-semibold text-faint">Employee’s claim</p>
        {claims.employee ? (
          <>
            {(claims.employee.rating ||
              claims.employee.summary ||
              claims.employee.answers.length > 0) && (
              <ClaimBox claim={claims.employee} by="Self review" />
            )}
            {claims.employee.onFinalMark && (
              <p className="text-body-sm text-body">
                {claims.employee.onFinalMark}
              </p>
            )}
          </>
        ) : (
          <p className="text-body-sm text-muted">Not recorded</p>
        )}
      </div>
    </div>
  );
}

function ClaimBox({ claim, by }: { claim: ApiClaim; by: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body-sm font-semibold text-ink">{by}</span>
        {claim.rating && (
          <Badge tone="neutral" size="sm">
            {claim.rating}
          </Badge>
        )}
      </div>
      {claim.summary && (
        <p className="text-body-sm text-body">{claim.summary}</p>
      )}
      {claim.answers.length > 0 && (
        <dl className="flex flex-col gap-2">
          {claim.answers.map((answer) => (
            <div key={answer.question}>
              <dt className="text-meta text-muted">{answer.question}</dt>
              <dd className="text-body-sm text-body">{answer.answer}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
