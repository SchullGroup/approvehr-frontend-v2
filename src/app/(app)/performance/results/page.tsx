import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultsHome } from "./results-screen";

export const metadata: Metadata = {
  title: "Results",
  description:
    "How an appraisal period came out for the company, each department and each person, and every answer as a spreadsheet.",
};

export default function PerformanceResultsPage() {
  /* The screen reads `?period=`, which needs a boundary around it. */
  return (
    <Suspense>
      <ResultsHome />
    </Suspense>
  );
}
