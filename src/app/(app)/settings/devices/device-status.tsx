"use client";

import { useEffect, useState } from "react";
import { StatusLine } from "@/components/ui";
import type { ApiAttendanceDevice } from "@/lib/api/attendance";
import { formatDate } from "@/lib/time";

/** The current time, to the minute, for "Seen 2 hours ago". An elapsed gap, never a calendar day. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date()); // reads-the-clock: elapsed time since an instant, not a day or a wall time
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000); // reads-the-clock: refreshes the elapsed time each minute
    return () => clearInterval(timer);
  }, []);
  return now;
}

const many = (n: number, one: string): string =>
  `${String(n)} ${one}${n === 1 ? "" : "s"}`;

/** "Seen 2 hours ago", and the date itself once that stops being easier to read. */
export function seenWords(iso: string, now: Date, timeZone: string): string {
  const minutes = Math.floor(
    (now.getTime() - new Date(iso).getTime()) / 60_000,
  );
  if (minutes < 1) return "Seen just now";
  if (minutes < 60) return `Seen ${many(minutes, "minute")} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Seen ${many(hours, "hour")} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Seen ${many(days, "day")} ago`;
  return `Last seen ${formatDate(iso, timeZone)}`;
}

/**
 * Where a terminal stands, in one line.
 *
 * Switched off is somebody's decision, so it is quiet. Not accepting is a unit
 * away for repair, whose deliveries are refused. "Nothing yet" is registered and
 * never heard from, and is never a date.
 */
export function DeviceStatus({
  device,
  now,
  timeZone,
}: {
  device: ApiAttendanceDevice;
  now: Date;
  timeZone: string;
}) {
  if (device.archivedAt !== null)
    return <StatusLine tone="quiet">Switched off</StatusLine>;
  if (!device.active)
    return <StatusLine tone="waiting">Not accepting</StatusLine>;
  if (device.syncStale)
    return <StatusLine tone="waiting">Not synced for 5 days</StatusLine>;
  if (device.lastSeenAt === null)
    return <StatusLine tone="waiting">Nothing yet</StatusLine>;
  return (
    <StatusLine tone="good">
      {seenWords(device.lastSeenAt, now, timeZone)}
    </StatusLine>
  );
}
