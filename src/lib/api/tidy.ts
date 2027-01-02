import { request } from "./client";
import type { TidyFinding } from "@/lib/tidy-rules";

/** One old mistake, as the API sends it: what would be written stays on the server. */
export type ApiTidyFinding = Omit<TidyFinding, "changes">;

export type TidyAccepted = {
  /** Records corrected. */
  changed: number;
  /** Records that refused it, and why. */
  refused: { name: string; reason: string }[];
};

export const tidyApi = {
  list: (signal?: AbortSignal) =>
    request<{ findings: ApiTidyFinding[] }>("/employees/tidy", {
      ...(signal ? { signal } : {}),
    }),
  /** Save the suggestion, through the ordinary employee update. */
  accept: (key: string) =>
    request<TidyAccepted>("/employees/tidy/accept", {
      method: "POST",
      body: { key },
    }),
  /** Take one off the list for good. `left: false` puts it back. */
  leave: (key: string, left: boolean) =>
    request<{ left: boolean }>("/employees/tidy/leave", {
      method: "POST",
      body: { key, left },
    }),
};
