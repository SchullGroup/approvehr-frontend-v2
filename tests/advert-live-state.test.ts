import { describe, expect, it } from "vitest";
import { liveOf } from "@/lib/api/careers";
import { toRoleRow } from "@/lib/api/hiring";

/**
 * One live state for an advert (UAT 23 Nov, U90 / PERF-10).
 *
 * "Senior Backend Engineer" closed on 20 Nov and the hiring screens still said
 * "Live", beside their own "Live adverts 0": a published advert past its
 * closing date is still `PUBLISHED`. The API now says it once (`liveState`,
 * `liveLabel`), and every screen reads it through `liveOf`. An API that
 * predates it is read the same way from `status` and `acceptingApplications`.
 */

const advert = (over: Record<string, unknown> = {}) => ({
  id: "post-1",
  slug: "senior-backend-engineer",
  title: "Senior Backend Engineer",
  summary: "Build the API.",
  description: "Builds and runs the API.",
  location: "Lagos",
  employmentType: "FULL_TIME",
  showSalary: false,
  salaryMinKobo: null,
  salaryMaxKobo: null,
  status: "PUBLISHED",
  publishedAt: "2026-10-01T09:00:00.000Z",
  closesOn: "2026-11-20",
  acceptingApplications: false,
  liveState: "CLOSED",
  liveLabel: "Closed on 20 Nov 2026",
  requisitionId: null,
  requisitionReference: null,
  requisitionStatus: null,
  applicationCount: 0,
  publicPath: "/schulltech/senior-backend-engineer",
  createdAt: "2026-10-01T09:00:00.000Z",
  ...over,
});

describe("liveOf", () => {
  it("takes the API's state and words when it sends them", () => {
    expect(
      liveOf({
        status: "PUBLISHED",
        liveState: "CLOSED",
        liveLabel: "Closed on 20 Nov 2026",
      }),
    ).toEqual({ state: "CLOSED", label: "Closed on 20 Nov 2026" });
  });

  it("reads an older API from the status and whether it takes applications", () => {
    expect(
      liveOf({ status: "PUBLISHED", acceptingApplications: true }),
    ).toEqual({ state: "LIVE", label: "Live" });
    expect(
      liveOf({ status: "PUBLISHED", acceptingApplications: false }),
    ).toEqual({ state: "CLOSED", label: "Closed" });
    expect(liveOf({ status: "DRAFT" })).toEqual({
      state: "DRAFT",
      label: "Draft",
    });
    expect(liveOf({ status: "CLOSED" })).toEqual({
      state: "CLOSED",
      label: "Closed",
    });
  });
});

describe("the hiring overview's rows", () => {
  it("say Closed for a published advert past its closing date, and are not live", () => {
    const row = toRoleRow(advert() as never);
    expect(row.statusLabel).toBe("Closed on 20 Nov 2026");
    expect(row.liveState).toBe("CLOSED");
    expect(row.live).toBe(false);
  });
});
