import { describe, expect, it } from "vitest";
import {
  EMPTY_JOB,
  advertText,
  amountOf,
  missingFrom,
  openingsOf,
  type JobDraft,
} from "@/app/(app)/hiring/requisitions/new/new-job";

/**
 * What a new job needs before it is saved, and the advert written from it.
 *
 * Nothing is asked that the company has no answer to, and nothing is let through that
 * the API would refuse for the advert: by then the job is saved and its advert is not.
 */

const ABOUT = "Runs the monthly payroll and answers staff questions about pay.";
const draft = (over: Partial<JobDraft> = {}): JobDraft => ({
  ...EMPTY_JOB,
  title: "Payroll Analyst",
  departmentId: "dept-1",
  location: "Lagos HQ",
  about: ABOUT,
  hiringManagerId: "emp-1",
  ...over,
});
const everything = { departments: true, staff: true };
const missing = (over: Partial<JobDraft>, has = everything) =>
  missingFrom(draft(over), has);

describe("what is still missing", () => {
  it("is nothing when the job is described, with no pay needed", () => {
    expect(missing({})).toEqual({});
  });

  it("is each thing nobody has answered, in words", () => {
    expect(missingFrom(EMPTY_JOB, everything)).toEqual({
      title: "Give the job a title.",
      departmentId: "Choose a department.",
      location: "Say where the job is.",
      about: "Say what the job is.",
      hiringManagerId: "Choose who makes the final decision.",
    });
  });

  it("does not count spaces as an answer", () => {
    expect(
      Object.keys(missing({ title: "  ", location: " ", about: "\n" })),
    ).toEqual(["title", "location", "about"]);
  });

  it("asks for no department and no manager where the company has none on file", () => {
    expect(
      missing(
        { departmentId: "", hiringManagerId: "" },
        { departments: false, staff: false },
      ),
    ).toEqual({});
  });

  it("says a pay range is the wrong way round, and takes one end alone", () => {
    expect(missing({ payFrom: "900,000", payTo: "650,000" })).toEqual({
      payTo: "This has to be at least the first amount.",
    });
    expect(missing({ payFrom: "650,000", payTo: "650,000" })).toEqual({});
    expect(missing({ payFrom: "900,000" })).toEqual({});
    expect(missing({ payTo: "650,000" })).toEqual({});
  });

  it("asks for enough words to make an advert the API will take", () => {
    expect(missing({ about: "Drives the van." })).toEqual({
      about: "Say a little more, at least 50 characters.",
    });
    /* What they need counts: it is part of the same advert. */
    expect(
      missing({
        about: "Drives the van.",
        mustHave: "A clean driving licence\nTwo years on the road",
      }),
    ).toEqual({});
    expect(missing({ title: "HR" })).toEqual({
      title: "Give the job a longer title.",
    });
  });
});

describe("the advert it writes", () => {
  it("opens with what the job is, then what they need, one to a line", () => {
    const { summary, description } = advertText(
      draft({
        mustHave: "- PAYE and pension\n\n• Excel ",
        niceToHave: "ICAN",
        startBy: "2027-01-04",
      }),
      "Finance",
    );
    expect(summary).toBe("Payroll Analyst in Finance · Lagos HQ");
    expect(description).toBe(
      [
        ABOUT,
        "",
        "What you need:",
        "- PAYE and pension",
        "- Excel",
        "",
        "Nice to have:",
        "- ICAN",
        "",
        "We would like you to start by 4 Jan 2027.",
      ].join("\n"),
    );
  });

  it("leaves out every part nobody filled in", () => {
    expect(advertText(draft(), "")).toEqual({
      summary: "Payroll Analyst · Lagos HQ",
      description: ABOUT,
    });
  });

  it("never writes a summary the API would refuse as too short", () => {
    const { summary } = advertText(
      draft({ title: "Driver", location: "Kano" }),
      "",
    );
    expect(summary).toBe("Driver · Kano · Full time role");
    expect(summary.length).toBeGreaterThanOrEqual(20);
  });
});

describe("the figures", () => {
  it("reads pay with commas or a naira sign, and nothing as nothing", () => {
    expect(amountOf("₦1,200,000")).toBe(1_200_000);
    expect(amountOf("")).toBe(0);
  });

  it("is always a job for at least one whole person", () => {
    expect(["3", "", "0", "-2", "2.7"].map(openingsOf)).toEqual([
      3, 1, 1, 1, 2,
    ]);
  });
});
