"use client";

import { useState } from "react";
import { Tabs, type TabItem } from "@/components/ui";

/**
 * The tabs of one job, with the open one in the address.
 *
 * `?tab=advert` opens that tab, and choosing one rewrites the address without a
 * history entry: a tab is a view of this page, so one Back press leaves the page.
 * Links written before the job page had three tabs still land somewhere sensible.
 */

export type JobTabId = "candidates" | "advert" | "settings";

const WAS: Record<string, JobTabId> = {
  pipeline: "candidates",
  applicants: "candidates",
  stages: "settings",
  access: "settings",
  role: "advert",
};

export function askedTab(available: readonly JobTabId[]): JobTabId {
  const first = available[0] ?? "candidates";
  if (typeof window === "undefined") return first;
  const raw = new URLSearchParams(window.location.search).get("tab") ?? "";
  const asked = (WAS[raw] ?? raw) as JobTabId;
  return available.includes(asked) ? asked : first;
}

export function writeAddress(params: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(params)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(window.history.state, "", url);
}

export function useJobTab(available: readonly JobTabId[]) {
  const [picked, setPicked] = useState(() => askedTab(available));
  const tab = available.includes(picked)
    ? picked
    : (available[0] ?? "candidates");
  const choose = (id: JobTabId) => {
    setPicked(id);
    writeAddress({ tab: id === available[0] ? null : id, part: null });
  };
  return [tab, choose] as const;
}

export function JobTabs({
  items,
  value,
  onChange,
}: {
  items: readonly (TabItem & { id: JobTabId })[];
  value: JobTabId;
  onChange: (id: JobTabId) => void;
}) {
  return (
    <Tabs
      look="plain"
      items={[...items]}
      value={value}
      onChange={(id) => onChange(id as JobTabId)}
    />
  );
}
