"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";
import type { KpiScope } from "@/lib/store/performance";
import { NARROW_LABEL, type Narrow, type Sort, type SortKey } from "./list";

const SCOPES: readonly KpiScope[] = ["mine", "team", "company"];
const SORTS: readonly SortKey[] = [
  "title",
  "owner",
  "progress",
  "status",
  "updated",
];

/**
 * How the list is being looked at. All of it is in the address, so an objective
 * opened from a search comes back to that search, and a view can be sent to
 * somebody.
 */
export type ObjectivesView = {
  tab: "agree" | null;
  /** The cards are how it opens, so only the table is in the address. */
  layout: "table" | null;
  scope: KpiScope | null;
  department: string | null;
  narrow: Narrow | null;
  owner: string | null;
  period: string | null;
  search: string;
  sort: Sort | null;
};

export function readView(params: URLSearchParams): ObjectivesView {
  const scope = params.get("scope") as KpiScope | null;
  const narrow = params.get("status") as Narrow | null;
  const [by, order] = (params.get("sort") ?? "").split(".");
  return {
    tab: params.get("tab") === "agree" ? "agree" : null,
    layout: params.get("view") === "table" ? "table" : null,
    scope: scope && SCOPES.includes(scope) ? scope : null,
    department: params.get("department") || null,
    narrow: narrow && Object.hasOwn(NARROW_LABEL, narrow) ? narrow : null,
    owner: params.get("owner") || null,
    period: params.get("period") || null,
    search: params.get("q") ?? "",
    sort: SORTS.includes(by as SortKey)
      ? { by: by as SortKey, order: order === "desc" ? "desc" : "asc" }
      : null,
  };
}

export function viewHref(view: Partial<ObjectivesView>): string {
  const params = new URLSearchParams();
  const put = (key: string, value: string | null | undefined) => {
    if (value) params.set(key, value);
  };
  put("tab", view.tab);
  put("view", view.layout);
  put("scope", view.scope);
  put("department", view.department);
  put("status", view.narrow);
  put("owner", view.owner);
  put("period", view.period);
  put("q", view.search?.trim());
  put("sort", view.sort && `${view.sort.by}.${view.sort.order}`);
  const query = params.toString();
  return query ? `/performance/kpis?${query}` : "/performance/kpis";
}

export function useObjectivesView(): {
  view: ObjectivesView;
  /** `leave` is for opening something, so the browser's Back closes it again. */
  change: (patch: Partial<ObjectivesView>, how?: { leave: boolean }) => void;
} {
  const params = useSearchParams();
  /* Read from the address rather than from this render, so two changes made
     together do not undo each other. */
  const change = useCallback(
    (patch: Partial<ObjectivesView>, how?: { leave: boolean }) => {
      const now = readView(new URLSearchParams(window.location.search));
      const next = viewHref({ ...now, ...patch });
      if (next === viewHref(now)) return;
      if (how?.leave) window.history.pushState(null, "", next);
      else window.history.replaceState(null, "", next);
    },
    [],
  );
  return { view: readView(new URLSearchParams(params.toString())), change };
}
