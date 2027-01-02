import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ApiTidyFinding } from "@/lib/api/tidy";
import { tidyFindings, type TidyPerson } from "@/lib/tidy-rules";

/**
 * Tidy records: each old mistake with what it should say, one press to accept it, and "Leave it".
 * A date is never guessed: the row opens the field to correct by hand.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/people/tidy",
  useSearchParams: () => new URLSearchParams(),
}));

const store = vi.hoisted(() => ({
  findings: [] as unknown[],
  error: null as unknown,
  accept: vi.fn(),
  leave: vi.fn(),
}));
vi.mock("@/lib/store/tidy", () => ({
  useTidyRecords: () => ({
    findings: store.findings,
    loading: false,
    error: store.error,
    connected: true,
    reload: vi.fn(),
    accept: store.accept,
    leave: store.leave,
  }),
}));

import { TidyLine } from "@/app/(app)/people/tidy/tidy-line";
import { TidyRecordsScreen } from "@/app/(app)/people/tidy/tidy-records-screen";

const person = (id: string, over: Partial<TidyPerson> = {}): TidyPerson => ({
  id,
  firstName: "Ada",
  lastName: "Obi",
  middleName: null,
  jobTitle: "Officer",
  email: `${id}@example.test`,
  personalEmail: null,
  workEmail: null,
  addressLine: null,
  dateOfBirth: "1990-01-01",
  startDate: `2020-01-${id.padStart(2, "0")}`,
  ...over,
});
const found = (...people: TidyPerson[]): ApiTidyFinding[] =>
  tidyFindings(people, new Date("2026-12-30T00:00:00Z"));

beforeEach(() => {
  store.findings = [];
  store.error = null;
  store.accept.mockReset().mockResolvedValue({ changed: 1, refused: [] });
  store.leave.mockReset().mockResolvedValue(undefined);
});

describe("Tidy records", () => {
  it("shows what it says now and what it should say, and saves it in one press", async () => {
    store.findings = found(person("1", { lastName: "OBI" }));
    render(<TidyRecordsScreen />);
    const row = screen.getByRole("listitem");
    expect(within(row).getByText("Ada OBI", { selector: "dd" })).toBeVisible();
    expect(within(row).getByText("Ada Obi", { selector: "dd" })).toBeVisible();
    await userEvent.click(within(row).getByRole("button", { name: /^Accept/ }));
    expect(store.accept).toHaveBeenCalledWith(
      (store.findings[0] as ApiTidyFinding).key,
    );
  });

  it("opens the field for a year of birth, and guesses nothing", () => {
    store.findings = found(person("1", { dateOfBirth: "1662-03-04" }));
    render(<TidyRecordsScreen />);
    expect(screen.queryByRole("button", { name: /^Accept/ })).toBeNull();
    expect(screen.getByRole("link", { name: /^Correct it/ })).toHaveAttribute(
      "href",
      "/people/1?tab=personal&field=dateOfBirth",
    );
  });

  it("names everybody who shares a start date, each a link to the field", () => {
    store.findings = found(
      ...["1", "2", "3", "4", "5"].map((id) =>
        person(id, { startDate: "2026-10-01" }),
      ),
    );
    render(<TidyRecordsScreen />);
    expect(screen.getByText("5 people have the same start date")).toBeVisible();
    const links = screen.getAllByRole("link", { name: "Ada Obi" });
    expect(links).toHaveLength(5);
    expect(links[0]).toHaveAttribute(
      "href",
      "/people/1?tab=employment&field=startDate",
    );
  });

  it("leaves one for good, and can take that back", async () => {
    store.findings = found(person("1", { middleName: "Ada" }));
    const { key } = store.findings[0] as ApiTidyFinding;
    render(<TidyRecordsScreen />);
    await userEvent.click(screen.getByRole("button", { name: /^Leave it/ }));
    expect(store.leave).toHaveBeenLastCalledWith(key);
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(store.leave).toHaveBeenLastCalledWith(key, false);
  });

  it("says why when it is refused, on the row", async () => {
    store.findings = found(person("1", { lastName: "OBI" }));
    store.accept.mockRejectedValue(
      new ApiError(409, "conflict", "That address is taken."),
    );
    render(<TidyRecordsScreen />);
    await userEvent.click(screen.getByRole("button", { name: /^Accept/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That address is taken.",
    );
  });

  it("does not call a list that did not load tidy", () => {
    store.error = new ApiError(500, "internal", "Something went wrong.");
    render(<TidyRecordsScreen />);
    expect(screen.queryByText("Nothing to tidy")).toBeNull();
  });

  it("says when there is nothing left", () => {
    render(<TidyRecordsScreen />);
    expect(screen.getByText("Nothing to tidy")).toBeVisible();
  });
});

describe("the way there from Incomplete", () => {
  it("counts them, and is not there when there are none", () => {
    const { rerender } = render(<TidyLine />);
    expect(screen.queryByRole("link")).toBeNull();
    store.findings = found(person("1", { lastName: "OBI" }));
    rerender(<TidyLine />);
    expect(screen.getByText("1 old mistake in the records.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Tidy records" })).toHaveAttribute(
      "href",
      "/people/tidy",
    );
  });
});
