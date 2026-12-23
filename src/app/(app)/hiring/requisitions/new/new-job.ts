import { EMPLOYMENT_TYPE_LABEL, type EmploymentType } from "@/lib/api/careers";
import { nairaTyped } from "@/lib/loans/amount-text";
import { formatDay } from "@/lib/time";

/** What the New job form holds, what is still missing from it, and the advert it writes. */
export type JobDraft = {
  title: string;
  departmentId: string;
  location: string;
  employmentType: EmploymentType;
  openings: string;
  payFrom: string;
  payTo: string;
  showPay: boolean;
  about: string;
  mustHave: string;
  niceToHave: string;
  startBy: string;
  hiringManagerId: string;
  templateId: string;
  restricted: boolean;
};

export const EMPTY_JOB: JobDraft = {
  title: "",
  departmentId: "",
  location: "",
  employmentType: "FULL_TIME",
  openings: "1",
  payFrom: "",
  payTo: "",
  showPay: true,
  about: "",
  mustHave: "",
  niceToHave: "",
  startBy: "",
  hiringManagerId: "",
  templateId: "",
  restricted: false,
};

export const TYPES = Object.entries(EMPLOYMENT_TYPE_LABEL) as [
  EmploymentType,
  string,
][];

export const amountOf = (text: string): number => nairaTyped(text);

export const openingsOf = (text: string): number =>
  Math.max(1, Math.trunc(Number(text)) || 1);

export type Missing = Partial<
  Record<
    | "title"
    | "departmentId"
    | "location"
    | "payTo"
    | "about"
    | "hiringManagerId",
    string
  >
>;

/* The shortest title, summary and description the API takes for an advert. Under
   them the job would be saved and its advert refused. */
const TITLE_MIN = 3;
const SUMMARY_MIN = 20;
const DESCRIPTION_MIN = 50;

/**
 * What stops the job being created. Neither a department nor a hiring manager is
 * asked of a company that has none to choose from.
 */
export function missingFrom(
  draft: JobDraft,
  has: { departments: boolean; staff: boolean },
): Missing {
  const from = amountOf(draft.payFrom);
  const to = amountOf(draft.payTo);
  const title = draft.title.trim();
  const short = advertText(draft, "").description.length < DESCRIPTION_MIN;
  return {
    ...(title.length >= TITLE_MIN
      ? {}
      : {
          title: title
            ? "Give the job a longer title."
            : "Give the job a title.",
        }),
    ...(has.departments && !draft.departmentId
      ? { departmentId: "Choose a department." }
      : {}),
    ...(draft.location.trim() ? {} : { location: "Say where the job is." }),
    ...(from > 0 && to > 0 && from > to
      ? { payTo: "This has to be at least the first amount." }
      : {}),
    ...(draft.about.trim() === ""
      ? { about: "Say what the job is." }
      : short
        ? {
            about: `Say a little more, at least ${String(DESCRIPTION_MIN)} characters.`,
          }
        : {}),
    ...(has.staff && !draft.hiringManagerId
      ? { hiringManagerId: "Choose who makes the final decision." }
      : {}),
  };
}

const bullets = (heading: string, text: string): string[] => {
  const lines = text
    .split("\n")
    .map((line) => line.replace(/^\s*[-•*]\s*/, "").trim())
    .filter(Boolean);
  return lines.length > 0
    ? ["", heading, ...lines.map((line) => `- ${line}`)]
    : [];
};

export function advertText(
  draft: JobDraft,
  department: string,
): { summary: string; description: string } {
  const summary = [
    draft.title.trim(),
    department ? `in ${department}` : "",
    draft.location.trim() ? `· ${draft.location.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    summary:
      summary.length < SUMMARY_MIN
        ? `${summary} · ${EMPLOYMENT_TYPE_LABEL[draft.employmentType]} role`
        : summary,
    description: [
      draft.about.trim(),
      ...bullets("What you need:", draft.mustHave),
      ...bullets("Nice to have:", draft.niceToHave),
      ...(draft.startBy
        ? ["", `We would like you to start by ${formatDay(draft.startBy)}.`]
        : []),
    ].join("\n"),
  };
}
