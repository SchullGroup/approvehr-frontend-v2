import type {
  GoalRuleMatch,
  WorkTrackerProvider,
} from "@/lib/api/work-trackers";

/**
 * Each tool's own words for the same three ideas, and which rule kinds make
 * sense in it. monday.com items have no parent or tag the API hands over, so
 * a rule there can only name a board; Trello cards have labels but no parent.
 */
export type Terms = {
  /** "project", "space", "board" — what `selectedProjects` holds. */
  unit: string;
  units: string;
  matches: Partial<
    Record<GoalRuleMatch, { label: string; placeholder: string }>
  >;
  /** Whether the tool shares people's emails, so matching can be automatic. */
  emails: boolean;
};

export const TERMS: Record<WorkTrackerProvider, Terms> = {
  JIRA: {
    unit: "project",
    units: "Projects",
    matches: {
      PROJECT: { label: "Project", placeholder: "PAY" },
      EPIC: { label: "Epic", placeholder: "PAY-12" },
      LABEL: { label: "Label", placeholder: "payroll-v2" },
    },
    emails: true,
  },
  ASANA: {
    unit: "project",
    units: "Projects",
    matches: {
      PROJECT: { label: "Project", placeholder: "" },
      EPIC: { label: "Parent task", placeholder: "Parent task ID" },
      LABEL: { label: "Tag", placeholder: "payroll" },
    },
    emails: true,
  },
  CLICKUP: {
    unit: "space",
    units: "Spaces",
    matches: {
      PROJECT: { label: "Space", placeholder: "" },
      EPIC: { label: "Parent task", placeholder: "Parent task ID" },
      LABEL: { label: "Tag", placeholder: "payroll" },
    },
    emails: true,
  },
  MONDAY: {
    unit: "board",
    units: "Boards",
    matches: { PROJECT: { label: "Board", placeholder: "" } },
    emails: true,
  },
  TRELLO: {
    unit: "board",
    units: "Boards",
    matches: {
      PROJECT: { label: "Board", placeholder: "" },
      LABEL: { label: "Label", placeholder: "payroll" },
    },
    emails: false,
  },
};
