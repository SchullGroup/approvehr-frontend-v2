import type { Metadata } from "next";
import { CandidatesScreen } from "./candidates-screen";

export const metadata: Metadata = {
  title: "Candidates",
  description: "Everybody who has applied, and the ones nobody has looked at.",
};

const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

/**
 * `posting` and `status` are read here, on the server, so a link to one job's new
 * applicants arrives already narrowed. `status` is any the API knows, or `ALL`;
 * none, and `RECEIVED`, open the people nobody has looked at yet.
 */
export default async function CandidatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <CandidatesScreen
      posting={one(params.posting)}
      status={one(params.status)}
    />
  );
}
