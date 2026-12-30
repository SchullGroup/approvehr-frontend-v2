import type { Metadata } from "next";
import { Suspense } from "react";
import { DepartmentResults } from "./department-results-screen";

export const metadata: Metadata = {
  title: "Department results",
  description: "How one department came out in an appraisal period.",
};

export default async function DepartmentResultsPage({
  params,
}: {
  params: Promise<{ departmentId: string }>;
}) {
  const { departmentId } = await params;
  /* The screen reads `?period=`, which needs a boundary around it. */
  return (
    <Suspense>
      <DepartmentResults departmentId={departmentId} />
    </Suspense>
  );
}
