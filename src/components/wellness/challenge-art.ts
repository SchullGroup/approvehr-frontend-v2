import type { ApiChallenge, ChallengeStatus } from "@/lib/api/wellness";
import type { ArtMood, ArtName } from "./art";

/** The one mascot a challenge is drawn with: who plays, or what is counted. */
export function artFor(
  challenge: Pick<ApiChallenge, "mode" | "metric">,
): ArtName {
  if (challenge.mode === "TEAM") return "cherries";
  return challenge.metric === "STEPS" ? "sneaker" : "drop";
}

export function moodFor(status: ChallengeStatus, joined: boolean): ArtMood {
  if (status === "ENDED" || status === "CANCELLED") return "sleepy";
  return status === "ACTIVE" && joined ? "cheering" : "happy";
}
