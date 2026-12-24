"use client";

import { useState } from "react";
import { Bell, FileText, FolderOpen, Plus, Users, X } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  FilterBar,
  LoadState,
  RowActions,
  SegmentedControl,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  Tabs,
  rowClick,
  useToast,
} from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { QueryOriginLine } from "@/components/queries/linked-query";
import type { ApiDocumentRequest } from "@/lib/api/documents";
import { useCan } from "@/lib/permissions";
import { firstNameOf, useDocumentRegister } from "@/lib/store/documents";
import { useEmployeeDirectory } from "@/lib/store/employees-api";
import { AskForDocumentModal, RemindModal, WaiveModal } from "./dialogs";
import { RequestStatus } from "./document-rows";
import { EmployeeFileDrawer } from "./employee-file";

/**
 * The HR side of documents: what has been asked for and not received, and
 * anybody's file.
 *
 * One table of what is outstanding, latest first, each row with the button that
 * deals with it. "Remind" sends a real notification through the inbox that
 * asking used (`POST /documents/requests/:id/remind`); only when nobody could
 * be told does the dialog fall back to a message to copy.
 */
type DocumentsTab = "waiting" | "files";

export function DocumentsScreen() {
  const canEdit = useCan("EDIT_RECORDS");

  const [tab, setTab] = useState<DocumentsTab>("waiting");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"dueOn" | "name">("dueOn");
  const [limit, setLimit] = useState(25);

  const register = useDocumentRegister({
    status: "OPEN",
    pageSize: limit,
    sort,
    ...(q.trim() ? { q: q.trim() } : {}),
  });
  const { employees } = useEmployeeDirectory({ pageSize: 200 });
  const toast = useToast();

  const [asking, setAsking] = useState<{
    employeeId?: string;
    name?: string;
  } | null>(null);
  const [reminding, setReminding] = useState<{
    id: string | null;
    employeeName: string;
    name: string;
    dueOn: string | null;
    daysLeft: number | null;
  } | null>(null);
  const [waiving, setWaiving] = useState<ApiDocumentRequest | null>(null);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [peopleLimit, setPeopleLimit] = useState(25);

  /* The nav is filtered by permission, so this is close to unreachable — but a
     typed URL must not render an empty register that looks like "nothing
     outstanding". It points at the one documents screen everybody can open. */
  if (!canEdit) {
    return (
      <>
        <PageHeader title="Documents" />
        <PageBody>
          <EmptyState
            plain
            icon={<FileText aria-hidden="true" />}
            title="This page is for HR"
            action={<ButtonLink href="/documents">My documents</ButtonLink>}
          />
        </PageBody>
      </>
    );
  }

  const people = employees.map((employee) => ({
    id: employee.id,
    name: `${employee.firstName} ${employee.lastName}`,
    jobTitle: employee.jobTitle,
    department: employee.department,
  }));

  const matched = people.filter((person) =>
    person.name.toLowerCase().includes(peopleQuery.trim().toLowerCase()),
  );
  const matchedPeople = matched.slice(0, peopleLimit);

  const remind = (request: ApiDocumentRequest) =>
    setReminding({
      id: request.id,
      employeeName: request.employeeName,
      name: request.name,
      dueOn: request.dueOn,
      daysLeft: request.daysLeft,
    });

  const late = register.requests.filter((request) => request.overdue).length;

  return (
    <>
      <PageHeader
        title="Documents"
        subline={
          register.total > 0 ? (
            <>
              <span>
                <span className="font-medium text-ink">
                  {register.total} outstanding
                </span>{" "}
                from {register.peopleWaitingOn}{" "}
                {register.peopleWaitingOn === 1 ? "person" : "people"}
              </span>
              {late > 0 && <span>{late} late</span>}
            </>
          ) : undefined
        }
        action={
          register.editable ? (
            <Button variant="accent" size="sm" onClick={() => setAsking({})}>
              <Plus aria-hidden="true" className="size-4" />
              Ask for a document
            </Button>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-6">
        <Tabs
          items={[
            { id: "waiting", label: "Asked for" },
            { id: "files", label: "Staff files" },
          ]}
          value={tab}
          onChange={(next) => setTab(next as DocumentsTab)}
        />

        {tab === "waiting" && (
          <div className="flex flex-col gap-4">
            <FilterBar
              search={q}
              onSearchChange={setQ}
              searchPlaceholder="Search documents"
              actions={
                <SegmentedControl
                  label="Order"
                  value={sort}
                  onChange={setSort}
                  options={[
                    { value: "dueOn", label: "By date" },
                    { value: "name", label: "By document" },
                  ]}
                />
              }
            />
            {register.error ||
            (register.loading && register.requests.length === 0) ? (
              <LoadState
                loading={register.loading}
                error={register.error}
                subject="the documents you have asked for"
                onRetry={register.reload}
                skeleton="table"
              >
                {null}
              </LoadState>
            ) : register.requests.length === 0 ? (
              <EmptyState
                {...(q.trim() ? {} : { mood: "caught-up" as const })}
                icon={<FileText aria-hidden="true" />}
                title={
                  q.trim()
                    ? "No document matches that"
                    : "Nobody owes you anything"
                }
              />
            ) : (
              <>
                <TableWrap>
                  <THead>
                    <TH>Person</TH>
                    <TH className="hidden sm:table-cell">Document</TH>
                    <TH>Due</TH>
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  </THead>
                  <TBody>
                    {register.requests.map((request) => (
                      <TR
                        key={request.id}
                        interactive
                        onClick={rowClick(() =>
                          setOpenFile(request.employeeId),
                        )}
                      >
                        <TDPrimary
                          avatar={request.employeeName}
                          personId={request.employeeId}
                          title={request.employeeName}
                          subtitle={
                            <>
                              <span className="sm:hidden">{request.name}</span>
                              <span className="hidden sm:inline">
                                {request.employeeNo}
                              </span>
                            </>
                          }
                        />
                        <TD className="hidden sm:table-cell">
                          <span className="block text-ink">{request.name}</span>
                          {request.reason && (
                            <span className="block text-meta text-muted">
                              {request.reason}
                            </span>
                          )}
                          <QueryOriginLine
                            queryId={request.queryId}
                            className="text-meta text-muted"
                          />
                        </TD>
                        <TD className="whitespace-nowrap">
                          <RequestStatus request={request} />
                        </TD>
                        <TD align="right">
                          <span className="flex items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="hidden sm:inline-flex"
                              onClick={() => remind(request)}
                            >
                              Remind
                            </Button>
                            <RowActions
                              label={`More for ${request.name}`}
                              items={[
                                {
                                  label: "Remind",
                                  icon: <Bell />,
                                  onSelect: () => remind(request),
                                },
                                {
                                  label: "Open their file",
                                  icon: <FolderOpen />,
                                  onSelect: () =>
                                    setOpenFile(request.employeeId),
                                },
                                "separator",
                                {
                                  label: "Stop asking",
                                  icon: <X />,
                                  tone: "danger",
                                  onSelect: () => setWaiving(request),
                                  available: register.editable,
                                },
                              ]}
                            />
                          </span>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </TableWrap>
                {register.total > register.requests.length && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => setLimit((current) => current + 25)}
                  >
                    Show {register.total - register.requests.length} more
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {tab === "files" && (
          <div className="flex flex-col gap-4">
            <FilterBar
              search={peopleQuery}
              onSearchChange={setPeopleQuery}
              searchPlaceholder="Search people"
            />
            {matchedPeople.length === 0 ? (
              <EmptyState
                compact
                icon={<Users aria-hidden="true" />}
                title="Nobody matches that"
              />
            ) : (
              <>
                <TableWrap>
                  <THead>
                    <TH>Person</TH>
                    <TH className="hidden sm:table-cell">Department</TH>
                    <TH>
                      <span className="sr-only">Open</span>
                    </TH>
                  </THead>
                  <TBody>
                    {matchedPeople.map((person) => (
                      <TR
                        key={person.id}
                        interactive
                        onClick={rowClick(() => setOpenFile(person.id))}
                      >
                        <TDPrimary
                          avatar={person.name}
                          personId={person.id}
                          title={person.name}
                          subtitle={person.jobTitle}
                        />
                        <TD className="hidden sm:table-cell">
                          {person.department}
                        </TD>
                        <TD align="right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setOpenFile(person.id)}
                          >
                            Open file
                          </Button>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </TableWrap>
                {matched.length > matchedPeople.length && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => setPeopleLimit((current) => current + 25)}
                  >
                    Show {matched.length - matchedPeople.length} more
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </PageBody>

      <AskForDocumentModal
        open={asking !== null}
        people={people}
        initial={asking}
        onClose={() => setAsking(null)}
        onAsk={async (body) => {
          const created = await register.ask(body);
          setAsking(null);
          if (created.notifiedEmployee) {
            toast.push({
              title: `Asked ${firstNameOf(created.employeeName)}`,
              tone: "success",
            });
          } else {
            /* Honest, and actionable: HR would otherwise wait on somebody who
               was never told. */
            toast.push({
              title: `${firstNameOf(created.employeeName)} was not told`,
              tone: "warning",
              detail:
                "They may not have a sign-in yet. Remind gives you a message to copy.",
            });
          }
        }}
      />

      <RemindModal
        open={reminding !== null}
        request={reminding}
        onClose={() => setReminding(null)}
        onRemind={register.remind}
      />

      <WaiveModal
        open={waiving !== null}
        request={waiving}
        onClose={() => setWaiving(null)}
        onWaive={async (reason) => {
          if (!waiving) return;
          await register.waive(waiving.id, reason);
          setWaiving(null);
          toast.push({ title: "No longer asking for it", tone: "success" });
        }}
      />

      <EmployeeFileDrawer
        employeeId={openFile}
        onClose={() => setOpenFile(null)}
        onChanged={() => void register.reload()}
      />
    </>
  );
}
