"use client";

import { useMemo, useState } from "react";
import { Eye, Pencil, Plus, UserMinus } from "lucide-react";
import {
  Avatar,
  Button,
  ConfirmDialog,
  FilterBar,
  LoadState,
  RowActions,
  Skeleton,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import { LoadMore } from "@/components/portal/load-more";
import { useProgram } from "@/components/projects/program-context";
import type { ProgramLevel } from "@/lib/projects/access";
import type { ProgramPerson } from "@/lib/projects/programs";
import { LEVEL_LABEL, LEVEL_SENTENCE, PROGRAM } from "@/lib/projects/terms";
import { useProgramPeople } from "@/lib/store/programs";
import { AddPeopleDialog } from "./add-people-dialog";

/** How many people the list draws at a time; the rest come with "Load more". */
const PEOPLE_PAGE = 50;
/** A list this short is read at a glance: no search box over it. */
const SEARCH_FROM = 12;

const SM = "hidden sm:table-cell";

/**
 * Who has access to a program, and at what level. For its lead and for people who
 * manage records: the API refuses the list to anybody else, so the tab is absent
 * for them, not greyed out.
 *
 * One list, and one button that adds to it. Changing a level or taking somebody
 * off is in the row's own menu; the row then says the new answer, or goes. A
 * change the API refuses is put back and said.
 */
export function PeopleView() {
  const { program, actions } = useProgram();
  const list = useProgramPeople(program.id, program.canManage);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ProgramPerson | null>(null);
  const [shown, setShown] = useState<ProgramPerson | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  if (removing && removing !== shown) setShown(removing);
  const data = list.data;

  /* The API sends up to a thousand names. The list draws fifty at a time, with a
     search over all of them, so a large program is not a thousand rows on a page. */
  const [take, setTake] = useState(PEOPLE_PAGE);
  const [search, setSearch] = useState("");
  const matching = useMemo(() => {
    const everyone = data?.people ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return everyone;
    return everyone.filter((p) =>
      `${p.name} ${p.jobTitle ?? ""} ${p.departmentName ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [data, search]);
  const visible = matching.slice(0, take);

  /* Nothing is said when it works: the row goes. */
  async function confirmRemove() {
    if (!removing) return;
    setRemovingBusy(true);
    await actions.removePerson(program, {
      employeeId: removing.employeeId,
      name: removing.name,
    });
    setRemovingBusy(false);
    setRemoving(null);
  }

  const setLevel = (person: ProgramPerson, level: ProgramLevel) =>
    void actions.setLevel(
      program,
      { employeeId: person.employeeId, name: person.name },
      level,
    );

  const addButton = (
    <Button variant="outline" onClick={() => setAdding(true)}>
      <Plus aria-hidden="true" className="size-4" />
      Add people
    </Button>
  );

  return (
    <>
      <LoadState
        loading={list.status === "loading"}
        error={list.status === "error" ? list.error : null}
        subject="the people"
        onRetry={list.reload}
        skeleton={
          <div className="space-y-2">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-12" />
            ))}
          </div>
        }
      >
        {data && (
          <div className="space-y-4">
            {data.people.length >= SEARCH_FROM ? (
              <FilterBar
                search={search}
                onSearchChange={(value) => {
                  setSearch(value);
                  setTake(PEOPLE_PAGE);
                }}
                searchPlaceholder="Search people"
                searchLabel="Search the people with access by name, job or department"
                actions={addButton}
              />
            ) : (
              <div className="flex justify-end">{addButton}</div>
            )}
            <TableWrap caption={`People in ${program.name}`}>
              <THead>
                <TH>Person</TH>
                <TH className={SM}>Department</TH>
                <TH className={SM}>
                  <span className="inline-flex items-center gap-1.5">
                    Access
                    <InfoTooltip
                      label="What each level can do"
                      text={(["READ", "WRITE", "LEAD"] as const)
                        .map(
                          (level) =>
                            `${LEVEL_LABEL[level]}: ${LEVEL_SENTENCE[level]}`,
                        )
                        .join("\n")}
                    />
                  </span>
                </TH>
                <TH className="w-12">
                  <span className="sr-only">More</span>
                </TH>
              </THead>
              <TBody>
                {!search.trim() && (
                  <PersonRow
                    employeeId={data.lead.id}
                    name={data.lead.name}
                    access={LEVEL_LABEL.LEAD}
                  />
                )}
                {visible.map((person) => (
                  <PersonRow
                    key={person.employeeId}
                    employeeId={person.employeeId}
                    name={person.name}
                    jobTitle={person.jobTitle}
                    department={person.departmentName}
                    access={LEVEL_LABEL[person.level]}
                    menu={
                      <RowActions
                        label={`More actions for ${person.name}`}
                        items={[
                          {
                            label: `Change to ${LEVEL_LABEL.WRITE.toLowerCase()}`,
                            icon: <Pencil aria-hidden="true" />,
                            onSelect: () => setLevel(person, "WRITE"),
                            available: person.level !== "WRITE",
                          },
                          {
                            label: `Change to ${LEVEL_LABEL.READ.toLowerCase()} only`,
                            icon: <Eye aria-hidden="true" />,
                            onSelect: () => setLevel(person, "READ"),
                            available: person.level !== "READ",
                          },
                          {
                            label: `Remove from ${PROGRAM.one}`,
                            icon: <UserMinus aria-hidden="true" />,
                            tone: "danger",
                            onSelect: () => setRemoving(person),
                          },
                        ]}
                      />
                    }
                  />
                ))}
              </TBody>
            </TableWrap>
            {data.people.length > 0 && matching.length === 0 && (
              <p className="text-body-sm text-muted">Nobody matches.</p>
            )}
            {matching.length > PEOPLE_PAGE && (
              <LoadMore
                shown={visible.length}
                total={matching.length}
                noun={["person", "people"]}
                hasMore={visible.length < matching.length}
                loading={false}
                error={null}
                onLoadMore={() => setTake((n) => n + PEOPLE_PAGE)}
              />
            )}
          </div>
        )}
      </LoadState>

      <AddPeopleDialog open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => void confirmRemove()}
        title={`Remove ${shown?.name ?? "this person"}?`}
        body={`They stop seeing the projects in ${program.name}, unless they are a member of one. Their tasks stay where they are.`}
        confirmLabel="Remove"
        loading={removingBusy}
      />
    </>
  );
}

function PersonRow({
  name,
  jobTitle,
  department,
  access,
  menu,
  employeeId,
}: {
  employeeId: string;
  name: string;
  jobTitle?: string;
  department?: string | null;
  access: string;
  /** Left out for the lead, who is changed by editing the program. */
  menu?: React.ReactNode;
}) {
  return (
    <TR>
      <TD className="w-full max-w-0">
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={name} employeeId={employeeId} size="sm" />
          <span className="min-w-0">
            <span className="block truncate font-medium text-ink">{name}</span>
            {jobTitle && (
              <span className="block truncate text-meta text-muted">
                {jobTitle}
              </span>
            )}
            <span className="block text-meta text-muted sm:hidden">
              {access}
            </span>
          </span>
        </span>
      </TD>
      <TD className={`${SM} whitespace-nowrap text-muted`}>
        {department ?? ""}
      </TD>
      <TD className={`${SM} whitespace-nowrap`}>{access}</TD>
      <TD className="w-12 py-1.5">{menu}</TD>
    </TR>
  );
}
