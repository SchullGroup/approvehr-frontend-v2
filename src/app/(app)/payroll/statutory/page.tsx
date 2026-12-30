import type { Metadata } from "next";
import { StatutoryScreen } from "./statutory-screen";

export const metadata: Metadata = {
  title: "Statutory filings",
  description: "What is owed, to whom, and by when.",
};

export default function StatutoryPage() {
  return <StatutoryScreen />;
}
