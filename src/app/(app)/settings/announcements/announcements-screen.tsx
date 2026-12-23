"use client";

import { useState } from "react";
import {
  ArrowDownToLine,
  Eye,
  LayoutDashboard,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  FilterBar,
  LoadState,
  RowActions,
  SegmentedControl,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  DELETE_EFFECT,
  audienceLabel,
  type ApiAnnouncement,
} from "@/lib/api/announcements";
import { sourceNote } from "@/lib/demo";
import { useCan } from "@/lib/permissions";
import {
  useAnnouncementMutations,
  useAnnouncements,
} from "@/lib/store/announcements";
import { useDepartments } from "@/lib/store/departments";
import { useSession } from "@/lib/store/session";
import { formatDay } from "@/lib/time";
import { refusalText } from "../setting-rows";
import { AnnouncementForm, type Draft } from "./announcement-form";
import { ReadersDrawer } from "./readers-drawer";

/**
 * The noticeboard, from the side that writes it.
 *
 * ## Why this lives in Settings and not under People
 *
 * Its two nearest neighbours in this product are both here: `/settings/policies`
 * is the company telling staff what the rules are, `/settings/knowledge` is the
 * company answering their questions, and a notice is the company telling them
 * something once. All three are governed by `MANAGE_SETTINGS` — the permission
 * that already means "may speak for the company" — and gating this on the same
 * one avoids inventing a `MANAGE_ANNOUNCEMENTS` that, on the day it shipped,
 * nobody would hold and therefore nobody could grant (the permissions module
 * refuses to grant what the granter does not have).
 *
 * People is the register of records **about individuals** — a directory, a file,
 * a leaver. A notice is about nobody in particular, and filing it there would put
 * "everybody" in a list of names.
 *
 * ## Three states, and the middle one is the reason this screen exists
 *
 * A notice is a draft, live, or **published and expired** — live on the row and
 * invisible to staff, because its date has passed. Nothing but the `expired` flag
 * says so, and without surfacing it an editor sees a healthy board while nobody
 * is reading half of it. So a notice that has come down says so, with its date, in
 * the same list rather than being quietly filtered away.
 *
 * ## Publishing and deleting are asked about; editing is not
 *
 * Editing a live notice is the correction people need most (the wrong date on the
 * closure notice), so it saves without a dialog. Publishing emails people, taking
 * one down changes what everybody sees, and deleting is the one hard delete in this
 * product: each gets a dialog that names the consequence rather than asking "are
 * you sure?".
 */

type Filter = "all" | "published" | "draft";

/** The acts that are asked about before they are done. */
type Asking = {
  act: "publish" | "take-down" | "delete";
  notice: ApiAnnouncement;
};

