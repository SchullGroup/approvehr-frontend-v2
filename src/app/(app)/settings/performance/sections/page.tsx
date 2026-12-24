import type { Metadata } from "next";
import { SectionsPage } from "../sections-page";

export const metadata: Metadata = {
  title: "Appraisal sections",
  description:
    "The sections and subsections an appraisal asks about, and who is asked each.",
};

export default function AppraisalSectionsPage() {
  return <SectionsPage />;
}
