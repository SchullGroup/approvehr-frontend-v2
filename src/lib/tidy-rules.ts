/**
 * Mistakes in staff records that today's forms would refuse, and what each should probably say.
 *
 * They came in with old data: a birth year of 1662, one job written three ways, a middle name
 * that repeats the first. Rules only, and pure, so each can be read and tested on its own. Reading
 * the records, saving what is accepted and remembering what is left are `lib/store/tidy.ts`.
 *
 * A rule suggests only what can be worked out from the record itself. Where it cannot, such as a
 * year of birth or a start date a whole import shares, there is no suggestion and the finding
 * names the field to correct by hand.
 *
 * The demo's copy of the API's `src/modules/employees/tidy-rules.ts`, which is the one a company
 * gets. Change both.
 */

export type TidyPerson = {
  id: string;
  firstName: string;
  lastName: string;
  middleName: string | null;
  jobTitle: string;
  /** Their work and sign-in address. */
  email: string | null;
  personalEmail: string | null;
  workEmail: string | null;
  addressLine: string | null;
  /** YYYY-MM-DD. */
  dateOfBirth: string | null;
  startDate: string;
};

/** The fields a suggestion can write, in the shape the ordinary employee update takes. */
export type TidyPatch = Partial<
  Pick<
    TidyPerson,
    | "firstName"
    | "lastName"
    | "middleName"
    | "jobTitle"
    | "email"
    | "personalEmail"
    | "workEmail"
    | "addressLine"
  >
>;

export type TidyKind =
  | "job_title"
  | "name_capitals"
  | "middle_name"
  | "same_email"
  | "email_capitals"
  | "address_capitals"
  | "birth_year"
  | "start_date";

export type TidyFinding = {
  /**
   * Which finding this is, for accepting it or leaving it. Made from the kind, the record and what
   * the record says, so one that was left comes back only if somebody writes a new mistake. The
   * values themselves are hashed, because a list of what was left is kept.
   */
  key: string;
  kind: TidyKind;
  /** Whose records it is about. */
  people: { id: string; name: string }[];
  /** What the records say now. */
  found: string[];
  /** What they would say. Null where the field is cleared, or has to be corrected by hand. */
  suggestion: string | null;
  /** The field to open where there is nothing safe to suggest. */
  byHand: "dateOfBirth" | "startDate" | null;
  changes: { employeeId: string; patch: TidyPatch }[];
};

