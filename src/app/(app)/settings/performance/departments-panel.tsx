"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import {
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  EmptyState,
  LoadState,
  useToast,
} from "@/components/ui";
import { StructureEditor } from "@/components/performance/structure-editor";
import type {
  ApiDepartmentWeights,
  ApiDepartmentWeightsState,
} from "@/lib/api/department-weights";
import type { ApiStructureBody } from "@/lib/api/performance";
import {
  BACK_LABEL,
  DEPARTMENTS_INTRO,
  OPEN_LABEL,
  RESET_BODY,
  RESET_CONFIRM,
  RESET_LABEL,
  archivedReason,
  departmentBody,
  departmentRows,
  departmentStructure,
  followsParentReason,
  followsReason,
  giveOwnLabel,
  keepFollowingLabel,
  peopleLabel,
  resetDoneTitle,
  resetTitle,
  savedTitle,
  stateWords,
  unavailableMap,
  STATE_ARCHIVED,
} from "@/lib/performance/department-weights";
import { showsSubsections } from "@/lib/performance/subsections-wording";
import { useCan } from "@/lib/permissions";
import { useDepartmentWeights } from "@/lib/store/department-weights";
import { useFeatureSettings } from "@/lib/store/features";
import { actionMessage } from "@/lib/use-action";
import { FollowParentCard } from "./follow-parent-card";
import { KeepStartingDepartmentCard } from "./keep-starting-department-card";
import { NOT_ON_SERVER, NO_SERVER, READ_ONLY_MANY } from "./setting-copy";

/**
 * The Departments tab: which departments follow the company's weights, which have weights of their own,
 * and the one place a department's own set is written.
 *
 * ## What it draws, and who writes the words
 *
 * A list of the departments the server sends, each with how many people are in it, **Follows the
 * company** or **Own weights** (and **Differs from the company** only where the server says it does),
 * and the server's own sentence about it. A sub-department sits under its parent, and is drawn as
 * following it (**Follows Sales**) only where the server says so (`state: "PARENT"`, with the company's
 * switch on); nothing here walks the tree. Nothing here compares or ranks departments. The sentence about scores being less comparable is the
 * server's, drawn as it came.
 *
 * ## One department at a time, on the same page
 *
 * Opening a department swaps the list for that department's weights: what it is scored on, in the same
 * editor as the company's (`StructureEditor`), with **worked out from** shown and not chosen, because it
 * is the company's. A department that follows the company shows the company's weights read only, and
 * **Give X its own weights** starts a set from them. A department with a set of its own is editable, and
 * **Use the company's weights** takes it back. The page is a new form every time a department is opened,
 * because the editor is only mounted while one is.
 *
 * ## Three states that are not "every department follows the company"
 *
 * Loading, failed, a server that predates department weights and no server at all each have their own
 * line (`LoadState`, `NOT_ON_SERVER`, `NO_SERVER`) and none draws a list.
 */
export function DepartmentsPanel({ connected }: { connected: boolean }) {
  const departments = useDepartmentWeights();
  const features = useFeatureSettings();
  const { view } = departments;
  /* Open by id, never by object, so a re-read of the list does not close what is being edited. */
  const [openId, setOpenId] = useState<string | null>(null);

  if (!connected || !departments.connected) {
    return (
      <Card>
        <p className="px-5 py-4 text-body-sm text-muted">{NO_SERVER}</p>
      </Card>
    );
  }
  if (departments.predates) {
    return (
      <Card>
        <p className="px-5 py-4 text-body-sm text-muted">{NOT_ON_SERVER}</p>
      </Card>
    );
  }

  const open =
    view?.departments.find((one) => one.departmentId === openId) ?? null;

  return (
    <LoadState
      loading={departments.loading || features.loading}
      error={departments.error}
      hasData={view !== null}
      subject="the department weights"
      onRetry={departments.reload}
      skeleton="list"
    >
      {view &&
        (open ? (
          <DepartmentDetail
            key={open.departmentId}
            state={open}
            view={view}
            useSubsections={showsSubsections(features.useSubsections)}
            weightSubsections={features.weightSubsections === true}
            onBack={() => setOpenId(null)}
            actions={departments}
          />
        ) : (
          <DepartmentList
            view={view}
            connected={connected}
            onOpen={setOpenId}
            onMoverChanged={departments.reload}
          />
        ))}
    </LoadState>
  );
}

