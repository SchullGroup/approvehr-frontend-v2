"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  LEDGER_TABLE,
  LoadState,
  StatusLine,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { SettingRows } from "@/components/settings/setting-rows";
import { StructureEditor } from "@/components/performance/structure-editor";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type {
  ApiDepartmentWeights,
  ApiDepartmentWeightsState,
} from "@/lib/api/department-weights";
import type { ApiStructureBody } from "@/lib/api/performance";
import {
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
import { FollowParentRow } from "./follow-parent-row";
import { KeepStartingDepartmentRow } from "./keep-starting-department-row";
import { EDITOR_BAR } from "./parts-page";
import {
  NOT_ON_SERVER,
  NO_SERVER,
  READ_ONLY_MANY,
  WEIGHTS_WHEN,
} from "./setting-copy";
import { DEPARTMENTS_HREF, SCORING_CRUMBS, departmentHref } from "./places";

const TITLE = "Departments";

/**
 * Which departments follow the company's weights, and which have weights of their own.
 *
 * The list is the answer; a department is a page of its own, where its weights are
 * read and written. A sub-department sits under its parent, and is said to follow it
 * only where the server says so: nothing here walks the tree, compares departments or
 * ranks them, and the sentence about scores being less comparable is the server's.
 *
 * Loading, failed, a server that predates department weights and no server at all each
 * have their own line, and none draws a list: none is "every department follows the
 * company".
 */
export function DepartmentsPage({ openId }: { openId: string | null }) {
  const canManage = useCan("MANAGE_SETTINGS");
  const departments = useDepartmentWeights();
  const features = useFeatureSettings();
  const { view } = departments;
  const open =
    view?.departments.find((one) => one.departmentId === openId) ?? null;

  if (open && view)
    return (
      <Department
        key={open.departmentId}
        state={open}
        view={view}
        useSubsections={showsSubsections(features.useSubsections)}
        weightSubsections={features.weightSubsections === true}
        actions={departments}
      />
    );

  return (
    <>
      <PageHeader title={TITLE} breadcrumb={SCORING_CRUMBS} />
      <PageBody className="flex flex-col gap-10">
        {!departments.connected || departments.predates ? (
          <p className="text-body-sm text-muted">
            {departments.connected ? NOT_ON_SERVER : NO_SERVER}
          </p>
        ) : (
          <LoadState
            loading={departments.loading || features.loading}
            error={departments.error}
            hasData={view !== null}
            subject="the department weights"
            onRetry={departments.reload}
            skeleton="table"
          >
            {!canManage && (
              <p className="text-body-sm text-muted">{READ_ONLY_MANY}</p>
            )}
            {view && openId !== null && (
              <p className="text-body-sm text-ink">
                That department is no longer here. These are the ones there are.
              </p>
            )}
            {view && <List view={view} onRuleChanged={departments.reload} />}
          </LoadState>
        )}
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** Where a department sits, by indent: written out, because a utility has to be. */
const INDENT = ["", "pl-5", "pl-10", "pl-14"] as const;

/** Where it stands, in the words the server's answer gives. */
const standing = (state: ApiDepartmentWeightsState): string =>
  [...stateWords(state), ...(state.archived ? [STATE_ARCHIVED] : [])].join(
    " · ",
  );

function List({
  view,
  onRuleChanged,
}: {
  view: ApiDepartmentWeights;
  onRuleChanged: () => void;
}) {
  const rows = useMemo(
    () => departmentRows(view.departments),
    [view.departments],
  );
  if (rows.length === 0)
    return (
      <EmptyState
        mood="start"
        title="No departments yet"
        description="Add departments under People, then come back to give any of them weights of its own."
        action={
          <ButtonLink href="/people/departments" variant="outline">
            Open departments
          </ButtonLink>
        }
      />
    );
  return (
    <>
      <div className="flex flex-col gap-3">
        {/* The server's sentence, as it came, and only where a set differs. */}
        {view.comparability?.sentence ? (
          <p className="text-body-sm text-body">
            {view.comparability.sentence}
          </p>
        ) : null}
        <TableWrap
          caption="Departments and the weights they are scored on"
          className={LEDGER_TABLE}
        >
          <THead>
            <TH>Department</TH>
            <TH className="max-sm:hidden">People</TH>
            <TH>Scored on</TH>
          </THead>
          <TBody>
            {rows.map(({ state, depth }) => (
              <TR key={state.departmentId}>
                <TD className="align-top text-ink">
                  <span
                    className={`block ${INDENT[Math.min(depth, INDENT.length - 1)] ?? ""}`}
                  >
                    <Link
                      href={departmentHref(state.departmentId)}
                      className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                    >
                      {state.name}
                    </Link>
                    <span className="block text-muted sm:hidden">
                      {peopleLabel(state.people)}
                    </span>
                  </span>
                </TD>
                <TD className="tabular align-top max-sm:hidden">
                  {peopleLabel(state.people)}
                </TD>
                <TD className="align-top">
                  <span className="block">{standing(state)}</span>
                  {/* "Follows the company" says all the server's sentence would. */}
                  {state.sentence !== null && state.state !== "COMPANY" && (
                    <span className="mt-0.5 block text-muted">
                      {state.sentence}
                    </span>
                  )}
                  {/* What the server found wrong with a set of its own, as it came. */}
                  {state.problems.map((problem) => (
                    <StatusLine
                      key={`${problem.code}|${problem.message}`}
                      tone="waiting"
                      className="mt-1 whitespace-normal text-ink"
                    >
                      {problem.message}
                    </StatusLine>
                  ))}
                </TD>
              </TR>
            ))}
          </TBody>
        </TableWrap>
      </div>
      <SettingRows>
        <KeepStartingDepartmentRow
          sentence={view.mover?.sentence ?? null}
          onChanged={onRuleChanged}
        />
        <FollowParentRow
          sentence={view.inheritance?.sentence ?? null}
          onChanged={onRuleChanged}
        />
      </SettingRows>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * One department: what it is scored on, and the way to change it.
 *
 * A department with a set of its own is edited directly. One that follows another is
 * read only until **Give X its own weights** is pressed, which starts a set from what
 * it is scored on today and may be saved as it stands: pressing it is the choice to
 * stop following, so saving a set equal to the company's is allowed.
 */
function Department({
  state,
  view,
  useSubsections,
  weightSubsections,
  actions,
}: {
  state: ApiDepartmentWeightsState;
  view: ApiDepartmentWeights;
  useSubsections: boolean;
  weightSubsections: boolean;
  actions: ReturnType<typeof useDepartmentWeights>;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  const mayChange = canManage && view.editable;
  const own = state.state === "OWN";
  const [starting, setStarting] = useState(false);
  /* A new form each time a set is started, kept or taken back, so what was typed over
     one never turns up in the next. */
  const [session, setSession] = useState(0);
  const [asking, setAsking] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  /* An archived department's set cannot be written (the server refuses it), only taken
     back. */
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

  const begin = (next: boolean) => {
    setSession((n) => n + 1);
    setStarting(next);
  };

  const onReset = async () => {
    setResetting(true);
    setRefused(null);
    try {
      await reset(departmentId);
      setAsking(false);
      begin(false);
    } catch (caught) {
      setRefused(actionMessage(caught, "that department"));
    } finally {
      setResetting(false);
    }
  };

  const reason = !mayChange
    ? READ_ONLY_MANY
    : state.archived
      ? archivedReason(state.name)
      : !own && !starting
        ? state.follows !== null
          ? followsParentReason(state.name, state.follows.name)
          : followsReason(state.name)
        : READ_ONLY_MANY;

  const action = !mayChange ? undefined : own ? (
    <Button
      variant="outline"
      onClick={() => {
        setRefused(null);
        setAsking(true);
      }}
    >
      {RESET_LABEL}
    </Button>
  ) : state.archived ? undefined : starting ? (
    <Button variant="outline" onClick={() => begin(false)}>
      {keepFollowingLabel(state)}
    </Button>
  ) : (
    <Button variant="accent" onClick={() => begin(true)}>
      {giveOwnLabel(state.name)}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={state.name}
        breadcrumb={[
          ...SCORING_CRUMBS,
          { href: DEPARTMENTS_HREF, label: TITLE },
        ]}
        subline={`${standing(state)} · ${peopleLabel(state.people)}`}
        action={action}
      />
      <PageBody className="flex flex-col gap-6">
        {/* One that follows another says so above its weights, with the reason
            they cannot be typed over. */}
        {own && state.sentence !== null && (
          <p className="text-body-sm text-body">{state.sentence}</p>
        )}
        {editing && <p className="text-body-sm text-body">{WEIGHTS_WHEN}</p>}
        <div className={EDITOR_BAR}>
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
        </div>
      </PageBody>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={resetTitle(state.name)}
        tone="primary"
        confirmLabel={RESET_CONFIRM}
        loading={resetting}
        notice={refused}
        onConfirm={() => void onReset()}
        body={RESET_BODY}
      />
    </>
  );
}
