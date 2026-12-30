import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Addresses Recruitment used to have still work, and a narrowed link stays narrowed.
 *
 * They are in emails, bookmarks and the bell: a link to one advert's new applicants
 * that opened everybody would be a wrong answer, not a redirect.
 */

const redirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (to: string) => redirect(to),
}));
vi.mock("@/app/(app)/hiring/postings/[id]/posting-screen", () => ({
  PostingScreen: (props: object) => (
    <output aria-label="advert">{JSON.stringify(props)}</output>
  ),
}));
vi.mock("@/app/(app)/hiring/candidates/candidates-screen", () => ({
  CandidatesScreen: (props: object) => (
    <output aria-label="candidates">{JSON.stringify(props)}</output>
  ),
}));

const { default: Applications } =
  await import("@/app/(app)/hiring/postings/applications/page");
const { default: Postings } = await import("@/app/(app)/hiring/postings/page");
const { default: Posting } =
  await import("@/app/(app)/hiring/postings/[id]/page");
const { default: Candidates } =
  await import("@/app/(app)/hiring/candidates/page");

type Asked = Record<string, string | string[] | undefined>;
const props = (label: string): unknown =>
  JSON.parse(screen.getByRole("status", { name: label }).textContent ?? "");

beforeEach(() => redirect.mockReset());

describe("the old list of applications", () => {
  it.each<[Asked, string]>([
    [{}, "/hiring/candidates"],
    [{ posting: "post-1" }, "/hiring/candidates?posting=post-1"],
    [
      { posting: "post-1", status: "SCREENED_IN" },
      "/hiring/candidates?posting=post-1&status=SCREENED_IN",
    ],
    [{ status: ["ALL", "RECEIVED"] }, "/hiring/candidates?status=ALL"],
    /* Nothing else is carried along, and what is, is escaped. */
    [
      { posting: "a&status=ALL", next: "https://elsewhere.example" },
      "/hiring/candidates?posting=a%26status%3DALL",
    ],
  ])("with %j opens %s", async (asked, to) => {
    await Applications({ searchParams: Promise.resolve(asked) });
    expect(redirect).toHaveBeenCalledExactlyOnceWith(to);
  });

  it("arrives narrowed: the page reads both off the address", async () => {
    render(
      await Candidates({
        searchParams: Promise.resolve({
          posting: "post-1",
          status: ["ALL", "RECEIVED"],
        }),
      }),
    );
    expect(props("candidates")).toEqual({ posting: "post-1", status: "ALL" });
  });
});

describe("the old list of adverts", () => {
  it("opens the jobs", () => {
    Postings();
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/hiring");
  });
});

describe("one advert's old address", () => {
  it.each([
    ["form", "form"],
    ["screening", "screening"],
    [["screening", "form"], "screening"],
    ["applicants", null],
    [undefined, null],
  ])("with tab %j opens the part %j", async (tab, part) => {
    render(
      await Posting({
        params: Promise.resolve({ id: "post-1" }),
        searchParams: Promise.resolve(tab === undefined ? {} : { tab }),
      }),
    );
    expect(props("advert")).toEqual({ id: "post-1", initialPart: part });
  });
});
