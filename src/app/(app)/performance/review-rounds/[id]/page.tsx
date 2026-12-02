import type { Metadata } from "next";
import { RoundScreen } from "./round-screen";

export const metadata: Metadata = {
  title: "Appraisal request",
  description:
    "A request from HR about your appraisal: read what HR asked, write your response and attach files.",
};

/**
 * One request from HR about a manager's appraisal, read by the person it is about.
 *
 * No `generateStaticParams`: a round id is a uuid nobody can enumerate at build time, and there is no
 * demo version of it. One route for every reader: what is on it is decided by who is asking, and the
 * API answers anybody who may not read it as it would a request that does not exist.
 */
export default async function ReviewRoundPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RoundScreen roundId={id} />;
}
