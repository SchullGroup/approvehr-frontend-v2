import type { Metadata } from "next";
import { Directory } from "./directory";

export const metadata: Metadata = {
  title: "Employees",
  description: "Everyone on the payroll, and the state of their record.",
};

/**
 * `?q=` is read here, server-side, and handed down as a prop: it is what lets
 * the header search's "nobody matches by name, see everyone" land on a list
 * already carrying what was typed.
 */
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  const single = Array.isArray(q) ? q[0] : q;
  return (
    <Directory {...(single?.trim() ? { initialQuery: single.trim() } : {})} />
  );
}
