import type {
  ApiTierMap,
  ApiTierMapRow,
  ApiTierSplits,
} from "@/lib/api/appraiser-tiers";

/**
 * One period's tiers and the company's splits, as the screens read them. Shared by the tests so none of them
 * writes the shape out by hand.
 */

export const IDS = {
  cycle: "11111111-1111-4111-8111-111111111111",
  behaviour: "22222222-2222-4222-8222-222222222222",
  core: "33333333-3333-4333-8333-333333333333",
  selfOnly: "44444444-4444-4444-8444-444444444444",
  ada: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  bo: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  vee: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  lead: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  boss: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  gus: "ffffffff-ffff-4fff-8fff-ffffffffffff",
};

export const THIRTY_THIRTY_FORTY = {
  MANAGER: 3000,
  TEAM_LEAD: 3000,
  MANAGEMENT: 4000,
};

export const splitsView = (
  over: Partial<ApiTierSplits> = {},
): ApiTierSplits => ({
  editable: true,
  tiers: [
    { tier: "MANAGER", label: "Manager", help: "Their recorded manager." },
    { tier: "TEAM_LEAD", label: "Team lead", help: "The lead of a team." },
    {
      tier: "MANAGEMENT",
      label: "Management",
      help: "Their manager's manager.",
    },
  ],
  sections: [
    {
      sectionId: IDS.behaviour,
      name: "Behavioural competency",
      order: 1,
      askedOfManager: true,
      split: THIRTY_THIRTY_FORTY,
    },
    {
      sectionId: IDS.core,
      name: "Core competency",
      order: 0,
      askedOfManager: true,
      split: null,
    },
    {
      sectionId: IDS.selfOnly,
      name: "Self only",
      order: 2,
      askedOfManager: false,
      split: null,
    },
  ],
  ...over,
});

export const WARNING_BO =
  "Bo Test has nobody in the Team lead tier. Their team, Quiet, has no lead recorded. Its share of their score is spread over the tiers that do answer.";

const person = (
  id: string,
  name: string,
  from: "REPORTING_LINE" | "TEAM" | "CHOSEN" = "REPORTING_LINE",
) => ({
  appraiserId: id,
  name,
  jobTitle: "Analyst",
  from,
  stored: true,
  reviewId: null,
  submitted: false,
  unavailable: false,
});

export const adaRow = (): ApiTierMapRow => ({
  employeeId: IDS.ada,
  employeeName: "Ada Test",
  jobTitle: "Analyst",
  departmentId: null,
  departmentName: "Engineering",
  setOneByOne: false,
  warnings: [],
  tiers: [
    {
      tier: "MANAGER",
      label: "Manager",
      chosen: false,
      empty: false,
      people: [person(IDS.vee, "Vee Test")],
    },
    {
      tier: "TEAM_LEAD",
      label: "Team lead",
      chosen: false,
      empty: false,
      people: [person(IDS.lead, "Lead Test", "TEAM")],
    },
    {
      tier: "MANAGEMENT",
      label: "Management",
      chosen: false,
      empty: false,
      people: [person(IDS.boss, "Boss Test")],
    },
  ],
});

export const boRow = (): ApiTierMapRow => ({
  employeeId: IDS.bo,
  employeeName: "Bo Test",
  jobTitle: "Analyst",
  departmentId: null,
  departmentName: null,
  setOneByOne: false,
  warnings: [{ tier: "TEAM_LEAD", message: WARNING_BO }],
  tiers: [
    {
      tier: "MANAGER",
      label: "Manager",
      chosen: false,
      empty: false,
      people: [person(IDS.vee, "Vee Test")],
    },
    {
      tier: "TEAM_LEAD",
      label: "Team lead",
      chosen: false,
      empty: true,
      people: [],
    },
    {
      tier: "MANAGEMENT",
      label: "Management",
      chosen: true,
      empty: false,
      people: [person(IDS.boss, "Boss Test", "CHOSEN")],
    },
  ],
});

export const SUMMARY =
  "Bo Test has nobody in a tier. A tier with nobody in it, or nobody who has answered, counts for nothing and its share is spread over the tiers that do answer. This never stops the period from starting.";

export const NOTE =
  "A rating recorded directly on a subsection is one rating for the person, so where several appraisers rate it the last to send replaces the others and the tiers do not split it. A subsection worked out from its questions is split through them.";

export const mapView = (over: Partial<ApiTierMap> = {}): ApiTierMap => ({
  cycleId: IDS.cycle,
  cycleName: "H2 2026",
  stage: "DRAFT",
  started: false,
  editable: true,
  inUse: true,
  used: ["MANAGER", "TEAM_LEAD", "MANAGEMENT"],
  tiers: [
    { tier: "MANAGER", label: "Manager", help: null, used: true },
    { tier: "TEAM_LEAD", label: "Team lead", help: null, used: true },
    { tier: "MANAGEMENT", label: "Management", help: null, used: true },
  ],
  splits: [
    {
      sectionId: IDS.behaviour,
      name: "Behavioural competency",
      split: THIRTY_THIRTY_FORTY,
    },
  ],
  questionSplits: 0,
  rows: [adaRow(), boRow()],
  counts: {
    people: 2,
    withWarnings: 1,
    empty: { MANAGER: 0, TEAM_LEAD: 1, MANAGEMENT: 0 },
  },
  summary: SUMMARY,
  notes: [NOTE],
  sentence: null,
  ...over,
});

/** The wire form of `mapView`, which is the same shape. */
export const wireMap = (
  over: Record<string, unknown> = {},
): Record<string, unknown> => ({
  ...mapView(),
  ...over,
});
