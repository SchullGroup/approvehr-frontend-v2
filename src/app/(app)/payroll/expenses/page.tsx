import type { Metadata } from "next";
import { ExpensesScreen } from "./expenses-screen";

export const metadata: Metadata = {
  title: "Expenses",
  description: "Claims, approvals, and what you still owe staff.",
};

/** `?view=types` is the list of what can be claimed, so Back returns from it. */
export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  return <ExpensesScreen view={view === "types" ? "types" : "claims"} />;
}
