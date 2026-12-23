import { Suspense } from "react";
import type { Metadata } from "next";
import { ChangesScreen } from "./changes-screen";

export const metadata: Metadata = {
  title: "Promotions and transfers",
  description:
    "Promotions, transfers and pay changes waiting for a decision, and the ones agreed but not yet in effect.",
};

export default function ChangesPage() {
  return (
    /* Required: the screen reads `?change=` with useSearchParams. */
    <Suspense fallback={null}>
      <ChangesScreen />
    </Suspense>
  );
}
