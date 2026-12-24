"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, UserCog, UserPlus, Users } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  LedgerSection,
  LoadState,
  Money,
  RowActions,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { ApiError } from "@/lib/api/client";
import type { ApiDepartmentDetail } from "@/lib/api/endpoints";
import { useCan } from "@/lib/permissions";
import { isUnassigned } from "@/lib/store/demo-structure";
import { useDepartment, useDepartments } from "@/lib/store/departments";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { AssignHeadDialog } from "../assign-head-dialog";
import { AssignPeopleDialog } from "../assign-people-dialog";

const TRAIL = [
  { href: "/people", label: "Employees" },
  { href: "/people/departments", label: "Departments" },
];

/**
 * One department or sub-department: who is in it, who leads it, what it costs,
 * and the units inside it. Everything comes from `GET /departments/:id`.
 */
export function DepartmentDetailScreen({ id }: { id: string }) {
  const router = useRouter();
  const { detail, loading, reload } = useDepartment(id);
  /* The permissions the list asks for the same two acts. */
  const canManage = useCan("MANAGE_SETTINGS");
  const canAssign = useCan("EDIT_RECORDS");
  const [changing, setChanging] = useState<"people" | "head" | null>(null);

  if (loading || !detail) {
    return (
      <>
        <PageHeader title="Department" breadcrumb={TRAIL} />
        <PageBody>
          <LoadState
            loading={loading}
            error={null}
            subject="the department"
            skeleton="table"
          >
            <EmptyState
              plain
              icon={<Building2 aria-hidden="true" />}
              title="That department is not here"
              action={
                <ButtonLink
                  href="/people/departments"
                  variant="outline"
                  size="sm"
                >
                  See every department
                </ButtonLink>
              }
            />
          </LoadState>
        </PageBody>
      </>
    );
  }

  const people = detail.employees;
  /* The total is over the people who have an agreed figure, so it says how
     many do not: a total that silently leaves people out is the wrong total. */
  const withoutPay = people.filter((p) => p.grossMonthlyKobo === null).length;
  /* Withheld for the whole unit, so the column goes rather than fills with dashes. */
  const showPay = detail.payrollKobo !== null;
  const inside = detail.totalEmployees - detail.directEmployees;

  return (
    <>
      <PageHeader
        title={detail.name}
        breadcrumb={[
          ...TRAIL,
          /* Every ancestor, so a three-level structure can be walked both ways. */
          ...detail.ancestors.map((a) => ({
            href: `/people/departments/${a.id}`,
            label: a.name,
          })),
        ]}
        {...(detail.archived
          ? { meta: <StatusLine tone="quiet">Archived</StatusLine> }
          : {})}
        subline={
          <>
            <span>
              {detail.headId && detail.headName ? (
                <>
                  Led by{" "}
                  <TextLink href={`/people/${detail.headId}`}>
                    {detail.headName}
                  </TextLink>
                </>
              ) : (
                "Nobody leads it yet"
              )}
            </span>
            <span>
              {detail.totalEmployees === 1
                ? "1 person"
                : `${detail.totalEmployees} people`}
            </span>
            {detail.payrollKobo !== null && (
              <span>
                <Money amount={detail.payrollKobo / 100} compact /> a month
                {withoutPay > 0 ? `, ${withoutPay} with no pay set` : ""}
              </span>
            )}
            {detail.costCentre && <span>{detail.costCentre}</span>}
          </>
        }
        action={
          !detail.archived && (canAssign || canManage) ? (
            <>
              {canAssign && (
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => setChanging("people")}
                >
                  <UserPlus aria-hidden="true" className="size-4" />
                  Assign people
                </Button>
              )}
              {canManage && (
                <RowActions
                  label={`More for ${detail.name}`}
                  items={[
                    {
                      label: detail.headName
                        ? "Change the head"
                        : "Choose a head",
                      icon: <UserCog />,
                      onSelect: () => setChanging("head"),
                    },
                  ]}
                />
              )}
            </>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-8">
        {people.length === 0 ? (
          <EmptyState
            plain
            icon={<Users aria-hidden="true" />}
            title={
              inside > 0
                ? "Everybody is in the units inside it"
                : "Nobody is in it yet"
            }
          />
        ) : (
          <LedgerSection title={inside > 0 ? "Directly in it" : "People"}>
            <TableWrap caption={`People in ${detail.name}`}>
              <THead>
                <TH>Name</TH>
                <TH className="hidden sm:table-cell">Job title</TH>
                {showPay && <TH align="right">Pay a month</TH>}
              </THead>
              <TBody>
                {people.map((person) => (
                  <TR
                    key={person.id}
                    interactive
                    onClick={rowClick(() =>
                      router.push(`/people/${person.id}`),
                    )}
                  >
                    <TDPrimary
                      avatar={person.name}
                      personId={person.id}
                      title={
                        <TextLink href={`/people/${person.id}`}>
                          {person.name}
                        </TextLink>
                      }
                      subtitle={
                        <span className="sm:hidden">{person.jobTitle}</span>
                      }
                    />
                    <TD className="hidden sm:table-cell">{person.jobTitle}</TD>
                    {showPay && (
                      <TD
                        align="right"
                        className="tabular font-medium text-ink"
                      >
                        {person.grossMonthlyKobo === null ? (
                          <span className="font-normal text-muted">
                            Not set
                          </span>
                        ) : (
                          <Money
                            amount={person.grossMonthlyKobo / 100}
                            size="sm"
                          />
                        )}
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          </LedgerSection>
        )}
      </PageBody>

      {changing !== null && (
        <ChangeDepartment
          what={changing}
          detail={detail}
          onClose={() => setChanging(null)}
          onChanged={() => {
            setChanging(null);
            reload();
          }}
        />
      )}
    </>
  );
}

/**
 * The same two dialogs the list offers. Mounted only while one is open, so
 * looking at a department does not read the whole staff list.
 */
function ChangeDepartment({
  what,
  detail,
  onClose,
  onChanged,
}: {
  what: "people" | "head";
  detail: ApiDepartmentDetail;
  onClose: () => void;
  onChanged: () => void;
}) {
  const departments = useDepartments(true);
  const { employees } = useEmployeeDirectory({ pageSize: 200 });
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function save(act: () => Promise<unknown>) {
    setBusy(true);
    setFailed(null);
    try {
      await act();
      onChanged();
    } catch (error) {
      const said =
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.";
      setFailed(said);
      if (what === "head")
        toast.push({
          title: "That did not save",
          tone: "danger",
          detail: said,
        });
    } finally {
      setBusy(false);
    }
  }

  if (what === "head")
    return (
      <AssignHeadDialog
        departmentName={detail.name}
        currentHeadId={detail.headId}
        employees={employees.map((e) => ({
          id: e.id,
          name: `${e.firstName} ${e.lastName}`,
          jobTitle: e.jobTitle,
        }))}
        busy={busy}
        onClose={onClose}
        onAssign={(headId) =>
          save(() => departments.update(detail.id, { headId }))
        }
      />
    );

  const here = new Set(detail.employees.map((person) => person.id));
  return (
    <AssignPeopleDialog
      title={`Assign people to ${detail.name}`}
      confirmLabel="Move them here"
      busy={busy}
      failed={failed}
      candidates={employees.map((person) => ({
        id: person.id,
        name: `${person.firstName} ${person.lastName}`,
        jobTitle: person.jobTitle,
        currentLabel: isUnassigned(person.department)
          ? null
          : person.department,
        already: here.has(person.id),
      }))}
      onClose={onClose}
      onAssign={(ids) => void save(() => departments.assign(detail.id, ids))}
    />
  );
}
