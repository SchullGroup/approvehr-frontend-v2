"use client";

import { useMemo, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { projectsApi } from "@/lib/api/projects";
import { FOLLOW, FOLLOWING, TASK, UNFOLLOW } from "@/lib/projects/terms";
import type { Watcher, WatchState } from "@/lib/projects/types";
import type { People } from "@/lib/store/project-session";
import { AssigneeMenu, Named } from "./assignees";
import { PanelRow } from "./panel-parts";

const failed = (error: unknown, fallback: string) =>
  error instanceof ApiError && error.message ? error.message : fallback;

/**
 * Who hears about a task without being its assignee.
 *
 * One line of the panel, worked the way "Who" is: the names open a tick list of
 * only the people who are allowed (a board's members, or anybody in the company on
 * a personal task its owner or their leader opens), with the ones the reader may
 * not take off fixed; and Follow or Unfollow for yourself. The names changing is
 * the answer; nothing else is said.
 *
 * The API is the authority on all of it. Every route answers with the whole
 * `{ watchers, watching }`, which replaces what is shown; a refusal is shown in
 * the API's own words.
 */
export function Watchers({
  issueId,
  state: fromThread,
  meId,
  people,
  candidates,
  mayChoose,
  mayRemove,
  readOnly = false,
  onChanged,
}: {
  issueId: string;
  state: WatchState;
  meId: string | null;
  people: People;
  /** Who the picker may offer. */
  candidates: readonly string[];
  /** Whether the reader may add somebody else. */
  mayChoose: boolean;
  /** Whether the reader may take this watcher off (yourself included). */
  mayRemove: (watcher: Watcher) => boolean;
  /**
   * Somebody who can read the task and change nothing: following is a change, so
   * the button and every remove control are absent, and the list is only read.
   */
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [state, setState] = useState(fromThread);
  const [seen, setSeen] = useState(fromThread);
  if (seen !== fromThread) {
    setSeen(fromThread);
    setState(fromThread);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { watchers, watching } = state;

  async function run(call: () => Promise<WatchState>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      const next = await call();
      setState(next);
      onChanged?.();
    } catch (caught) {
      setError(failed(caught, fallback));
    } finally {
      setBusy(false);
    }
  }

  const toggle = () =>
    watching
      ? run(() => projectsApi.unwatch(issueId), "Could not stop following")
      : run(
          () => projectsApi.watch(issueId),
          `Could not follow this ${TASK.one}`,
        );

  const change = (next: string[]) => {
    const added = next.find((id) => !watchers.some((w) => w.id === id));
    if (added) {
      void run(
        () => projectsApi.addWatcher(issueId, added),
        "Could not add that person",
      );
      return;
    }
    const gone = watchers.find((w) => !next.includes(w.id));
    if (!gone) return;
    void run(
      () =>
        gone.id === meId
          ? projectsApi.unwatch(issueId)
          : projectsApi.removeWatcher(issueId, gone.id),
      `Could not remove ${gone.name}`,
    );
  };

  /* A follower's name comes with them: the reader's own list of people may not
     have everybody who can see this task. */
  const named = useMemo<People>(
    () => ({
      ...people,
      nameOf: (id) =>
        watchers.find((w) => w.id === id)?.name ?? people.nameOf(id),
    }),
    [people, watchers],
  );
  const ids = watchers.map((w) => w.id);
  const fixed = watchers.filter((w) => !mayRemove(w)).map((w) => w.id);
  /* Yourself is Follow and Unfollow, beside the list. */
  const offered = [
    ...ids,
    ...(mayChoose
      ? candidates.filter((id) => id !== meId && !ids.includes(id))
      : []),
  ];
  const mayChange = !readOnly && (mayChoose || fixed.length < ids.length);

  return (
    <PanelRow label={FOLLOWING}>
      {mayChange && offered.length > 0 ? (
        <AssigneeMenu
          look="words"
          people={named}
          value={ids}
          candidates={offered}
          locked={fixed}
          disabled={busy}
          align="start"
          label={`People following this ${TASK.one}`}
          onChange={change}
        />
      ) : (
        <Named people={named} ids={ids} />
      )}
      {meId && !readOnly && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggle()}
          className="text-accent-text underline-offset-4 hover:underline disabled:opacity-60"
        >
          {watching ? UNFOLLOW : FOLLOW}
        </button>
      )}
      {error && (
        <p role="alert" className="w-full pb-1">
          {error}
        </p>
      )}
    </PanelRow>
  );
}
