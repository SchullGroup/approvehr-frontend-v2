import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/** The demo's half: its own copy of the rules, over the records in this browser. */

vi.mock("@/lib/store/session", () => ({
  useSession: () => ({ isConnected: false, isLoading: false }),
  useOrgTimezone: () => "Africa/Lagos",
}));

const { useEmployeeStore } = await import("@/lib/store/employees");
const { useTidyRecords } = await import("@/lib/store/tidy");

describe("Tidy records in the demo", () => {
  it("finds a mistake, corrects it, and keeps one that was left off the list", async () => {
    const { result } = renderHook(() => ({
      people: useEmployeeStore(),
      tidy: useTidyRecords(),
    }));
    const [first, second] = result.current.people.directory;
    act(() => {
      result.current.people.update(first!.id, {
        middleName: first!.firstName,
      });
      result.current.people.update(second!.id, {
        middleName: second!.firstName,
      });
    });
    const middle = (id: string) =>
      result.current.tidy.findings.find(
        (one) => one.kind === "middle_name" && one.people[0]?.id === id,
      );

    await act(() => result.current.tidy.accept(middle(first!.id)!.key));
    expect(result.current.people.get(first!.id)?.middleName).toBe("");
    expect(middle(first!.id)).toBeUndefined();

    const left = middle(second!.id)!.key;
    await act(() => result.current.tidy.leave(left));
    expect(middle(second!.id)).toBeUndefined();
    await act(() => result.current.tidy.leave(left, false));
    expect(middle(second!.id)).toBeDefined();
  });
});
