import type { Metadata } from "next";
import { AiScreen } from "./ai-screen";

export const metadata: Metadata = {
  title: "AI",
  description:
    "What AI may help with in this company, and what each choice sends.",
};

export default function AiSettingsPage() {
  return <AiScreen />;
}
