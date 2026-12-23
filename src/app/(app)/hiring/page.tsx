import type { Metadata } from "next";
import { JobsScreen } from "./jobs-screen";

/** `/hiring`: every job, with whoever is waiting for a first look on top. */
export const metadata: Metadata = {
  title: "Jobs",
  description: "Every job you are hiring for.",
};

export default function HiringPage() {
  return <JobsScreen />;
}
