import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";

/**
 * Ranks: the starburst number and the top three.
 *
 * ## Only ever inside one challenge
 *
 * Nothing here knows what is being ranked. A caller passes a name, a total it
 * got from the API (steps, millilitres) and a rank the API computed, and these
 * draw it. There is no "points" and no company-wide table to put one in: a
 * board belongs to a challenge the viewer joined, and the API will not give a
 * screen a ranking of anybody else.
 *
 * ## Shared ranks are drawn as shared
 *
 * The API ranks people on the same total with the same number and skips the
 * next. Two people on rank 9 are both 9, and a screen reader hears "joint 9th".
 * Nothing here re-sorts or re-numbers.
 *
 * ## Read order is 1, 2, 3, even though the podium is drawn 2, 1, 3
 *
 * The podium keeps the winner in the middle with CSS `order`, and the DOM stays
 * in rank order, so a screen reader and a keyboard meet them winner first.
 */

type RankTone = "gold" | "peri" | "pink";

const TONE_FILL: Record<RankTone, string> = {
  gold: "var(--color-well-sun)",
  peri: "var(--color-well-peri)",
  pink: "var(--color-well-pink)",
};

/** The colour of a place: gold for first, pink for third, periwinkle otherwise. */
const toneOf = (rank: number): RankTone =>
  rank === 1 ? "gold" : rank === 3 ? "pink" : "peri";

