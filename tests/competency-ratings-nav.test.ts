import { describe, expect, it } from "vitest";
import {
  NAV,
  NOTHING_ANSWERED_YET,
  visibleNav,
  type NavFacts,
} from "@/components/portal/nav";
import type { PermissionKey } from "@/lib/permission-keys";

/**
 * Competency ratings was in everybody's menu at a company that rates nobody on
 * competencies, and opened on a sentence about a setting. It waits until it is on.
 */

const NOBODY = new Set<PermissionKey>([]);
const HR = new Set<PermissionKey>(["EDIT_RECORDS", "MANAGE_SETTINGS"]);

const labels = (
  permissions: ReadonlySet<PermissionKey>,
  facts: NavFacts,
  appraisals = true,
) =>
  visibleNav(NAV, permissions, { appraisals }, facts).flatMap((group) =>
    group.items.map((item) => item.label),
  );

describe("the Competency ratings row", () => {
  it("is there while the company rates competencies", () => {
    const on = { ...NOTHING_ANSWERED_YET, competenciesOff: false };
    expect(labels(NOBODY, on)).toContain("Competency ratings");
  });

  it("is gone for everybody while it does not", () => {
    const off = { ...NOTHING_ANSWERED_YET, competenciesOff: true };
    expect(labels(NOBODY, off)).not.toContain("Competency ratings");
    expect(labels(HR, off)).not.toContain("Competency ratings");
    /* The rest of the module stays. */
    expect(labels(NOBODY, off)).toContain("Objectives");
  });

  it("is gone with appraisals, as it was", () => {
    expect(labels(HR, NOTHING_ANSWERED_YET, false)).not.toContain(
      "Competency ratings",
    );
  });
});
