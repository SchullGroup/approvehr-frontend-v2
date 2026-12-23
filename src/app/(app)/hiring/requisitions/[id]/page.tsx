import type { Metadata } from "next";
import { REQUISITIONS, requisitionById } from "@/lib/mock/hiring";
import { JobScreen } from "./job-screen";

/**
 * `/hiring/requisitions/[id]`
 *
 * A shell. Who may open a job is a client-side fact, so `job-screen.tsx` holds
 * the gate and the page. The address keeps the API's own word for the record.
 *
 * `generateStaticParams` covers the seeded requisitions so the demo's pages are
 * prerendered. Every other id renders on demand, which is the normal case
 * connected: a real `Requisition` id this build has never seen.
 */
export function generateStaticParams() {
  return REQUISITIONS.map((r) => ({ id: r.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const req = requisitionById(id);
  return { title: req ? req.title : "Job" };
}

export default async function RequisitionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <JobScreen id={id} />;
}
