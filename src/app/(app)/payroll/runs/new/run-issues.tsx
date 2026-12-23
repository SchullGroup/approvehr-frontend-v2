"use client";

import { AlertTriangle, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, Button, Card, Modal } from "@/components/ui";
import {
  ExceptionRow,
  groupByCode,
  groupTitle,
} from "@/components/payroll/run-panels";
import type { RunException } from "@/lib/api/payroll";

/** One thing about this payroll that needs somebody, and the button for it. */
export function IssueRow({
  title,
  blocking = false,
  action,
}: {
  title: string;
  /** Stops the payroll being approved. */
  blocking?: boolean;
  action?: React.ReactNode;
}) {
  const Icon = blocking ? ShieldAlert : AlertTriangle;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
      <Icon
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0",
          blocking ? "text-warning-text" : "text-faint",
        )}
      />
      <p
        className={cn(
          "min-w-0 flex-1 text-body-sm",
          blocking ? "font-medium text-ink" : "text-body",
        )}
      >
        {title}
      </p>
      {action}
    </li>
  );
}

export function IssueList({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <ul className="divide-y divide-line">{children}</ul>
    </Card>
  );
}

/** The title has said all there is to say, so the row is only the person. */
const TITLE_SAYS_IT: ReadonlySet<string> = new Set(["missing_bank_account"]);

/** A row per kind of blocker. Fix opens the people it is about. */
export function BlockerRows({
  exceptions,
  nameOf,
  actionFor,
  replaceFixFor,
  openCode,
  onOpen,
}: {
  exceptions: readonly RunException[];
  nameOf: (employeeId: string) => string;
  actionFor: (exception: RunException) => React.ReactNode;
  replaceFixFor?: ReadonlySet<string> | undefined;
  /** The kind being fixed. Held by the page, whose main button opens it too. */
  openCode: string | null;
  onOpen: (code: string | null) => void;
}) {
  const groups = groupByCode([...exceptions]);
  /* Nothing left of that kind closes it: the last one was just fixed. */
  const open = groups.find((group) => group.code === openCode) ?? null;

  return (
    <>
      {groups.map((group) => (
        <IssueRow
          key={group.code}
          blocking
          title={groupTitle(group)}
          action={
            <Button size="sm" onClick={() => onOpen(group.code)}>
              Fix
            </Button>
          }
        />
      ))}
      <Modal
        open={open !== null}
        onClose={() => onOpen(null)}
        title={open ? groupTitle(open) : ""}
        size="lg"
        footer={<Button onClick={() => onOpen(null)}>Done</Button>}
      >
        {open &&
        TITLE_SAYS_IT.has(open.code) &&
        (replaceFixFor?.has(open.code) ?? false) ? (
          <ul className="-my-3 divide-y divide-line">
            {open.rows.map((exception) => {
              const name = exception.employeeId
                ? nameOf(exception.employeeId)
                : exception.message;
              return (
                <li
                  key={exception.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-3"
                >
                  <span className="flex min-w-0 flex-1 basis-44 items-center gap-3">
                    <Avatar name={name} size="sm" />
                    <span className="truncate text-body-sm font-medium text-ink">
                      {name}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    {actionFor(exception)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col gap-2">
            {open?.rows.map((exception) => (
              <ExceptionRow
                key={exception.id}
                exception={exception}
                action={actionFor(exception)}
                hideFix={replaceFixFor?.has(exception.code) ?? false}
              />
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
