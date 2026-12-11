import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultsHome } from "./results-screen";

export const metadata: Metadata = {
  title: "Results",
  description:
    "How the company came out in an appraisal period: the average score, the average of each part and the average of each department.",
};

export default function PerformanceResultsPage() {
  /* The screen reads `?period=`, which needs a boundary around it. */
  return (
    <Suspense>
      <ResultsHome />
    </Suspense>
  );
}