export function AnnouncementsScreen() {
  const { isConnected } = useSession();
  const canManage = useCan("MANAGE_SETTINGS");

  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const looking = search.trim();

  const board = useAnnouncements({
    status: filter,
    pageSize: 50,
    sort: "createdAt",
    order: "desc",
    ...(looking ? { q: looking } : {}),
  });
  const mutations = useAnnouncementMutations();
  const departments = useDepartments();

  const [writing, setWriting] = useState(false);
  const editing = useOpened<ApiAnnouncement>();
  const reading = useOpened<ApiAnnouncement>();
  const asking = useOpened<Asking>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* Only the departments somebody can actually address. An archived one has
     nobody in it — the API refuses it and names the reason — so offering it in
     the picker would be offering a refusal. */
  const pickable = departments.flat
    .filter((department) => !department.archived)
    .map((department) => ({ id: department.id, name: department.name }));

  /*
   * Somebody who cannot post a notice cannot read this list either:
   * `GET /announcements` is `MANAGE_SETTINGS`. What they can read is the board
   * itself, which every signed-in person may see, so this says where that is
   * rather than describing a permission.
   *
   * After the hooks, never before: a hook cannot be called conditionally, and
   * the request is stopped in `useAnnouncements` for that reason.
   */
  if (isConnected && !canManage) {
    return (
      <>
        <PageHeader
          title="Noticeboard"
          breadcrumb={[{ href: "/settings", label: "Settings" }]}
        />
        <PageBody>
          <EmptyState
            plain
            title="Writing notices is not part of your access"
            description="The notices themselves are on your home page."
            action={
              <ButtonLink href="/dashboard" variant="accent">
                Read the noticeboard
              </ButtonLink>
            }
          />
        </PageBody>
      </>
    );
  }

  const editable = canManage && board.editable;
  const empty =
    !board.loading &&
    !board.error &&
    board.announcements.length === 0 &&
    !looking &&
    filter === "all";
  const note = sourceNote(board.source === "api");

  const ask = (act: Asking["act"], notice: ApiAnnouncement) => {
    setRefused(null);
    asking.show({ act, notice });
  };

  const confirm = async () => {
    if (!asking.about) return;
    const { act, notice } = asking.about;
    setBusy(true);
    setRefused(null);
    try {
      if (act === "publish") await mutations.publish(notice.id);
      else if (act === "take-down") await mutations.unpublish(notice.id);
      else await mutations.remove(notice.id);
      board.reload();
      asking.close();
    } catch (caught) {
      setRefused(refusalText(caught));
    } finally {
      setBusy(false);
    }
  };

  const write = (
    <Button variant="accent" onClick={() => setWriting(true)}>
      <Plus aria-hidden="true" className="size-4" />
      Write a notice
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Noticeboard"
        breadcrumb={[{ href: "/settings", label: "Settings" }]}
        {...(note ? { subline: note } : {})}
        action={
          <div className="flex items-center gap-2">
            {editable && !empty && write}
            <RowActions
              label="More on the noticeboard"
              items={[
                {
                  label: "See it as staff do",
                  icon: <LayoutDashboard />,
                  href: "/dashboard",
                },
              ]}
            />
          </div>
        }
      />

      <PageBody className="flex flex-col gap-5">
        {!empty && (
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Find a notice"
            searchLabel="Find a notice by title or wording"
            applied={[]}
            actions={
              <SegmentedControl<Filter>
                label="Which notices to show"
                options={[
                  { value: "all", label: "All" },
                  { value: "published", label: "Published" },
                  { value: "draft", label: "Drafts" },
                ]}
                value={filter}
                onChange={setFilter}
              />
            }
          />
        )}

        <LoadState
          loading={board.loading}
          error={board.error}
          subject="the noticeboard"
          onRetry={board.reload}
          hasData={board.announcements.length > 0}
          skeleton="table"
        >
          {board.announcements.length === 0 ? (
            <EmptyState
              plain
              title={
                looking
                  ? "No notice matches that"
                  : filter === "draft"
                    ? "No drafts"
                    : filter === "published"
                      ? "Nothing published"
                      : "Nothing on the noticeboard yet"
              }
              action={empty && editable ? write : undefined}
            />
          ) : (
            <>
              <TableWrap caption="Every notice, newest first, with who it is for and whether it is on the board">
                <THead>
                  <TH>Notice</TH>
                  <TH className="max-sm:hidden">For</TH>
                  <TH className="max-sm:hidden">Status</TH>
                  {editable && (
                    <TH align="right">
                      <span className="sr-only">Actions</span>
                    </TH>
                  )}
                </THead>
                <TBody>
                  {board.announcements.map((notice) => {
                    const audience = audienceLabel(
                      notice.audience,
                      notice.departmentNames,
                      notice.employeeNames ?? [],
                    );
                    /* A draft has no readers (the API refuses its list with a
                       409), so its row opens the wording instead. */
                    const open = () =>
                      notice.published
                        ? reading.show(notice)
                        : editing.show(notice);
                    return (
                      <TR
                        key={notice.id}
                        {...(editable
                          ? { interactive: true, onClick: rowClick(open) }
                          : {})}
                      >
                        <TDPrimary
                          title={
                            <span className="flex flex-wrap items-baseline gap-x-2">
                              {notice.title}
                              {notice.mandatory && <Mark>Must read</Mark>}
                              {notice.pinned && <Mark>Pinned</Mark>}
                            </span>
                          }
                          subtitle={
                            <>
                              <span className="line-clamp-1">
                                {firstLine(notice.body)}
                              </span>
                              <span className="mt-1 flex flex-wrap items-center gap-x-3 sm:hidden">
                                <State notice={notice} />
                                <span>{audience}</span>
                              </span>
                            </>
                          }
                        />
                        <TD className="text-muted max-sm:hidden">{audience}</TD>
                        <TD className="whitespace-nowrap max-sm:hidden">
                          <State notice={notice} />
                        </TD>
                        {editable && (
                          <TD align="right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!notice.published && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => ask("publish", notice)}
                                >
                                  Publish
                                </Button>
                              )}
                              <RowActions
                                label={`More actions for ${notice.title}`}
                                items={[
                                  /* An expired one still offers it: the final
                                     rate is what HR asks about afterwards. */
                                  {
                                    label: "Who has read it",
                                    icon: <Eye />,
                                    available: notice.published,
                                    onSelect: () => reading.show(notice),
                                  },
                                  {
                                    label: "Edit",
                                    icon: <Pencil />,
                                    onSelect: () => editing.show(notice),
                                  },
                                  {
                                    label: "Take it down",
                                    icon: <ArrowDownToLine />,
                                    available: notice.published,
                                    onSelect: () => ask("take-down", notice),
                                  },
                                  "separator",
                                  {
                                    label: "Delete",
                                    icon: <Trash2 />,
                                    tone: "danger",
                                    onSelect: () => ask("delete", notice),
                                  },
                                ]}
                              />
                            </div>
                          </TD>
                        )}
                      </TR>
                    );
                  })}
                </TBody>
              </TableWrap>
              {board.total > board.announcements.length && (
                <p className="mt-3 text-body-sm text-muted">
                  Showing {board.announcements.length} of {board.total}. Search
                  to find an older one.
                </p>
              )}
            </>
          )}
        </LoadState>
      </PageBody>

      <AnnouncementForm
        open={writing}
        departments={pickable}
        onClose={() => setWriting(false)}
        onSave={async (draft, publish) => {
          await mutations.create(bodyFrom(draft, publish));
          board.reload();
          setWriting(false);
        }}
      />

      {editing.about && (
        <AnnouncementForm
          key={editing.key}
          open={editing.open}
          notice={editing.about}
          departments={pickable}
          onClose={editing.close}
          onSave={async (draft, publish) => {
            const target = editing.about;
            if (!target) return;
            await mutations.update(target.id, {
              title: draft.title,
              body: draft.body,
              audience: draft.audience,
              departmentIds: draft.departmentIds,
              employeeIds: draft.employeeIds,
              ...(draft.image === undefined ? {} : { image: draft.image }),
              pinned: draft.pinned,
              /* Only when it moved. The API records a change to it as an event
                 of its own and says nothing about a repeat, so this is not for
                 its sake; it keeps the edit's own record to what was actually
                 changed. */
              ...(draft.mandatory !== target.mandatory
                ? { mandatory: draft.mandatory }
                : {}),
              /* An empty date clears it. `null` and absent mean different things
                 to the API, and this is the one that means "clear". */
              expiresOn: draft.expiresOn === "" ? null : draft.expiresOn,
            });
            /* The edit stands whether or not the publish is asked for or
               refused, so the list is read again either way. */
            board.reload();
            /* Two calls, because they are two acts: publishing has its own
               refusals (an archived department, a date already past). */
            if (publish) {
              await mutations.publish(target.id);
              board.reload();
            }
            editing.close();
          }}
        />
      )}

      {/* Read-only, and only ever opened from a published row. */}
      <ReadersDrawer
        notice={reading.open ? reading.about : null}
        onClose={reading.close}
      />

      {asking.about && (
        <ConfirmDialog
          key={asking.key}
          open={asking.open}
          onClose={asking.close}
          loading={busy}
          {...(refused ? { notice: refused } : {})}
          {...QUESTIONS[asking.about.act](asking.about.notice)}
          onConfirm={() => void confirm()}
        />
      )}
    </>
  );
}

