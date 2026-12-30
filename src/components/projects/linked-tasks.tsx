"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, X } from "lucide-react";
import { Button, IconButton, Input, Select } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  projectsApi,
  type IssueLink,
  type IssueSearchHit,
  type LinkChoice,
} from "@/lib/api/projects";
import { StatusPill } from "./glyphs";
import { PanelHeading, QUIET_ADD } from "./panel-parts";
import { useProject } from "./project-context";

/**
 * The choices in the order people read them, with what the API is sent.
 *
 * `IMPLEMENTS` / `IMPLEMENTED_BY` ("Front end for" / "Back end for") are not
 * offered: they are a software team's words. A link already stored with one of
 * them still shows, under the label the API sends with it.
 */
export const LINK_CHOICES: { label: string; value: LinkChoice }[] = [
  { label: "Relates to", value: "RELATES" },
  { label: "Blocks", value: "BLOCKS" },
  { label: "Blocked by", value: "BLOCKED_BY" },
  { label: "Duplicates", value: "DUPLICATES" },
  { label: "Duplicated by", value: "DUPLICATED_BY" },
];

const capital = (text: string) =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : text;

/**
 * The server's own words, except for the ones it is told how to phrase. A 404
 * means "no such task" only when adding; on remove it means the link is gone.
 */
function explain(error: unknown, path: "add" | "remove" = "add"): string {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return path === "remove"
        ? "That link was already removed."
        : "No task with that key that you can open";
    }
    if (error.status === 409) return "These tasks are already linked that way";
    return error.message;
  }
  return "Something went wrong. Try again.";
}

/**
 * The tasks this one is linked to, and a way to add or remove a link. With none
 * it is only the way to add one, beside the panel's other "add" buttons.
 *
 * Loaded from the API on its own, not from the project's store: a link can reach
 * into another project, and the other task is only named when the reader may open
 * it (otherwise the row says "A task you can't open"). Editing a link's reason is
 * not offered here; the API supports it.
 */
/**
 * A key that may be a task on somebody's own list (`MY-4`). A link does not say,
 * and a board made before `MY` was reserved can carry it too, so such a task
 * opens through `/projects/tasks/:id`, which asks the API and sends a board task
 * on to its board.
 */
const isPersonalKey = (key: string) => /^MY-\d+$/.test(key);

