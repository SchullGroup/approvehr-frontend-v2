import type { Metadata } from "next";
import { NewEmployeeForm } from "./form";

export const metadata: Metadata = {
  title: "Add employee",
  description: "Create a record for a new starter.",
};

export default function NewEmployeePage() {
  return <NewEmployeeForm />;
}