/** What each act does, in the words of the notice it is done to. */
const QUESTIONS: Record<
  Asking["act"],
  (notice: ApiAnnouncement) => {
    title: string;
    confirmLabel: string;
    body: string;
    tone: "primary" | "danger";
  }
> = {
  publish: (notice) => ({
    title: `Publish “${notice.title}”?`,
    confirmLabel: "Publish it",
    tone: "primary",
    body: `${reachSentence(notice)} on their home page, and it goes to them by email.`,
  }),
  /* Reversible, and the dialog says so. It changes what every member of staff
     sees, so it is asked first. */
  "take-down": (notice) => ({
    title: `Take “${notice.title}” off the board?`,
    confirmLabel: "Take it down",
    tone: "primary",
    body: "Staff stop seeing it straight away. The wording is kept as a draft, so you can publish it again.",
  }),
  delete: (notice) => ({
    title: `Delete “${notice.title}”?`,
    confirmLabel: "Delete it",
    tone: "danger",
    body: notice.published
      ? `It comes off everybody’s home page. ${DELETE_EFFECT}`
      : DELETE_EFFECT,
  }),
};

/* -------------------------------------------------------------------------- */

/** "Must read", "Pinned": a fact beside the title, not a badge. */
function Mark({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-body-sm font-normal text-muted">{children}</span>
  );
}

