import type { Metadata } from "next";
import { PersonPeriodScreen } from "./person-period-screen";

export const metadata: Metadata = {
  title: "Appraisal overview",
  description:
    "One person's appraisal in one period: their score, what it is made of, the forms written about them and where the sign-off stands.",
};

/**
 * One person in one appraisal period, on one page.
 *
 * A route of its own for the reason the report is one: it answers a different
 * question. The period's tables answer "how did everybody come out"; the review
 * answers "what did this form say". This is "everything about this person's
 * appraisal in this period", the page somebody opens to explain a result.
 *
 * No `generateStaticParams`: both ids are uuids, so it renders on demand and the
 * client decides what exists.
 */
export default async function PersonPeriodPage({
  params,
}: {
  params: Promise<{ id: string; employeeId: string }>;
}) {
  const { id, employeeId } = await params;
  return <PersonPeriodScreen cycleId={id} employeeId={employeeId} />;
}
