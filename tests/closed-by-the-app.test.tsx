import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { clockedOutAt, type ApiRosterRow } from "@/lib/api/attendance";

/**
 * A day nobody clocked out of, on the team's day and in the sentence on a clock.
 *
 * The app closes it at the end of the shift, so every one said 17:00.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/people/attendance",
  useRouter: () => ({ push: vi.fn() }),
}));

const { DayPeople } = await import("@/app/(app)/people/attendance/day-people");

const row = (over: Partial<ApiRosterRow>): ApiRosterRow => ({
  employeeId: "e1",
  employeeName: "Ada Obi",
  jobTitle: "Analyst",
  status: "PRESENT",
  clockIn: "08:05",
  clockOut: "17:00",
  lateByMinutes: 0,
  earlyByMinutes: 0,
  workLocation: null,
  leave: null,
  anomaly: null,
  correctionNote: null,
  ...over,
});

const show = (rows: ApiRosterRow[]) =>
  render(
    <DayPeople
      rows={rows}
      date="2026-12-04"
      now={null}
      policy={null}
      rota={
        {
          onRota: new Set<string>(),
          rosteredDays: new Map<string, number>(),
          shiftOn: () => null,
          loading: false,
        } as unknown as Parameters<typeof DayPeople>[0]["rota"]
      }
      search=""
      actionsFor={() => []}
    />,
  );

describe("a day the app closed", () => {
  it("is told apart from a real clock-out at the same minute", () => {
    show([
      row({
        clockOutByApp: true,
        correctionNote:
          "Closed automatically — no clock-out was recorded for this day.",
      }),
      row({ employeeId: "e2", employeeName: "Bola Ade" }),
    ]);
    const lines = screen
      .getAllByRole("listitem")
      .map((item) => item.textContent ?? "");
    const ada = lines.find((line) => line.includes("Ada Obi"))!;
    const bola = lines.find((line) => line.includes("Bola Ade"))!;
    expect(ada).toContain("08:05 to 17:00, closed by the app");
    expect(bola).toContain("08:05 to 17:00");
    expect(bola).not.toContain("closed by the app");
    /* Nobody corrected it, so it does not carry the mark of a correction. */
    expect(ada).not.toContain("Corrected");
  });

  it("reads the same way in a sentence", () => {
    expect(clockedOutAt(row({}))).toBe("out at 17:00");
    expect(clockedOutAt(row({ clockOutByApp: true }))).toBe(
      "closed by the app at 17:00",
    );
  });
});
