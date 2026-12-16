import type { Metadata } from "next";
import { AppearanceScreen } from "./appearance-screen";

export const metadata: Metadata = {
  title: "Appearance",
  description: "Choose light or dark, and hide pay figures on screen.",
};

export default function AppearanceSettingsPage() {
  return <AppearanceScreen />;
}
