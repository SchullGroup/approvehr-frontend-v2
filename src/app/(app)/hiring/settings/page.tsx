import type { Metadata } from "next";
import { SettingsScreen } from "./settings-screen";

export const metadata: Metadata = {
  title: "Hiring settings",
  description:
    "Your careers page, the stages of a job, and what candidates are sent.",
};

/** `/hiring/settings`: every hiring setting, with what it is set to now. */
export default function HiringSettingsPage() {
  return <SettingsScreen />;
}
