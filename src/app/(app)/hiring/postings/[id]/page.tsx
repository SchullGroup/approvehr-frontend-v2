import type { Metadata } from "next";
import { PostingScreen } from "./posting-screen";

export const metadata: Metadata = {
  title: "Advert",
  description: "One job advert.",
};

/** Who may open it, and which job it belongs to, are known only in the browser. */
export default async function PostingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  const asked = Array.isArray(tab) ? tab[0] : tab;
  return (
    <PostingScreen
      id={id}
      initialPart={asked === "screening" || asked === "form" ? asked : null}
    />
  );
}
