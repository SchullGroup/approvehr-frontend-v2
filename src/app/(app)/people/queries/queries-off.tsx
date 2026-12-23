import { MessageSquareText } from "lucide-react";
import { ButtonLink, EmptyState } from "@/components/ui";

/** Said only to somebody who can change it; everybody else is sent home. */
export function QueriesOff() {
  return (
    <EmptyState
      icon={<MessageSquareText aria-hidden="true" className="size-5" />}
      title="Queries are switched off for your company"
      description="Nothing has been deleted."
      action={
        <ButtonLink href="/settings/queries" variant="accent" size="sm">
          Open Queries settings
        </ButtonLink>
      }
    />
  );
}
