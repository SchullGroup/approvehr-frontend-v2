import type { StatusTone } from "@/components/ui";
import type { WorkTrackerStatus } from "@/lib/api/work-trackers";

/** A connection's state in words, the same on the list and on its own page. */
export const TRACKER_STATUS: Record<
  WorkTrackerStatus,
  { label: string; tone: StatusTone }
> = {
  ACTIVE: { label: "Connected", tone: "good" },
  NEEDS_REAUTH: { label: "Needs reconnecting", tone: "waiting" },
  DISCONNECTED: { label: "Disconnected", tone: "quiet" },
};
