/**
 * Colours for shift squares.
 *
 * ## Colour is never the only signal
 *
 * Every square also carries the shift's name, or its **short name** where there
 * is no room (`N`, `E`, `L`), which is why `shortName` is a required field on the
 * API capped at four characters. A rota told apart by colour alone is unreadable
 * to about one man in twelve, and to everybody once it is photocopied and pinned
 * to a wall.
 *
 * ## Light in the morning, dark at night
 *
 * One hue that deepens through the day, and ink for a shift that runs past
 * midnight. Six unrelated colours made the grid the loudest thing in the
 * product, and green and ochre mean "done" and "waiting" everywhere else.
 *
 * A seventh shift wraps round. Two shifts sharing a colour is survivable because
 * the label carries the meaning.
 */

export type ShiftColour = {
  /** The square: its ground, its hairline and the words on it. */
  block: string;
  /** The small key beside a name. Decorative. */
  swatch: string;
};

const DAY: ShiftColour = {
  block: "border-accent-line bg-accent-soft text-ink",
  swatch: "border border-accent-line bg-accent-soft",
};
const LATER: ShiftColour = {
  block: "border-accent-line bg-accent-line text-ink",
  swatch: "border border-accent-line bg-accent-line",
};
const NIGHT: ShiftColour = {
  block: "border-line-strong bg-fill-strong text-white",
  swatch: "border border-line-strong bg-fill-strong",
};
const DEEP: ShiftColour = {
  block: "border-accent bg-accent text-white",
  swatch: "border border-accent bg-accent",
};
const GREY: ShiftColour = {
  block: "border-line-strong bg-sunken text-ink",
  swatch: "border border-line-strong bg-sunken",
};
const PLAIN: ShiftColour = {
  block: "border-line-strong bg-surface text-ink",
  swatch: "border border-line-strong bg-surface",
};

const BY_DAY = [DAY, LATER, GREY, PLAIN, DEEP, NIGHT];
const BY_NIGHT = [NIGHT, DEEP, GREY, PLAIN, LATER, DAY];

/** What an unknown shift id gets. Never a blank square. */
export const UNKNOWN_SHIFT: ShiftColour = PLAIN;

/**
 * Colours by shift id, assigned in the order the shifts start.
 *
 * Order rather than a hash of the id: with three shifts and six colours a hash
 * collides about a third of the time. Sorted here, so it is a property of the
 * shifts and not of whichever endpoint the caller read: the rota includes
 * archived shifts and the catalogue does not, so those are coloured last.
 */
export function shiftColours(
  shifts: readonly {
    id: string;
    startTime?: string;
    crossesMidnight?: boolean;
    archived?: boolean;
  }[],
): Map<string, ShiftColour> {
  const ordered = [...shifts].sort(
    (a, b) =>
      Number(a.archived ?? false) - Number(b.archived ?? false) ||
      (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
      a.id.localeCompare(b.id),
  );
  const map = new Map<string, ShiftColour>();
  const used = new Set<ShiftColour>();
  for (const shift of ordered) {
    const wanted = shift.crossesMidnight ? BY_NIGHT : BY_DAY;
    const colour =
      wanted.find((option) => !used.has(option)) ??
      wanted[map.size % wanted.length] ??
      PLAIN;
    used.add(colour);
    map.set(shift.id, colour);
  }
  return map;
}

export const colourFor = (
  colours: Map<string, ShiftColour>,
  shiftId: string | null,
): ShiftColour =>
  shiftId ? (colours.get(shiftId) ?? UNKNOWN_SHIFT) : UNKNOWN_SHIFT;
