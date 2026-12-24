import type { Metadata } from "next";
import { CompetenciesPage } from "../competencies-page";

export const metadata: Metadata = {
  title: "Competencies",
  description:
    "The competencies an appraisal asks about, under the section each belongs to.",
};

export default function AppraisalCompetenciesPage() {
  return <CompetenciesPage />;
}
