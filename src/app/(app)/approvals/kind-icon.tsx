import {
  BadgeCheck,
  Banknote,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClockAlert,
  CreditCard,
  FileText,
  Receipt,
  TrendingUp,
  UserRoundPlus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type { ApprovalKind } from "@/lib/mock/workflows";

const ICON: Record<ApprovalKind, LucideIcon> = {
  leave: CalendarDays,
  payroll_run: Banknote,
  offer: BadgeCheck,
  requisition: UserRoundPlus,
  expense: Receipt,
  record_change: FileText,
  loan: CreditCard,
  loan_application: CreditCard,
  confirmation: CalendarClock,
  employment_change: TrendingUp,
  holiday: CalendarCheck,
  attendance_correction: ClockAlert,
};

/** What kind of request a row is. One colour for all of them. */
export function KindIcon({
  kind,
  className,
}: {
  kind: ApprovalKind;
  className?: string;
}) {
  const Icon = ICON[kind];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-sunken text-accent-text",
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}
