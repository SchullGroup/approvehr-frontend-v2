/**
 * The Results row of the sidebar: for the people who may see every score, while appraisals are on.
 *
 * The page reads every person's score, so a row that reached somebody who may not see them would
 * open a screen that only says it is not for them, and a row that did not follow the appraisals
 * switch would open one for a company that does no appraisals.
 */
import { describe, expect, it } from "vitest";
import { NAV, NOTHING_ANSWERED_YET, visibleNav } from "@/components/portal/nav";
import type { PermissionKey } from "@/lib/permission-keys";

const hrefs = (
  permissions: ReadonlySet<PermissionKey>,
  features: Record<string, boolean>,
) =>
  visibleNav(NAV, permissions, features, {
    ...NOTHING_ANSWERED_YET,
    hasPeriod: true,
  } as never).flatMap((group) => group.items.map((item) => item.href));

const RESULTS = "/performance/results";

describe("Results in the sidebar", () => {
  it("is there for somebody who may see every record, with appraisals on", () => {
    expect(hrefs(new Set(["EDIT_RECORDS"]), { appraisals: true })).toContain(
      RESULTS,
    );
  });

  it("is not there for somebody who may not, however much else they hold", () => {
    expect(
      hrefs(new Set(["MANAGE_SETTINGS", "VIEW_FAIRNESS"]), {
        appraisals: true,
      }),
    ).not.toContain(RESULTS);
    expect(hrefs(new Set(), { appraisals: true })).not.toContain(RESULTS);
  });

  it("is not there while appraisals are switched off", () => {
    expect(
      hrefs(new Set(["EDIT_RECORDS"]), { appraisals: false }),
    ).not.toContain(RESULTS);
  });
});
