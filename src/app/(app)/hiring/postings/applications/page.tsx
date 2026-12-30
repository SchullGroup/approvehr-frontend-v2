import { redirect } from "next/navigation";

/** Applications are the Candidates page now. A narrowed link stays narrowed. */
export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const asked = await searchParams;
  const kept = new URLSearchParams();
  for (const name of ["posting", "status"]) {
    const value = asked[name];
    const one = Array.isArray(value) ? value[0] : value;
    if (one) kept.set(name, one);
  }
  const query = kept.toString();
  redirect(`/hiring/candidates${query ? `?${query}` : ""}`);
}
