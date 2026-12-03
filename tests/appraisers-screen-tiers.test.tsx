import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Who appraises whom: whether the tiers are reachable without turning on several appraisers per person.
 *
 * Splitting a score across tiers and having several appraisers weighted per person decide different things, so a
 * company that splits a score reaches the tiers whatever the older switch says. A company that splits nothing
 * sees exactly what it always saw, and a server that has no tiers changes nothing at all.
 */

type Features = {
  loading: boolean;
  appraisals: boolean;
  multiAppraiser: boolean;
};
let features: Features = {
  loading: false,
  appraisals: true,
  multiAppraiser: false,
};
let anySplit: boolean | null = true;
let canSeeCompany = true;
let canChange = true;

vi.mock("@/lib/store/features", () => ({
  useFeatures: () => features,
}));
vi.mock("@/lib/permissions", () => ({
  useCan: (permission: string) =>
    permission === "EDIT_RECORDS" ? canSeeCompany : canChange,
}));
vi.mock("@/lib/store/appraiser-tiers", () => ({
  useTierSplits: () => ({ anySplit }),
}));
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/portal/feature-off-line", () => ({
  FeatureOffLine: () => null,
}));
vi.mock("@/components/performance/appraiser-tiers-view", () => ({
  TiersOnlyPage: () => <p>The tiers page</p>,
}));
vi.mock("@/app/(app)/performance/appraiser-map", () => ({
  AppraiserMapTab: () => <p>The weights map</p>,
}));

import { AppraisersScreen } from "@/app/(app)/performance/appraisers/appraisers-screen";

beforeEach(() => {
  features = { loading: false, appraisals: true, multiAppraiser: false };
  anySplit = true;
  canSeeCompany = true;
  canChange = true;
});

describe("without several appraisers per person", () => {
  it("reaches the tiers when a section splits its score", () => {
    render(<AppraisersScreen />);
    expect(screen.getByText("The tiers page")).toBeInTheDocument();
    expect(screen.queryByText("One appraiser per person, today")).toBeNull();
    expect(screen.queryByText("The weights map")).toBeNull();
  });

  it("is exactly what it always was when nothing is split", () => {
    anySplit = false;
    render(<AppraisersScreen />);
    expect(
      screen.getByText("One appraiser per person, today"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This company has not turned on more than one appraiser per person, so there is nothing to map or weight.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Turn on more than one appraiser" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("The tiers page")).toBeNull();
  });

  it("is what it always was while the splits are not known, and on a server that has none", () => {
    anySplit = null;
    render(<AppraisersScreen />);
    expect(
      screen.getByText("One appraiser per person, today"),
    ).toBeInTheDocument();
    expect(screen.queryByText("The tiers page")).toBeNull();
  });
});

describe("with several appraisers per person", () => {
  it("shows the map, which hands a period that uses tiers to the tiers", () => {
    features = { ...features, multiAppraiser: true };
    render(<AppraisersScreen />);
    expect(screen.getByText("The weights map")).toBeInTheDocument();
    expect(screen.queryByText("The tiers page")).toBeNull();
  });
});

describe("what it never shows", () => {
  it("shows nothing about tiers to somebody who may not see the company, whatever is split", () => {
    canSeeCompany = false;
    render(<AppraisersScreen />);
    expect(screen.getByText("Not available to you")).toBeInTheDocument();
    expect(screen.queryByText("The tiers page")).toBeNull();
  });

  it("says appraisals are switched off before it says anything about tiers", () => {
    features = { ...features, appraisals: false };
    render(<AppraisersScreen />);
    expect(screen.getByText("Appraisals are switched off")).toBeInTheDocument();
    expect(screen.queryByText("The tiers page")).toBeNull();
  });
});
