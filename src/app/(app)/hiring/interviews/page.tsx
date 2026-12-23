import type { Metadata } from "next";
import { InterviewsScreen } from "./interviews-screen";

export const metadata: Metadata = {
  title: "Interviews",
  description: "What is booked, what needs finishing and what is over.",
};

/** `/hiring/interviews`: every interview, or only their own for somebody outside hiring. */
export default function InterviewsPage() {
  return <InterviewsScreen />;
}
