/** What a new password did to the devices that were signed in. */
export function signedOutLine(sessions: number): string {
  return sessions > 0
    ? `You were signed out on ${sessions} ${sessions === 1 ? "device" : "devices"}. Sign in again with your new password.`
    : "Sign in with your new password.";
}
