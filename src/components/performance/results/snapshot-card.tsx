import type { ApiSnapshot } from "@/lib/api/performance-insights";
import { averageWords } from "@/lib/performance/results";
import { ScoreSpread } from "./score-spread";

/**
 * One result on one card: the score, how it moved, what stands out on each side, and for
 * a group how it spreads. The same card for the company, a department and a person, so
 * they read the same way.
 *
 * `snapshot` is null while it loads and on a server that does not send one, and the card
 * then holds the score alone.
 */
export function SnapshotCard({
  title,
  figure,
  lines,
  snapshot,
  spread = false,
}: {
  title: string;
  figure: React.ReactNode;
  /** Quiet lines under the score. Empty ones draw nothing. */
  lines: readonly React.ReactNode[];
  snapshot: ApiSnapshot | null;
  spread?: boolean;
}) {
  const said = lines.filter(Boolean);
  const stands = snapshot
    ? [
        { heading: "Strongest", figures: snapshot.highest },
        { heading: "Lowest", figures: snapshot.lowest },
      ].filter((one) => one.figures.length > 0)
    : [];
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)] md:gap-10">
        <div className="min-w-0">
          <h2 className="text-body-sm font-medium text-muted">{title}</h2>
          <div className="mt-1">{figure}</div>
          {said.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1 text-body-sm text-muted">
              {said.map((line, at) => (
                <li key={at}>{line}</li>
              ))}
            </ul>
          )}
        </div>
        {stands.length > 0 && (
          <div className="grid content-start gap-6 sm:grid-cols-2">
            {stands.map(({ heading, figures }) => (
              <div key={heading} className="min-w-0">
                <h3 className="text-body-sm font-medium text-muted">
                  {heading}
                </h3>
                <ul className="mt-2 flex flex-col gap-2">
                  {figures.map((one) => (
                    <li
                      key={one.key}
                      className="flex items-baseline justify-between gap-3 text-body-sm text-ink"
                    >
                      <span className="min-w-0">{one.name}</span>
                      <span className="tabular font-semibold">
                        {averageWords(one.bp)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
      {spread && snapshot && (
        <div className="border-t border-line pt-5">
          <ScoreSpread bands={snapshot.bands} />
        </div>
      )}
    </section>
  );
}

/** A group's average, large, with the scale named beside it. */
export function AverageFigure({ bp }: { bp: number | null }) {
  const words = averageWords(bp);
  return words === null ? (
    <p className="text-h3 text-ink">No scores yet</p>
  ) : (
    <p className="tabular text-h1 font-semibold text-ink">
      {words}
      <span className="ml-2 text-body-md font-normal tracking-normal text-muted">
        {/* rating-scale-prose */}
        out of 5
      </span>
    </p>
  );
}
