import type { Metadata } from "next";
import { DepartmentsPage } from "../departments-page";

export const metadata: Metadata = {
  title: "Department weights",
  description:
    "Which departments are scored on the company's weights, and which have their own.",
};

export default function DepartmentWeightsPage() {
  return <DepartmentsPage openId={null} />;
}
