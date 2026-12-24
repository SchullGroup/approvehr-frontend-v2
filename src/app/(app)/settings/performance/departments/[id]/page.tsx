import type { Metadata } from "next";
import { DepartmentsPage } from "../../departments-page";

export const metadata: Metadata = {
  title: "Department weights",
  description: "What one department is scored on.",
};

export default async function OneDepartmentWeightsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DepartmentsPage openId={id} />;
}
