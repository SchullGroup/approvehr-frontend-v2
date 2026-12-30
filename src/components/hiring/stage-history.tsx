"use client";

import { Timeline } from "@/components/ui";
import {
  describeEvent,
  type ApiHistoryEvent,
} from "@/lib/api/application-history";
import { useOrgTimezone } from "@/lib/store/session";
import { formatDateTimeShort } from "@/lib/time";

/** Every move an application has made, and who made it, oldest first. */
export function StageHistory({ events }: { events: ApiHistoryEvent[] }) {
  const timeZone = useOrgTimezone();
  return (
    <Timeline
      entries={events.map((event) => {
        const described = describeEvent(event);
        return {
          id: event.id,
          title: described.title,
          actor: described.actor,
          timestamp: formatDateTimeShort(event.at, timeZone),
          tone: described.tone,
          ...(described.detail ? { detail: described.detail } : {}),
        };
      })}
    />
  );
}
