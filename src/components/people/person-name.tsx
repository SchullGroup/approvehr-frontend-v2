"use client";

import { TextLink } from "@/components/ui";
import { useOpensRecord } from "@/lib/opens-record";

/** Somebody's name, and a link to their record for whoever may open it. */
export function PersonName({
  id,
  name,
  className,
}: {
  id: string;
  name: string;
  className?: string;
}) {
  const opens = useOpensRecord();
  return opens(id) ? (
    <TextLink href={`/people/${id}`} className={className}>
      {name}
    </TextLink>
  ) : (
    <span className={className}>{name}</span>
  );
}
