import type { Metadata } from "next";
import { Suspense } from "react";
import { KpisScreen } from "./kpis-screen";

export const metadata: Metadata = {
  title: "Objectives",
  description:
    "What people are aiming at, and how far along it is, yours, your team's, or the company's.",
};

/**
 * Whose objectives, which department, the search and the order are all in the
 * address (`?scope=team&department=<id>&q=…`), read by the screen itself so a
 * change does not go back to the server. The To agree tab is `?tab=agree`.
 */
export default function PerformanceKpisPage() {
  return (
    <Suspense>
      <KpisScreen />
    </Suspense>
  );
}
