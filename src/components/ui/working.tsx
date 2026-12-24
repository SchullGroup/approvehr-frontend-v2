import { cn } from "@/lib/cn";
import { ApprovalMark } from "@/components/brand/approval-mark";

/**
 * Something is being worked out, and the page is waiting for it.
 *
 * For a wait somebody chose: approving a payroll, working one out, sending the
 * payslips. A page opening uses `Skeleton`, which keeps its shape, and a small
 * save uses the button's own spinner.
 *
 * It holds back for a moment before it shows, so an answer that comes at once
 * is not a flash on the way past.
 */
export function Working({
  title,
  size = 120,
  className,
}: {
  /** What is happening, in the present: "Approving December payroll". */
  title: string;
  size?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "motion-swap-in flex flex-col items-center text-center [animation-delay:200ms]",
        className,
      )}
    >
      <ApprovalMark state="working" size={size} />
      <p className="mt-7 text-h4 text-balance text-ink">{title}</p>
    </div>
  );
}
