"use client";

import { useState } from "react";
import { Plus, UserRoundPlus } from "lucide-react";
import { ButtonLink, EmptyState, LoadState, useToast } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { useSession } from "@/lib/store/session";
import { ApiError } from "@/lib/api/client";
import { useCan } from "@/lib/permissions";
import {
  useEmployeeDirectory,
  useEmployeeMutations,
} from "@/lib/store/employees-api";
import { useOnboardingChecklist } from "@/lib/store/onboarding";
import { shortDate } from "@/lib/today";
import { fullName } from "@/lib/types";
import { ServerOnboarding } from "./server-onboarding";
import { StarterList, type Starter } from "./starters";

const OWNER: Record<string, string> = {
  employee: "Employee",
  hr: "HR",
  manager: "Manager",
  it: "IT",
};

/**
 * New starters.
 *
 * Connected, the server's open checklists decide who is here (U16): a new
 * starter saved as Active still has one, and Home counts the same list. In the
 * demo it is whoever the records say is Onboarding, with the ticks kept in this
 * browser. Either way somebody leaves the list when their onboarding is
 * finished, and finishing is a button here rather than a sentence saying where
 * to go.
 */
export function OnboardingScreen() {
  const { isConnected } = useSession();
  return (
    <>
      <PageHeader
        title="Onboarding"
        action={
          <ButtonLink href="/people/new" variant="accent" size="sm">
            <Plus aria-hidden="true" className="size-4" />
            Add an employee
          </ButtonLink>
        }
      />
      <PageBody>
        {isConnected ? <ServerOnboarding /> : <LocalOnboarding />}
      </PageBody>
    </>
  );
}

/** Demo mode: the local records, and ticks in this browser. */
function LocalOnboarding() {
  const { employees, loading, error, reload } = useEmployeeDirectory({
    status: "ONBOARDING",
    pageSize: 100,
  });
  const checklist = useOnboardingChecklist();
  const mutations = useEmployeeMutations();
  const canEdit = useCan("EDIT_RECORDS");
  const toast = useToast();
  const [finishing, setFinishing] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ id: string; text: string } | null>(
    null,
  );

  const starters: Starter[] = employees.map((employee) => ({
    id: employee.id,
    employeeId: employee.id,
    name: fullName(employee),
    role: [employee.jobTitle, employee.department].filter(Boolean).join(" · "),
    started: shortDate(employee.startDate),
    steps: checklist.stepsFor(employee).map((resolved) => ({
      id: resolved.step.id,
      label: resolved.step.label,
      done: resolved.done,
      fromRecord: resolved.derived,
      ...(resolved.done
        ? {}
        : {
            note: resolved.derived
              ? "Ticks itself when it is on their record"
              : `${OWNER[resolved.step.owner] ?? resolved.step.owner} · ${resolved.overdue ? "was due" : "due"} ${shortDate(resolved.due)}`,
          }),
    })),
  }));

  const finish = async (starter: Starter) => {
    setFinishing(starter.id);
    setRefusal(null);
    try {
      await mutations.update(starter.id, { status: "active" });
      reload();
      toast.push({
        title: `${starter.name} has finished onboarding`,
        tone: "success",
      });
    } catch (caught) {
      setRefusal({
        id: starter.id,
        text:
          caught instanceof ApiError
            ? caught.message
            : "Something went wrong. Try again.",
      });
    } finally {
      setFinishing(null);
    }
  };

  return (
    <LoadState
      loading={loading}
      error={error}
      subject="the onboarding checklists"
      onRetry={reload}
      skeleton="table"
      hasData={employees.length > 0}
    >
      {starters.length === 0 ? (
        <EmptyState
          icon={<UserRoundPlus aria-hidden="true" />}
          title="Nobody is onboarding right now"
          action={
            <ButtonLink href="/people/new" variant="outline" size="sm">
              Add an employee
            </ButtonLink>
          }
        />
      ) : (
        <StarterList
          starters={starters}
          canEdit={canEdit}
          finishing={finishing}
          refusal={refusal}
          onToggle={(starter, step) => checklist.toggle(starter.id, step.id)}
          onFinish={(starter) => void finish(starter)}
        />
      )}
    </LoadState>
  );
}
