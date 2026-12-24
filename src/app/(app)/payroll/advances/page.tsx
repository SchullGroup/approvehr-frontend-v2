import type { Metadata } from "next";
import { AdvancesScreen } from "./advances-screen";
import { PAY_EARLY_TABS } from "./tabs";

export const metadata: Metadata = {
  title: "Pay early",
  description:
    "Draw pay you have already earned before payday, and decide the ones other people have asked for.",
};

export default async function AdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  return (
    <AdvancesScreen asked={PAY_EARLY_TABS.find((one) => one === tab) ?? null} />
  );
}
