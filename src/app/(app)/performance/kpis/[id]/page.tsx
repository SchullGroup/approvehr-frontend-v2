import type { Metadata } from "next";
import { ObjectiveScreen } from "./objective-screen";

export const metadata: Metadata = {
  title: "Objective",
  description:
    "One objective: how far along it is, its targets, the project tasks under it, and what it supports.",
};

/** No `generateStaticParams`: the id is a uuid, and only the client knows who is asking. */
export default async function ObjectivePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ObjectiveScreen key={id} id={id} />;
}