export function LinkedTasks({
  issueId,
  onChanged,
}: {
  issueId: string;
  /** Called after a link is added or removed, so the history can catch up. */
  onChanged?: () => void;
}) {
  const { project, canWork, openIssue, issueByKey } = useProject();
  const router = useRouter();
  const base = useId();
  const [links, setLinks] = useState<IssueLink[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<LinkChoice>("RELATES");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<IssueSearchHit[]>([]);
  const [picked, setPicked] = useState<IssueSearchHit | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    projectsApi
      .links(issueId, controller.signal)
      .then(setLinks)
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [issueId]);

  const search = useCallback(
    (text: string) => {
      setQuery(text);
      const seq = ++searchSeq.current;
      if (text.trim().length < 2) {
        setHits([]);
        return;
      }
      projectsApi
        .searchIssues(text.trim())
        .then((found) => {
          if (seq === searchSeq.current)
            setHits(found.filter((h) => h.id !== issueId));
        })
        .catch(() => {
          if (seq === searchSeq.current) setHits([]);
        });
    },
    [issueId],
  );

  async function add() {
    if (!picked || busy) return;
    setBusy(true);
    setAddError(null);
    try {
      const reason = note.trim();
      const created = await projectsApi.addLink(issueId, {
        toIssueKey: picked.key,
        type,
        ...(reason ? { note: reason } : {}),
      });
      setLinks((current) => [...(current ?? []), created]);
      setPicked(null);
      setQuery("");
      setHits([]);
      setNote("");
      setAdding(false);
      onChanged?.();
    } catch (error) {
      setAddError(explain(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove(link: IssueLink) {
    setRemoveError(null);
    try {
      await projectsApi.removeLink(link.id);
      setLinks((current) => (current ?? []).filter((l) => l.id !== link.id));
      onChanged?.();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setLinks((current) => (current ?? []).filter((l) => l.id !== link.id));
        onChanged?.();
      }
      setRemoveError(explain(error, "remove"));
    }
  }

  const rows = links ?? [];
  const offerAdd = canWork && !adding && (
    <button type="button" onClick={() => setAdding(true)} className={QUIET_ADD}>
      <Link2 aria-hidden="true" className="size-4" />
      Link a task
    </button>
  );

  /* While they load nothing is said: there usually are none. */
  if (rows.length === 0 && !adding && !loadError && !removeError) {
    return offerAdd ? <div className="order-2">{offerAdd}</div> : null;
  }

  return (
    <section aria-labelledby={`${base}-links`} className="order-1 w-full">
      <PanelHeading id={`${base}-links`} action={offerAdd}>
        Linked tasks
      </PanelHeading>
      {loadError && (
        <p className="text-body-sm text-muted">
          Couldn&apos;t load linked tasks.
        </p>
      )}
      <ul className="divide-y divide-line">
        {rows.map((link) => {
          const other = link.other;
          return (
            <li key={link.id} className="flex items-center gap-2.5 py-2">
              <div className="min-w-0 flex-1 text-body-sm text-ink">
                <span className="text-muted">{capital(link.label)}</span>{" "}
                {other.hidden ? (
                  <span className="text-muted">A task you can&apos;t open</span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        /* The project screen only opens keys from its own
                           project, so another project's task is reached
                           through that project's page. A personal task has
                           no page of its list: it opens by id. */
                        other.projectId === project.id &&
                        (!isPersonalKey(other.key) || issueByKey.has(other.key))
                          ? openIssue({ key: other.key })
                          : isPersonalKey(other.key)
                            ? router.push(`/projects/tasks/${other.id}`)
                            : router.push(
                                `/projects/${other.projectId}?issue=${encodeURIComponent(other.key)}`,
                              )
                      }
                      className="text-left font-medium text-ink underline-offset-4 hover:underline"
                    >
                      <span className="sr-only">{other.key}: </span>
                      {other.title}
                    </button>
                    {other.projectId !== project.id && (
                      <span className="text-meta text-muted">
                        {" "}
                        in {other.projectName}
                      </span>
                    )}
                  </>
                )}
                {link.note && (
                  <p className="mt-0.5 text-meta text-muted">{link.note}</p>
                )}
              </div>
              {!other.hidden && (
                <StatusPill
                  status={{
                    name: other.statusName,
                    category: other.statusCategory,
                  }}
                  className="hidden sm:inline-flex"
                />
              )}
              {canWork && (
                <IconButton
                  label={
                    other.hidden
                      ? "Remove this link"
                      : `Remove link to ${other.key}`
                  }
                  size="sm"
                  onClick={() => void remove(link)}
                >
                  <X className="size-4" />
                </IconButton>
              )}
            </li>
          );
        })}
        {adding && (
          <li className="space-y-2 py-2">
            <div className="flex flex-wrap gap-2">
              <Select
                aria-label="Link type"
                value={type}
                onChange={(event) => setType(event.target.value as LinkChoice)}
                className="h-9 w-40"
              >
                {LINK_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
              {picked ? (
                <div className="flex min-w-0 flex-1 items-center gap-2 text-body-sm">
                  <span className="tabular text-meta font-medium text-muted">
                    {picked.key}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {picked.title}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setPicked(null)}
                  >
                    Change
                  </Button>
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <Input
                    value={query}
                    onChange={(event) => search(event.target.value)}
                    autoFocus
                    className="h-9"
                    placeholder="Find a task"
                    aria-label="Find a task"
                    autoComplete="off"
                  />
                </div>
              )}
            </div>
            {!picked && hits.length > 0 && (
              <ul className="rounded-md border border-line p-1">
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPicked(hit);
                        setHits([]);
                      }}
                      className="flex min-h-9 w-full items-baseline gap-2 rounded-sm px-2 py-1.5 text-left text-body-sm hover:bg-canvas"
                    >
                      <span className="tabular text-meta font-medium text-muted">
                        {hit.key}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {hit.title}
                      </span>
                      <span className="text-meta text-muted">
                        {hit.projectName}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {picked && (
                <Input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Why (optional)"
                  aria-label="Reason"
                  autoComplete="off"
                  maxLength={300}
                  className="h-9 min-w-40 flex-1"
                />
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setAdding(false);
                  setPicked(null);
                  setHits([]);
                  setQuery("");
                  setNote("");
                  setAddError(null);
                }}
              >
                Cancel
              </Button>
              {picked && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy}
                  onClick={() => void add()}
                >
                  Link
                </Button>
              )}
            </div>
            {addError && (
              <p role="alert" className="text-body-sm text-ink">
                {addError}
              </p>
            )}
          </li>
        )}
      </ul>
      {removeError && (
        <p role="alert" className="text-body-sm text-ink">
          {removeError}
        </p>
      )}
    </section>
  );
}
