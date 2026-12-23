import type { Metadata } from "next";
import { TemplatesScreen } from "./templates-screen";

export const metadata: Metadata = {
  title: "Hiring stages",
  description: "The stages a new job starts with, and what each stage is for.",
};

export default function PipelinesPage() {
  return <TemplatesScreen />;
}
