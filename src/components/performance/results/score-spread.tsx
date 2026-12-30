import type { ApiSnapshot } from "@/lib/api/performance-insights";

/** Strongest colour for the highest band, lighter down to the lowest. */
const STRENGTH = [100, 72, 48, 28, 14];
const shade = (at: number) =>
  `color-mix(in srgb, var(--color-accent-text) ${String(STRENGTH[at] ?? 14)}%, var(--color-surface))`;

/** How many people landed on each result, as one bar and the counts it is made of. */
export function ScoreSpread({ bands }: { bands: ApiSnapshot["bands"] }) {
  const all = bands.reduce((sum, band) => sum + band.people, 0);
  if (all === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="flex h-2.5 gap-0.5">
        {bands.map((band, at) =>
          band.people === 0 ? null : (
            <span
              key={band.band}
              className="block h-full min-w-1 first:rounded-l-full last:rounded-r-full"
              style={{ flexGrow: band.people, background: shade(at) }}
            />
          ),
        )}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-body-sm text-muted">
        {bands.map((band, at) =>
          band.people === 0 ? null : (
            <li key={band.band} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: shade(at) }}
              />
              {band.label}
              <span className="tabular font-medium text-ink">
                {band.people}
              </span>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
