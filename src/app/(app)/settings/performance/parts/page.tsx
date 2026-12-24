import type { Metadata } from "next";
import { PartsPage } from "../parts-page";

export const metadata: Metadata = {
  title: "Parts of the score",
  description:
    "What an appraisal score is made of, and how much each part counts for.",
};

export default function PartsOfTheScorePage() {
  return <PartsPage />;
}
