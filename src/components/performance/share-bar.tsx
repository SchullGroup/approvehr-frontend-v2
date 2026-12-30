/**
 * A thin bar for a score that is printed beside it. Decoration, so a screen
 * reader is given the figure and not the bar as well.
 */
export function ShareBar({ bp }: { bp: number }) {
  return (
    <span
      aria-hidden="true"
      data-share-bar=""
      className="block h-1.5 w-full overflow-hidden rounded-full bg-sunken"
    >
      <span
        className="block h-full rounded-full bg-accent"
        style={{
          width: `${String(Math.max(0, Math.min(100, bp / 100)))}%`,
        }}
      />
    </span>
  );
}
