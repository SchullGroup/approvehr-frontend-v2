import type { Metadata } from "next";
import { OffersScreen } from "./offers-screen";

export const metadata: Metadata = {
  title: "Offers",
  description: "Offers to candidates, and where each one stands.",
};

/** `/hiring/offers`. The other half of the page is at `/hiring/hired`. */
export default function OffersPage() {
  return <OffersScreen />;
}