/* -------------------------------------------------------------------------- */

/** Where a department sits, by indent: static class names, because a utility has to be written out. */
const INDENT = ["pl-5", "pl-10", "pl-14", "pl-[4.5rem]"] as const;

function DepartmentList({
  view,
  connected,
  onOpen,
  onMoverChanged,
}: {
  view: ApiDepartmentWeights;
  connected: boolean;
  onOpen: (departmentId: string) => void;
  onMoverChanged: () => void;
}) {
  const rows = useMemo(
    () => departmentRows(view.departments),
    [view.departments],
  );

  return (
    <div className="flex flex-col gap-6">
      <Card className="divide-y divide-line">
        <KeepStartingDepartmentCard
          connected={connected}
          sentence={view.mover?.sentence ?? null}
          onChanged={onMoverChanged}
        />
        <FollowParentCard
          connected={connected}
          sentence={view.inheritance?.sentence ?? null}
          onChanged={onMoverChanged}
        />
      </Card>

      <Card>
        <div className="flex flex-col gap-2 border-b border-line px-5 py-3">
          <p className="text-body-sm text-muted">{DEPARTMENTS_INTRO}</p>
          {/* The server's sentence, as it came, and only where some department's set differs. */}
          {view.comparability?.sentence ? (
            <p className="text-body-sm text-ink">
              {view.comparability.sentence}
            </p>
          ) : null}
        </div>
        {rows.length === 0 ? (
          <EmptyState
            mood="start"
            title="No departments yet"
            description="Add departments under People, then come back to give any of them weights of its own."
            action={
              <ButtonLink href="/people/departments" variant="secondary">
                Open departments
              </ButtonLink>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map(({ state, depth }) => (
              <DepartmentRow
                key={state.departmentId}
                state={state}
                depth={depth}
                onOpen={onOpen}
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function DepartmentRow({
  state,
  depth,
  onOpen,
}: {
  state: ApiDepartmentWeightsState;
  depth: number;
  onOpen: (departmentId: string) => void;
}) {
  const words = [
    ...stateWords(state),
    ...(state.archived ? [STATE_ARCHIVED] : []),
  ];
  return (
    <li
      className={`flex flex-col gap-1 py-3 pr-5 ${INDENT[Math.min(depth, INDENT.length - 1)]}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="min-w-0 flex-1 basis-48 text-body-sm font-medium text-ink">
          {state.name}
          <span className="ml-2 text-meta font-normal text-muted">
            {peopleLabel(state.people)}
          </span>
        </p>
        <p className="text-body-sm text-muted">{words.join(" · ")}</p>
        <Button
          variant="secondary"
          size="sm"
          aria-label={`${OPEN_LABEL}, ${state.name}`}
          onClick={() => onOpen(state.departmentId)}
        >
          {OPEN_LABEL}
        </Button>
      </div>
      {state.sentence !== null && (
        <p className="text-body-sm text-muted">{state.sentence}</p>
      )}
      {/* What the server found wrong with a set of its own, as it came: a stale set says so here. */}
      {state.problems.map((problem) => (
        <p
          key={`${problem.code}|${problem.message}`}
          className={
            "text-body-sm " +
            (problem.severity === "BLOCKER"
              ? "text-danger-text"
              : "text-warning-text")
          }
        >
          {problem.message}
        </p>
      ))}
    </li>
  );
}

/* -------------------------------------------------------------------------- */

type Actions = ReturnType<typeof useDepartmentWeights>;

/**
 * One department: what it is scored on, and the way to change it.
 *
 * `editing` is the one decision: a department with a set of its own is edited directly; one that
 * follows the company is read only until **Give X its own weights** is pressed, which starts a set
 * from what it is scored on today and may be saved as it stands. Pressing it is the explicit choice to
 * stop following the company, and saving a set equal to the company's is allowed for that reason: the
 * server's sentence then says the two are the same today and that the department will not follow a
 * later change.
 */
function DepartmentDetail({
  state,
  view,
  useSubsections,
  weightSubsections,
  onBack,
  actions,
}: {
  state: ApiDepartmentWeightsState;
  view: ApiDepartmentWeights;
  useSubsections: boolean;
  weightSubsections: boolean;
  onBack: () => void;
  actions: Actions;
}) {
  const toast = useToast();
  const canManage = useCan("MANAGE_SETTINGS");
  const mayChange = canManage && view.editable;
  const own = state.state === "OWN";
  const [starting, setStarting] = useState(false);
  /* The editor is a new form each time a set is started, kept or taken back, so what was typed over
     one never turns up in the next. */
  const [session, setSession] = useState(0);
  const fresh = () => setSession((n) => n + 1);
  const [asking, setAsking] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  /* An archived department's set cannot be written (the server refuses it), only taken back. */
  const editing = mayChange && !state.archived && (own || starting);

  const structure = useMemo(
    () =>
      departmentStructure({
        state,
        company: view.company,
        useSubsections,
        weightSubsections,
        editing,
      }),
    [state, view.company, useSubsections, weightSubsections, editing],
  );
  const unavailable = useMemo(
    () => unavailableMap(state.unavailable),
    [state.unavailable],
  );

  const { check, save, reset } = actions;
  const departmentId = state.departmentId;
  const checkBody = useCallback(
    (body: ApiStructureBody, signal: AbortSignal) =>
      check(departmentId, departmentBody(body, unavailable), signal),
    [check, departmentId, unavailable],
  );
  const saveBody = useCallback(
    async (body: ApiStructureBody) => {
      const saved = await save(departmentId, departmentBody(body, unavailable));
      setStarting(false);
      return saved;
    },
    [save, departmentId, unavailable],
  );

  async function onReset() {
    setResetting(true);
    setProblem(null);
    try {
      await reset(departmentId);
      setAsking(false);
      setStarting(false);
      fresh();
      toast.push({ tone: "success", title: resetDoneTitle(state.name) });
    } catch (error) {
      setProblem(actionMessage(error, "that department"));
      setAsking(false);
    } finally {
      setResetting(false);
    }
  }

  const reason = !mayChange
    ? READ_ONLY_MANY
    : state.archived
      ? archivedReason(state.name)
      : !own && !starting
        ? state.follows !== null
          ? followsParentReason(state.name, state.follows.name)
          : followsReason(state.name)
        : READ_ONLY_MANY;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-col gap-3 px-5 py-4">
          <div>
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft aria-hidden="true" className="size-4" />
              {BACK_LABEL}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2
              ref={heading}
              tabIndex={-1}
              className="min-w-0 flex-1 basis-48 text-body-md font-semibold text-ink focus:outline-none"
            >
              {state.name}
            </h2>
            <p className="text-body-sm text-muted">
              {[
                ...stateWords(state),
                ...(state.archived ? [STATE_ARCHIVED] : []),
              ].join(" · ")}
              <span className="ml-2">{peopleLabel(state.people)}</span>
            </p>
          </div>
          {state.sentence !== null && (
            <p className="text-body-sm text-muted">{state.sentence}</p>
          )}
          {problem && (
            <p role="alert" className="text-body-sm text-danger-text">
              {problem}
            </p>
          )}
          {mayChange && (
            <div className="flex flex-wrap gap-2">
              {!own && !state.archived && !starting && (
                <Button
                  variant="accent"
                  onClick={() => {
                    heading.current?.focus();
                    fresh();
                    setStarting(true);
                  }}
                >
                  {giveOwnLabel(state.name)}
                </Button>
              )}
              {!own && starting && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    heading.current?.focus();
                    fresh();
                    setStarting(false);
                  }}
                >
                  {keepFollowingLabel(state)}
                </Button>
              )}
              {own && (
                <Button
                  variant="secondary"
                  onClick={() => setAsking(true)}
                  loading={resetting}
                >
                  {RESET_LABEL}
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      <StructureEditor
        key={session}
        structure={structure}
        editable={editing}
        readOnlyReason={reason}
        checkBody={checkBody}
        saveBody={saveBody}
        unavailable={unavailable}
        workedLocked
        allowUnchanged={!own && starting}
        savedTitle={savedTitle(state.name)}
      />

      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={resetTitle(state.name)}
        tone="primary"
        confirmLabel={RESET_CONFIRM}
        loading={resetting}
        onConfirm={() => void onReset()}
        body={RESET_BODY}
      />
    </div>
  );
}
