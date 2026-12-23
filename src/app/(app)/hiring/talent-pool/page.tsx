import type { Metadata } from "next";
import { TalentPoolScreen } from "./talent-pool-screen";

export const metadata: Metadata = {
  title: "Talent pool",
  description: "Candidates kept in mind for another job.",
};

export default function TalentPoolPage() {
  return <TalentPoolScreen />;
}
