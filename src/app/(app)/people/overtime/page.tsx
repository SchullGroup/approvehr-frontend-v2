import type { Metadata } from "next";
import { OvertimeScreen } from "./overtime-screen";

export const metadata: Metadata = {
  title: "Overtime",
  description:
    "Extra hours, what they come to, and what is still waiting for approval.",
};

/** `?period=2026-12` opens on that month, which is where a notice leads. */
export default async function OvertimePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string | string[] }>;
}) {
  const { period } = await searchParams;
  return (
    <OvertimeScreen
      startWith={
        typeof period === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
          ? period
          : null
      }
    />
  );
}
