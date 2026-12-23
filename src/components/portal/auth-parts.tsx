import { cn } from "@/lib/cn";
import type { ApiError } from "@/lib/api/client";

/** What the account pages share: a title, a refusal beside the button, and the line under the form. */

export function AuthTitle({
  children,
  lead,
}: {
  children: React.ReactNode;
  lead?: React.ReactNode;
}) {
  return (
    <div>
      <h1 className="text-h2 text-ink">{children}</h1>
      {lead && <p className="mt-2 text-muted">{lead}</p>}
    </div>
  );
}

/**
 * Why it was refused, in the API's words, right above the button that was
 * pressed. Nothing where the reason already sits on a field.
 */
export function AuthRefusal({
  error,
  className,
}: {
  error: Pick<ApiError, "message"> | null;
  className?: string;
}) {
  if (!error) return null;
  return (
    <p role="alert" className={cn("text-body-sm text-ink", className)}>
      {error.message}
    </p>
  );
}

/** The other way in: a question and a link, under the form. */
export function AuthFoot({ children }: { children: React.ReactNode }) {
  return <p className="mt-8 text-body-sm text-muted">{children}</p>;
}
