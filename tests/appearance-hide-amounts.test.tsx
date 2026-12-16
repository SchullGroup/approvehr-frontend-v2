import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { moneyHiddenNow } from "@/components/ui/money-format";

/* The shell needs a router and a session; the option under test needs neither. */
vi.mock("@/components/portal/shell", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PageBody: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

/** See `money-hidden-amounts.test.tsx`: jsdom's own storage has no methods here. */
beforeEach(() => {
  let held: Record<string, string> = {};
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => held[k] ?? null,
      setItem: (k: string, v: string) => {
        held[k] = v;
      },
      removeItem: (k: string) => {
        delete held[k];
      },
      clear: () => {
        held = {};
      },
    },
  });
});

async function mount() {
  const { AppearanceScreen } =
    await import("@/app/(app)/settings/appearance/appearance-screen");
  render(<AppearanceScreen />);
}

describe("Appearance settings: pay figures", () => {
  it("offers Show and Hide, with Show chosen to begin with", async () => {
    await mount();

    expect(screen.getByText("Pay figures", { selector: "h2" })).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: "Show" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(moneyHiddenNow()).toBe(false);
  });

  it("hides amounts when Hide is chosen, and shows them again on Show", async () => {
    await mount();

    fireEvent.click(screen.getByRole("radio", { name: "Hide" }));
    expect(moneyHiddenNow()).toBe(true);
    expect(
      screen.getByRole("radio", { name: "Hide" }).getAttribute("aria-checked"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("radio", { name: "Show" }));
    expect(moneyHiddenNow()).toBe(false);
  });
});
