import type { Metadata } from "next";
import { RetentionScreen } from "./retention-screen";

export const metadata: Metadata = {
  title: "How long candidates are kept",
  description:
    "When rejected and withdrawn candidates are deleted, and what is never deleted.",
};

export default function RetentionPage() {
  return <RetentionScreen />;
}
