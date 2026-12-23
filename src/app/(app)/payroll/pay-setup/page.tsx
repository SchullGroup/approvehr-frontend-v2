import type { Metadata } from "next";
import { PaySetupScreen } from "./pay-setup-screen";
import { paySetupViewFrom } from "./tabs";

export const metadata: Metadata = {
  title: "Pay setup",
  description:
    "What people are paid and what comes off it: salary, allowances, tax, pension, deductions and benefits.",
};

/**
 * Which part is open is read here, on the server, and handed down as a prop, so
 * a link to one opens it and Back leaves it.
 */
export default async function PaySetupPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const single = Array.isArray(tab) ? tab[0] : tab;
  return <PaySetupScreen view={paySetupViewFrom(single)} />;
}
