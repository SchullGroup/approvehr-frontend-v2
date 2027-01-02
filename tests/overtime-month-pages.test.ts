import { beforeEach, describe, expect, it, vi } from "vitest";

/** The API gives a hundred rows at a time; a month is read to its end. */

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  request,
}));

const { overtimeApi } = await import("@/lib/api/overtime");

const wire = (n: number) => ({
  id: `o-${String(n)}`,
  employeeId: "e",
  onDate: "2026-12-14T00:00:00.000Z",
  minutes: 60,
  kind: "WEEKDAY",
  rate: "1.5",
  hourlyRate: "1000.00",
  amount: "1500.00",
  status: "PENDING",
  declinedReason: null,
  payslipId: null,
  employee: { employeeNo: "1", firstName: "Ada", lastName: "Obi" },
  enteredBy: null,
  source: "CLOCK",
});

let have = 0;
beforeEach(() => {
  request.mockReset();
  request.mockImplementation(
    (path: string, options: { query?: { skip: number; take: number } }) =>
      path === "/overtime/approve"
        ? Promise.resolve({ approved: 1, refused: [] })
        : Promise.resolve({
            rows: Array.from(
              {
                length: Math.max(
                  0,
                  Math.min(options.query!.take, have - options.query!.skip),
                ),
              },
              (_, n) => wire(options.query!.skip + n),
            ),
            total: have,
            awaitingApproval: { count: have, minutes: 0, amount: "0.00" },
          }),
  );
});

describe("a month of overtime", () => {
  it.each([
    [0, 1],
    [100, 1],
    [101, 2],
    [946, 10],
  ])("reads all %i rows in %i requests", async (rows, calls) => {
    have = rows;
    const month = await overtimeApi.month({ from: "2026-12-01" });
    expect(month.rows).toHaveLength(rows);
    expect(new Set(month.rows.map((row) => row.id)).size).toBe(rows);
    expect(month.total).toBe(rows);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  it("carries what was typed on a payroll once, apart from the rows, and none from an older API", async () => {
    have = 101;
    expect((await overtimeApi.month({ from: "2026-12-01" })).onPayroll).toEqual(
      [],
    );
    const read = request.getMockImplementation()!;
    request.mockImplementation(
      async (path: string, options: { query: { skip: number } }) => ({
        ...((await read(path, options)) as object),
        onPayroll:
          options.query.skip === 0
            ? [
                {
                  run: { id: "run-dec", period: "2026-12" },
                  employeeId: "e",
                  employee: { firstName: "Ada", lastName: "Obi" },
                  minutes: 60,
                  kind: "WEEKDAY",
                  amountKobo: 150_000,
                },
              ]
            : [],
      }),
    );
    const month = await overtimeApi.month({ from: "2026-12-01" });
    expect(month.onPayroll).toMatchObject([
      { name: "Ada Obi", amountKobo: 150_000 },
    ]);
    expect(month.rows).toHaveLength(101);
  });

  it("is approved five hundred at a time, which is the most the API takes", async () => {
    const ids = Array.from({ length: 1_001 }, (_, n) => String(n));
    const result = await overtimeApi.approveMany(ids);
    expect(
      request.mock.calls.map(
        ([, options]) =>
          (options as { body: { ids: string[] } }).body.ids.length,
      ),
    ).toEqual([500, 500, 1]);
    expect(result.approved).toBe(3);
  });
});
