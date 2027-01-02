import type { ApiTidyFinding } from "@/lib/api/tidy";
import { formatDay } from "@/lib/time";

const people = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

/** What is wrong, in one line. */
export function whatIsWrong(finding: ApiTidyFinding): string {
  switch (finding.kind) {
    case "birth_year":
      return "Date of birth looks wrong";
    case "start_date":
      return `${people(finding.people.length)} have the same start date`;
    case "job_title":
      return `One job title, written ${String(finding.found.length)} ways`;
    case "name_capitals":
      return "Capitals in the name";
    case "middle_name":
      return "Middle name repeats another name";
    case "same_email":
      return "Work and personal email are the same";
    case "email_capitals":
      return "Capitals in the email address";
    case "address_capitals":
      return "Home address in capitals";
  }
}

/** What the record says now. */
export const saysNow = (finding: ApiTidyFinding): string =>
  finding.byHand
    ? finding.found.map((date) => formatDay(date)).join(", ")
    : finding.found.join(", ");

/** What one press would make it say, or null where it has to be corrected by hand. */
export function wouldSay(finding: ApiTidyFinding): string | null {
  if (finding.suggestion !== null) return finding.suggestion;
  if (finding.kind === "middle_name") return "No middle name";
  if (finding.kind === "same_email") return "No personal email";
  return null;
}

/** The record, with the field to correct already open. */
export const fieldHref = (
  personId: string,
  field: "dateOfBirth" | "startDate",
) =>
  `/people/${personId}?tab=${field === "startDate" ? "employment" : "personal"}&field=${field}`;
