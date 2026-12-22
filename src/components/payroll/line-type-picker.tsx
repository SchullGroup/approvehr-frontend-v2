"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui";
import type { LineKind, LineType } from "@/lib/payroll/line-types";

const ADD_NEW = "__add_new__";

const EXAMPLE = { bonus: "Production bonus", deduction: "Staff purchase" };

/**
 * Which bonus or deduction it is: picked from the company's list, or typed when
 * it is new. With nothing on the list yet it is simply a box to type in.
 */
export function LineTypePicker({
  kind,
  types,
  value,
  onChange,
  className,
  ...field
}: {
  kind: LineKind;
  types: readonly LineType[];
  value: string;
  onChange: (name: string) => void;
  className?: string;
} & Pick<
  React.ComponentProps<"input">,
  "id" | "aria-describedby" | "aria-invalid" | "aria-label" | "disabled"
>) {
  const [typing, setTyping] = useState(false);

  if (typing || types.length === 0) {
    return (
      <Input
        {...field}
        autoFocus={typing}
        value={value}
        maxLength={200}
        placeholder={EXAMPLE[kind]}
        className={className}
        onChange={(event) => onChange(event.target.value)}
        /* Left empty, it is the list again rather than a box to be stuck in. */
        onBlur={() => {
          if (value.trim() === "") setTyping(false);
        }}
      />
    );
  }

  const known = types.some((type) => type.name === value);
  return (
    <Select
      {...field}
      value={value}
      className={className}
      onChange={(event) => {
        if (event.target.value === ADD_NEW) {
          setTyping(true);
          onChange("");
        } else onChange(event.target.value);
      }}
    >
      <option value="">Choose</option>
      {/* A line saved with its own wording keeps showing it. */}
      {value !== "" && !known && <option value={value}>{value}</option>}
      {types.map((type) => (
        <option key={type.name} value={type.name}>
          {type.name}
        </option>
      ))}
      <option value={ADD_NEW}>+ Add new…</option>
    </Select>
  );
}
