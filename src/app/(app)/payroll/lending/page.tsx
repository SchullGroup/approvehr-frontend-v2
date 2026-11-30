import type { Metadata } from "next";
import { LendingScreen } from "./lending-screen";
import { lendingTabFrom } from "./tabs";

export const metadata: Metadata = {
  title: "Lender loans",
  description:
    "Set up lender loans for the company, review applications during the pilot, and see what each payroll owes each lender.",
};

/** The tab is read here, on the server, and handed down: see `./tabs`. */
export default async function LendingPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const single = Array.isArray(tab) ? tab[0] : tab;
  return <LendingScreen initialTab={lendingTabFrom(single)} />;
}
