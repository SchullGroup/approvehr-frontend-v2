"use client";

import { FilterBar, Input, Select, type AppliedFilter } from "@/components/ui";
import type { QueueFilters } from "@/lib/store/approvals-api";
import { formatDay } from "@/lib/time";

/* Declared here, not imported from the store, so a screen test can replace the
   store without having to know about this constant. */
export const START_FILTERS: QueueFilters = {
  module: "all",
  from: "",
  to: "",
  archived: false,
};

export const isFiltered = (filters: QueueFilters): boolean =>
  filters.module !== "all" || filters.from !== "" || filters.to !== "";

const MODULE_OPTIONS: { value: QueueFilters["module"]; label: string }[] = [
  { value: "all", label: "All" },
  { value: "payroll", label: "Payroll" },
  { value: "leave", label: "Leave" },
  { value: "hiring", label: "Hiring" },
  { value: "people", label: "Core HR" },
];

/**
 * Narrow the list by module and by when a request was raised.
 *
 * Module is who acts on it, so a bank-account change is under Payroll. There is
 * deliberately no "urgent" or "moves money" chip: nobody sets a priority when
 * they raise something, so any such chip would be the screen guessing.
 */
export function InboxFilters({
  view,
  filters,
  onChange,
}: {
  /** The list being narrowed, on the left of the same row. */
  view: React.ReactNode;
  filters: QueueFilters;
  onChange: (next: QueueFilters) => void;
}) {
  const applied: AppliedFilter[] = [];
  const moduleLabel = MODULE_OPTIONS.find(
    (option) => option.value === filters.module,
  )?.label;
  if (filters.module !== "all" && moduleLabel) {
    applied.push({
      label: "Module",
      value: moduleLabel,
      onClear: () => onChange({ ...filters, module: "all" }),
    });
  }
  if (filters.from !== "") {
    applied.push({
      label: "Raised from",
      value: formatDay(filters.from),
      onClear: () => onChange({ ...filters, from: "" }),
    });
  }
  if (filters.to !== "") {
    applied.push({
      label: "Raised to",
      value: formatDay(filters.to),
      onClear: () => onChange({ ...filters, to: "" }),
    });
  }

  return (
    <FilterBar
      applied={applied}
      onClearAll={() => onChange(START_FILTERS)}
      sort={view}
    >
      <label className="flex flex-col gap-1 text-meta text-muted">
        Module
        <Select
          value={filters.module}
          onChange={(event) =>
            onChange({
              ...filters,
              module: event.target.value as QueueFilters["module"],
            })
          }
        >
          {MODULE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex flex-col gap-1 text-meta text-muted">
        Raised from
        <Input
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(event) =>
            onChange({ ...filters, from: event.target.value })
          }
        />
      </label>
      <label className="flex flex-col gap-1 text-meta text-muted">
        Raised to
        <Input
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(event) => onChange({ ...filters, to: event.target.value })}
        />
      </label>
    </FilterBar>
  );
}