/** `1st`, `22nd`, `13th`. */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${String(n)}th`;
  switch (n % 10) {
    case 1:
      return `${String(n)}st`;
    case 2:
      return `${String(n)}nd`;
    case 3:
      return `${String(n)}rd`;
    default:
      return `${String(n)}th`;
  }
}

/** What a screen reader hears for a rank: `5th`, or `joint 5th` when shared. */
export function rankWords(rank: number, tied: boolean): string {
  return tied ? `joint ${ordinal(rank)}` : ordinal(rank);
}

/** Which entries share their rank with somebody else in the list. */
export function tiedRanks(ranks: readonly number[]): Set<number> {
  const seen = new Set<number>();
  const tied = new Set<number>();
  for (const rank of ranks) {
    if (seen.has(rank)) tied.add(rank);
    seen.add(rank);
  }
  return tied;
}

/* ------------------------------------------------------------- the starburst */

const BURST_POINTS = 12;

function burstPath(size: number): string {
  const centre = size / 2;
  const outer = size / 2 - 1.5;
  const inner = outer * 0.8;
  const points: string[] = [];
  for (let i = 0; i < BURST_POINTS * 2; i += 1) {
    const angle = (Math.PI * i) / BURST_POINTS - Math.PI / 2;
    const radius = i % 2 === 0 ? outer : inner;
    points.push(
      `${(centre + radius * Math.cos(angle)).toFixed(2)},${(centre + radius * Math.sin(angle)).toFixed(2)}`,
    );
  }
  return `M${points.join("L")}Z`;
}

const BURST_SIZE = { sm: 36, md: 44, lg: 54 } as const;

export function RankBadge({
  rank,
  size = "md",
  className,
}: {
  rank: number;
  size?: keyof typeof BURST_SIZE;
  className?: string;
}) {
  const px = BURST_SIZE[size];
  const long = String(rank).length >= 3;
  const fill = TONE_FILL[toneOf(rank)];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center font-semibold text-well-ink tabular",
        size === "lg" ? "text-body-md" : "text-body-sm",
        long && "text-meta",
        className,
      )}
      style={{ width: px, height: px }}
    >
      <svg
        viewBox={`0 0 ${String(px)} ${String(px)}`}
        width={px}
        height={px}
        className="absolute inset-0"
        focusable={false}
      >
        <path
          d={burstPath(px)}
          style={{
            fill,
            stroke: fill,
            strokeWidth: 3,
            strokeLinejoin: "round",
          }}
        />
      </svg>
      <span className="relative">{rank}</span>
    </span>
  );
}

/* ----------------------------------------------------------------- the people */

export type RankedPerson = {
  /** Unique within the list. The API gives no id, so a caller builds one. */
  key: string;
  rank: number;
  name: string;
  /** What the API gave, already worded: `98,384 steps`. */
  total: string;
  mine?: boolean;
};

const RING: Record<RankTone, string> = {
  gold: "ring-well-sun",
  peri: "ring-well-peri",
  pink: "ring-well-pink",
};

/** A person's name as the board gives it, without a stray trailing space. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

function Slot({
  person,
  position,
  tied,
  mineLabel,
}: {
  person: RankedPerson;
  /** 0 is the winner's seat in the middle, 1 the left, 2 the right. */
  position: 0 | 1 | 2;
  tied: boolean;
  mineLabel: string;
}) {
  const winner = position === 0;
  const name = cleanName(person.name);
  return (
    <li
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center text-center",
        position === 0 ? "order-2" : position === 1 ? "order-1" : "order-3",
        !winner && "mt-6",
      )}
    >
      <span className="sr-only">
        {rankWords(person.rank, tied)}: {name}, {person.total}
        {person.mine ? `, ${mineLabel}` : ""}.
      </span>
      <div aria-hidden="true" className="flex min-w-0 flex-col items-center">
        <div className="relative">
          <Avatar
            name={name}
            className={cn(
              "ring-[3px] ring-offset-2 ring-offset-surface",
              RING[toneOf(person.rank)],
              winner ? "size-18 text-h4" : "size-14 text-body-md",
            )}
          />
          <RankBadge
            rank={person.rank}
            size={winner ? "md" : "sm"}
            className="absolute -top-2 -right-3"
          />
        </div>
        <p
          className={cn(
            "mt-3 line-clamp-2 w-full max-w-[8.5rem] text-body-sm text-balance break-words text-ink [overflow-wrap:anywhere]",
            person.mine ? "font-semibold" : "font-medium",
          )}
          title={name}
        >
          {name}
        </p>
        <p className="tabular text-body-sm text-muted">
          {person.total}
          {person.mine && `, ${mineLabel}`}
        </p>
      </div>
    </li>
  );
}

function GhostSlot({ position }: { position: 1 | 2 }) {
  return (
    <li
      aria-hidden="true"
      className={cn(
        "mt-6 flex min-w-0 flex-1 flex-col items-center text-center",
        position === 1 ? "order-1" : "order-3",
      )}
    >
      <span className="size-14 rounded-full border-2 border-dashed border-line-strong" />
      <p className="mt-3 text-body-sm text-muted">Room for you</p>
    </li>
  );
}

/**
 * The top three. The winner is drawn in the middle and larger. With fewer than
 * three people the empty places are drawn as open seats, not as an error: it is
 * only that nobody else has joined yet.
 */
export function Podium({
  people,
  tied,
  label = "Top three",
  mineLabel = "you",
  className,
}: {
  /** In rank order, at most three. */
  people: readonly RankedPerson[];
  /** Ranks that more than one person holds. */
  tied: ReadonlySet<number>;
  label?: string;
  /** What to call the viewer's own seat: `you`, or `your team`. */
  mineLabel?: string;
  className?: string;
}) {
  const [first, second, third] = people;
  return (
    <ol
      aria-label={label}
      className={cn(
        "mx-auto flex w-full max-w-lg items-start justify-center gap-2 pt-3 sm:gap-6",
        className,
      )}
    >
      {first && (
        <Slot
          person={first}
          position={0}
          tied={tied.has(first.rank)}
          mineLabel={mineLabel}
        />
      )}
      {second ? (
        <Slot
          person={second}
          position={1}
          tied={tied.has(second.rank)}
          mineLabel={mineLabel}
        />
      ) : (
        <GhostSlot position={1} />
      )}
      {third ? (
        <Slot
          person={third}
          position={2}
          tied={tied.has(third.rank)}
          mineLabel={mineLabel}
        />
      ) : (
        <GhostSlot position={2} />
      )}
    </ol>
  );
}
