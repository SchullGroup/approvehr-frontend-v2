import type { Metadata } from "next";
import { ChallengeScreen } from "../../challenge-screen";
import { WellnessGate } from "../../wellness-shell";

export const metadata: Metadata = {
  title: "Challenge",
  description: "What a challenge is, joining it, and how it is going.",
};

export default async function ChallengePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <WellnessGate>
      <ChallengeScreen id={id} />
    </WellnessGate>
  );
}
