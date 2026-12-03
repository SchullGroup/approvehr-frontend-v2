import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PERFORMANCE_NOTICE_LABELS,
  performanceNoticeLabel,
} from "@/lib/performance/notice-labels";
import { backendFile } from "../scripts/backend-source";

/**
 * Settings, Notifications names each Performance notice in plain words.
 *
 * The API writes a rule for each kind of notice (`NOTICES` in its `performance/notices.ts`), keyed by an event
 * name with no description. The screen used to prettify the key, which read as a developer's: "Performance
 * objective to agree". This pins the plain names, and (where a backend is checked out beside this repo) that
 * every event the API writes a rule for has one, so a notice added there is not listed here by its key.
 */

describe("the plain names of Performance's notices", () => {
  it("names a known event and returns null for an unknown one", () => {
    expect(performanceNoticeLabel("performance.objective.to_agree")).toBe(
      "Objective sent to be agreed",
    );
    expect(performanceNoticeLabel("review.finalised")).toBe(
      "Rating made final",
    );
    expect(performanceNoticeLabel("leave.requested")).toBeNull();
  });

  it("names the four notices about sending an appraisal to the person it is about", () => {
    expect(performanceNoticeLabel("performance.round.sent")).toBe(
      "Appraisal sent to the employee",
    );
    expect(performanceNoticeLabel("performance.round.returned")).toBe(
      "Employee replied",
    );
    expect(performanceNoticeLabel("performance.round.forwarded")).toBe(
      "Reply forwarded to the manager",
    );
    expect(performanceNoticeLabel("performance.round.closed")).toBe(
      "Request closed",
    );
  });

  it("uses one word per idea: no round, KPI, goal or measure, and no 'mark' for a score", () => {
    for (const label of Object.values(PERFORMANCE_NOTICE_LABELS)) {
      expect(label).not.toMatch(
        /\bround\b|\bKPI\b|\bgoal\b|\bmeasure\b|\bmark\b/i,
      );
    }
  });

  it("has no two events with the same name", () => {
    const labels = Object.values(PERFORMANCE_NOTICE_LABELS);
    expect(new Set(labels).size).toBe(labels.length);
  });

  const notices = backendFile("src/modules/performance/notices.ts");
  it.skipIf(notices === null)(
    "has a name for every event the API writes a rule for",
    () => {
      const source = readFileSync(notices as string, "utf8");
      const events = [...source.matchAll(/^ {4}event: "([a-z_.]+)",$/gm)].map(
        (match) => match[1] ?? "",
      );
      expect(events.length).toBeGreaterThan(20);
      expect(
        events.filter((event) => performanceNoticeLabel(event) === null),
      ).toEqual([]);
    },
  );
});