/**
 * Draft state and expiry are separate facts and both are shown.
 *
 * "Published" on a notice whose date has passed is technically true and
 * practically a lie — nobody is reading it. That is why `expired` exists on the
 * API shape.
 */
function State({ notice }: { notice: ApiAnnouncement }) {
  if (!notice.published) return <StatusLine tone="quiet">Draft</StatusLine>;
  if (notice.expired) {
    return (
      <StatusLine tone="quiet">
        Came down
        {notice.expiresOn ? ` after ${formatDay(notice.expiresOn)}` : ""}
      </StatusLine>
    );
  }
  return (
    <StatusLine tone="good">
      {notice.expiresOn
        ? `On the board until ${formatDay(notice.expiresOn)}`
        : "On the board"}
    </StatusLine>
  );
}

function bodyFrom(draft: Draft, publish: boolean) {
  return {
    title: draft.title,
    body: draft.body,
    audience: draft.audience,
    departmentIds: draft.departmentIds,
    employeeIds: draft.employeeIds,
    ...(draft.image ? { image: draft.image } : {}),
    pinned: draft.pinned,
    mandatory: draft.mandatory,
    publish,
    ...(draft.expiresOn ? { expiresOn: draft.expiresOn } : {}),
  };
}

/** Who sees it once it is published, as the start of a sentence. */
function reachSentence(notice: ApiAnnouncement): string {
  if (notice.audience === "EVERYONE") return "Everybody sees it";
  const names =
    notice.audience === "PEOPLE"
      ? (notice.employeeNames ?? [])
      : notice.departmentNames;
  if (names.length === 0) return "The people it is for see it";
  return notice.audience === "PEOPLE"
    ? `Only ${names.join(", ")} will see it`
    : `Only people in ${names.join(", ")} see it`;
}

/** The first line of the wording, for the row's subtitle. */
function firstLine(body: string): string {
  return (
    body.split("\n").find((candidate) => candidate.trim().length > 0) ?? ""
  );
}