/** FNV-1a. Short, the same in a browser, and only ever told apart within one record. */
const hash = (text: string): string => {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    value = Math.imul(value ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return value.toString(36);
};
const keyOf = (kind: TidyKind, subject: string, says: string) =>
  `${kind}:${subject}:${hash(says)}`;

const spaced = (text: string) => text.trim().replace(/\s+/g, " ");
const letters = (text: string) => text.replace(/[^\p{L}]/gu, "");
const same = (a: string | null, b: string | null) =>
  Boolean(a?.trim()) && a?.trim().toLowerCase() === b?.trim().toLowerCase();

/* -------------------------------------------------------------- job titles */

/** A job title with its capitals, spacing and punctuation taken out. */
const titleKey = (title: string) =>
  title
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();

/** The same title, written differently. Never true of two different titles. */
export const sameJobTitle = (a: string, b: string): boolean =>
  titleKey(a) !== "" && titleKey(a) === titleKey(b);

/* ---------------------------------------------------------------- capitals */

const shouted = (text: string) =>
  letters(text).length > 2 && text === text.toUpperCase();
const whispered = (text: string) =>
  letters(text).length > 1 && text === text.toLowerCase();

const capital = (word: string) =>
  word
    .toLowerCase()
    .replace(/(^|[-.(/])\p{L}/gu, (start) => start.toUpperCase())
    /* O'Neil and D'Souza, and not King'S. */
    .replace(/^\p{L}['’]\p{L}/u, (start) => start.toUpperCase());

const tidyName = (name: string) =>
  spaced(name)
    .split(" ")
    .map((word) =>
      capital(word).replace(
        /^Mc(\p{L})/u,
        (_, l: string) => `Mc${l.toUpperCase()}`,
      ),
    )
    .join(" ");

/** Short forms an address keeps in capitals. */
const ADDRESS_CAPITALS = new Set([
  "GRA",
  "FCT",
  "LGA",
  "VGC",
  "VI",
  "PO",
  "P.O",
  "P.O.",
  "KM",
  "II",
  "III",
]);
const ADDRESS_SMALL = new Set(["of", "off", "and", "the", "by"]);

const tidyAddress = (address: string) =>
  spaced(address)
    .split(" ")
    .map((word, index) => {
      const bare = word.replace(/[,;.]+$/, "");
      if (ADDRESS_CAPITALS.has(bare)) return word;
      if (/^\d+(ST|ND|RD|TH)$/.test(bare)) return word.toLowerCase();
      /* A house number: 12B, B4. */
      if (/\d/.test(bare)) return word;
      if (index > 0 && ADDRESS_SMALL.has(bare.toLowerCase()))
        return word.toLowerCase();
      return capital(word);
    })
    .join(" ");

/* ------------------------------------------------------------------- rules */

const YEAR_MS = 31_557_600_000;
/** Fewer people than this with one start date is an ordinary intake. */
const SHARED_START = 5;

const nameOf = (person: TidyPerson) => `${person.firstName} ${person.lastName}`;
const who = (people: TidyPerson[]) =>
  people.map((person) => ({ id: person.id, name: nameOf(person) }));

function jobTitles(people: TidyPerson[]): TidyFinding[] {
  const groups = new Map<string, TidyPerson[]>();
  for (const person of people) {
    const key = titleKey(person.jobTitle);
    if (key) groups.set(key, [...(groups.get(key) ?? []), person]);
  }
  return [...groups].flatMap(([key, group]) => {
    const spellings = new Map<string, number>();
    for (const { jobTitle } of group) {
      spellings.set(jobTitle, (spellings.get(jobTitle) ?? 0) + 1);
    }
    if (spellings.size < 2) return [];
    /* The most common. Between two as common, the one that is not all one case. */
    const ranked = [...spellings].sort(
      ([a, timesA], [b, timesB]) =>
        timesB - timesA ||
        Number(shouted(a) || whispered(a)) -
          Number(shouted(b) || whispered(b)) ||
        a.localeCompare(b),
    );
    const chosen = spaced(ranked[0]![0]);
    const wrong = group.filter((person) => person.jobTitle !== chosen);
    return [
      {
        key: keyOf(
          "job_title",
          hash(key),
          [...spellings.keys()].sort().join("|"),
        ),
        kind: "job_title" as const,
        people: who(wrong),
        found: ranked.map(([title]) => title),
        suggestion: chosen,
        byHand: null,
        changes: wrong.map((person) => ({
          employeeId: person.id,
          patch: { jobTitle: chosen },
        })),
      },
    ];
  });
}

function onePerson(person: TidyPerson, now: Date): TidyFinding[] {
  const findings: TidyFinding[] = [];
  const add = (
    kind: TidyKind,
    found: string[],
    suggestion: string | null,
    patch: TidyPatch | null,
    byHand: TidyFinding["byHand"] = null,
  ) =>
    findings.push({
      key: keyOf(kind, person.id, found.join("|")),
      kind,
      people: who([person]),
      found,
      suggestion,
      byHand,
      changes: patch ? [{ employeeId: person.id, patch }] : [],
    });

  if (person.dateOfBirth) {
    const born = new Date(`${person.dateOfBirth}T00:00:00.000Z`);
    const age = (now.getTime() - born.getTime()) / YEAR_MS;
    /* The two ages the form refuses. */
    if (!(age >= 15 && age <= 80)) {
      add("birth_year", [person.dateOfBirth], null, null, "dateOfBirth");
    }
  }

  const middle = person.middleName?.trim() ? person.middleName : null;
  const repeated =
    same(middle, person.firstName) || same(middle, person.lastName);
  if (middle && repeated)
    add("middle_name", [middle], null, { middleName: "" });

  const names = {
    firstName: person.firstName,
    ...(middle && !repeated ? { middleName: middle } : {}),
    lastName: person.lastName,
  };
  const recased = Object.fromEntries(
    Object.entries(names)
      .filter(([, name]) => shouted(name) || whispered(name))
      .map(([field, name]) => [field, tidyName(name)]),
  );
  if (Object.keys(recased).length > 0) {
    add(
      "name_capitals",
      [Object.values(names).join(" ")],
      Object.values({ ...names, ...recased }).join(" "),
      recased,
    );
  }

  const copied =
    same(person.personalEmail, person.email) ||
    same(person.personalEmail, person.workEmail);
  if (person.personalEmail && copied) {
    add("same_email", [person.personalEmail], null, { personalEmail: null });
  }
  const addresses = {
    ...(person.email ? { email: person.email } : {}),
    ...(person.workEmail ? { workEmail: person.workEmail } : {}),
    ...(person.personalEmail && !copied
      ? { personalEmail: person.personalEmail }
      : {}),
  };
  const lower = Object.fromEntries(
    Object.entries(addresses)
      .filter(([, address]) => address !== address.toLowerCase())
      .map(([field, address]) => [field, address.trim().toLowerCase()]),
  );
  if (Object.keys(lower).length > 0) {
    const fields = Object.keys(lower) as (keyof typeof addresses)[];
    add(
      "email_capitals",
      [...new Set(fields.map((field) => addresses[field]!))],
      [...new Set(Object.values(lower))].join(", "),
      lower,
    );
  }

  if (person.addressLine && shouted(person.addressLine)) {
    const tidied = tidyAddress(person.addressLine);
    if (tidied !== person.addressLine) {
      add("address_capitals", [person.addressLine], tidied, {
        addressLine: tidied,
      });
    }
  }
  return findings;
}

function startDates(people: TidyPerson[]): TidyFinding[] {
  const groups = new Map<string, TidyPerson[]>();
  for (const person of people) {
    groups.set(person.startDate, [
      ...(groups.get(person.startDate) ?? []),
      person,
    ]);
  }
  /* In a big company five people start on one day every month, so a tenth of the staff. */
  const many = Math.max(SHARED_START, Math.ceil(people.length / 10));
  return [...groups]
    .filter(([, group]) => group.length >= many)
    .map(([date, group]) => ({
      key: `start_date:${date}`,
      kind: "start_date" as const,
      people: who(group),
      found: [date],
      suggestion: null,
      byHand: "startDate" as const,
      changes: [],
    }));
}

/** Everything found, what has to be put right by hand first, then what one press corrects. */
export function tidyFindings(people: TidyPerson[], now: Date): TidyFinding[] {
  const each = people.flatMap((person) => onePerson(person, now));
  return [
    ...each.filter((finding) => finding.byHand),
    ...startDates(people),
    ...jobTitles(people),
    ...each.filter((finding) => !finding.byHand),
  ];
}
