import type { Metadata } from "next";
import { ExpensesScreen } from "./expenses-screen";
import { EXPENSE_TABS } from "./tabs";

export const metadata: Metadata = {
  title: "Expenses",
  description: "Claims, approvals, and what you still owe staff.",
};

/** `?view=types` is the old address of the list of what can be claimed. */
export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string | string[];
    view?: string | string[];
  }>;
}) {
  const { tab, view } = await searchParams;
  const asked =
    view === "types" ? "types" : EXPENSE_TABS.find((one) => one === tab);
  return <ExpensesScreen asked={asked ?? null} />;
}
