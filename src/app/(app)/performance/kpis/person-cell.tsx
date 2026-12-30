import { Avatar } from "@/components/ui";

/** A person with their face, or whatever stands in when nobody owns it. */
export function PersonCell({
  name,
  personId,
  fallback,
}: {
  name: string | null;
  personId?: string | null | undefined;
  fallback: string;
}) {
  if (!name) return <span className="text-body">{fallback}</span>;
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar name={name} employeeId={personId} size="xs" tone="auto" />
      <span className="truncate">{name}</span>
    </span>
  );
}
