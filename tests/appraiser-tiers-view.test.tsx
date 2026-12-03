import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiError } from "@/lib/api/client";
import type { ApiTierMap } from "@/lib/api/appraiser-tiers";
import { IDS, mapView } from "./appraiser-tiers-fixtures";

/**
 * One period's tiers with the period picker, and the page that is the whole screen for a company that splits a
 * score but has not turned on several appraisers per person.
 *
 * A period that uses no tiers says why in the server's words and draws no table; a server that has no tiers
 * draws nothing at all, so the screen above can show what it always showed.
 */

let search = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
}));

type Cycle = { id: string; name: string; stage: string; stageLabel: string };
let cycles: Cycle[] = [];
vi.mock("@/lib/store/performance", () => ({
  useAppraisals: () => ({
    cycles,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

const asked = vi.fn<(id: string | null) => void>();
let result: {
  map: ApiTierMap | null;
  loading: boolean;
  error: ApiError | null;
  predates: boolean;
  reload: () => void;
  setTiers: () => Promise<never>;
};
vi.mock("@/lib/store/appraiser-tiers", () => ({
  useAppraiserTiers: (id: string | null) => {
    asked(id);
    return result;
  },
}));
vi.mock("@/components/performance/appraiser-tiers", () => ({
  AppraiserTiers: ({ cycleName }: { cycleName: string }) => (
    <p>The tiers for {cycleName}</p>
  ),
}));

import {
  TiersForPeriod,
  TiersOnlyPage,
} from "@/components/performance/appraiser-tiers-view";

const draft: Cycle = {
  id: IDS.cycle,
  name: "H2 2026",
  stage: "DRAFT",
  stageLabel: "Draft",
};
const done: Cycle = {
  id: "22222222-2222-4222-8222-aaaaaaaaaaaa",
  name: "H1 2026",
  stage: "PUBLISHED",
  stageLabel: "Published",
};

beforeEach(() => {
  vi.clearAllMocks();
  search = "";
  cycles = [done, draft];
  result = {
    map: mapView(),
    loading: false,
    error: null,
    predates: false,
    reload: vi.fn(),
    setTiers: vi.fn(),
  };
});

describe("one period with its picker", () => {
  it("offers every period, and says the stage beside each", () => {
    render(
      <TiersForPeriod
        cycles={cycles}
        cycleId={IDS.cycle}
        onChoose={vi.fn()}
        tiers={result}
      />,
    );
    const options = screen.getAllByRole("option").map((one) => one.textContent);
    expect(options).toHaveLength(2);
    expect(options[0]).toMatch(/^H1 2026, /);
    expect(screen.getByText("The tiers for H2 2026")).toBeInTheDocument();
  });

  it("hands a different period back to whoever owns the choice", async () => {
    const onChoose = vi.fn();
    render(
      <TiersForPeriod
        cycles={cycles}
        cycleId={IDS.cycle}
        onChoose={onChoose}
        tiers={result}
      />,
    );
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Appraisal period" }),
      done.id,
    );
    expect(onChoose).toHaveBeenCalledWith(done.id);
  });

  it("says why a period uses no tiers, in the server's words, and draws no table", () => {
    result.map = mapView({
      inUse: false,
      used: [],
      rows: [],
      summary: null,
      notes: [],
      sentence: "No section splits its score across the tiers of appraiser.",
    });
    render(
      <TiersForPeriod
        cycles={cycles}
        cycleId={IDS.cycle}
        onChoose={vi.fn()}
        tiers={result}
      />,
    );
    expect(
      screen.getByText(
        "No section splits its score across the tiers of appraiser.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/The tiers for/)).toBeNull();
  });

  it("draws nothing under the picker for a server that has no tiers", () => {
    result.map = null;
    result.predates = true;
    render(
      <TiersForPeriod
        cycles={cycles}
        cycleId={IDS.cycle}
        onChoose={vi.fn()}
        tiers={result}
      />,
    );
    expect(screen.queryByText(/The tiers for/)).toBeNull();
  });
});

describe("the page for a company that splits a score", () => {
  it("opens on the period in the address", () => {
    search = `period=${done.id}`;
    render(<TiersOnlyPage />);
    expect(asked).toHaveBeenLastCalledWith(done.id);
    expect(
      screen.getByRole("combobox", { name: "Appraisal period" }),
    ).toHaveValue(done.id);
  });

  it("opens on the latest period that has not been published when none is named", () => {
    render(<TiersOnlyPage />);
    expect(asked).toHaveBeenLastCalledWith(IDS.cycle);
    expect(
      screen.getByRole("combobox", { name: "Appraisal period" }),
    ).toHaveValue(IDS.cycle);
  });

  it("falls back to the first period when every one is published", () => {
    cycles = [done];
    render(<TiersOnlyPage />);
    expect(asked).toHaveBeenLastCalledWith(done.id);
  });

  it("ignores a period in the address that is not one of the company's", () => {
    search = "period=00000000-0000-4000-8000-000000000000";
    render(<TiersOnlyPage />);
    expect(asked).toHaveBeenLastCalledWith(IDS.cycle);
  });

  it("says there is nothing to show before the first period, and asks for no tiers", () => {
    cycles = [];
    render(<TiersOnlyPage />);
    expect(screen.getByText("No appraisal periods yet")).toBeInTheDocument();
    expect(asked).toHaveBeenLastCalledWith(null);
  });

  it("changes period when somebody picks another", async () => {
    render(<TiersOnlyPage />);
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Appraisal period" }),
      done.id,
    );
    await waitFor(() => expect(asked).toHaveBeenLastCalledWith(done.id));
  });
});
