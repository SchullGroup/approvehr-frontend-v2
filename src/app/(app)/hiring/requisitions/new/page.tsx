import type { Metadata } from "next";
import { NewJobScreen } from "./new-job-screen";

export const metadata: Metadata = {
  title: "New job",
  description: "Open a job and write its advert.",
};

/** Who may open a job is known only in the browser, so the screen holds the gate. */
export default function NewJobPage() {
  return <NewJobScreen />;
}
