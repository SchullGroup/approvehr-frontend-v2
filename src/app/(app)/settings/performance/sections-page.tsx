"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  LEDGER_TABLE,
  LoadState,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { Refusal, SettingRows } from "@/components/settings/setting-rows";
import { AddSectionDialog } from "@/components/performance/add-section-dialog";
import { TierSplitDialog } from "@/components/performance/tier-split-control";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type { ApiCompetency, ApiSection } from "@/lib/api/performance";
import { splitWords } from "@/lib/api/appraiser-tiers";
import {
  askedOfDepartmentsWords,
  audienceChoiceOf,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";
import { scoreShareWords } from "@/lib/performance/section-share";
import { showsSubsections } from "@/lib/performance/subsections-wording";
import { useCan } from "@/lib/permissions";
import { useTierSplits } from "@/lib/store/appraiser-tiers";
import { useDepartments } from "@/lib/store/departments";
import { useFeatureSettings } from "@/lib/store/features";
import {
  useFramework,
  useFrameworkActions,
  useSections,
} from "@/lib/store/performance";
import { actionMessage } from "@/lib/use-action";
import { PageMenu, RowMenu } from "../../people/attendance/page-menu";
import { SectionsDialog } from "../../performance/sections-dialog";
import { SectionDialog } from "./section-dialog";
import { NO_SERVER, READ_ONLY_MANY } from "./setting-copy";
import { SCORING_CRUMBS } from "./places";
import { UseSubsectionsRow } from "./use-subsections-row";
import { WeightSubsectionsRow } from "./weight-subsections-row";

/** Who a section is asked of, as an answer rather than a control. */
const ASKED = {
  person: "Employee",
  manager: "Manager",
  both: "Employee and manager",
} as const;

/**
 * The sections of an appraisal, as answers: what each holds, who is asked about it
 * and what it is worth. Pressing one opens its short form; what is rare is in its
 * menu.
 *
 * ## What is not edited here
 *
 * - **A section's weight** is set under Parts of the score, against the section. One
 *   with no weight reads "Not in the score", never 0%: its ratings are recorded and
 *   left out, and 0% would read as a weight somebody chose.
 * - **The competencies** under a section have one editor, the one on Competency
 *   ratings, and "Edit competencies" opens it. Two would drift.
 *
 * ## What the switches decide
 *
 * Whether sections hold subsections at all, and whether those are weighted. Nothing
 * is deleted by either, so one that is not listed is hidden and not gone. A server
 * that has not said is read as on (`showsSubsections`).
 */
export function SectionsPage() {
  const canManage = useCan("MANAGE_SETTINGS");
  const actions = useFrameworkActions();
  const features = useFeatureSettings();
  const { sections, loading, reload } = useSections();
  const framework = useFramework();
  const departments = useDepartments();
  const splits = useTierSplits();

  const [adding, setAdding] = useState(false);
  const [competencies, setCompetencies] = useState(false);
  const editing = useOpened<ApiSection>();
  const splitting = useOpened<ApiSection>();
  const [removing, setRemoving] = useState<ApiSection | null>(null);
  const [busy, setBusy] = useState(false);
  /* A refused move, said over the list it did not change. */
  const [refused, setRefused] = useState<string | null>(null);
  const [notRemoved, setNotRemoved] = useState<string | null>(null);

  const editable = actions.editable && canManage;
  const holds = showsSubsections(features.useSubsections);
  /* Never named from a list that is not in: the count is said instead. */
  const known: readonly DepartmentChoice[] | null =
    departments.loading || departments.error ? null : departments.flat;
  const refresh = () => {
    reload();
    framework.reload();
  };

  /**
   * Move a section one place, then renumber every one of them. Sections made before
   * an order was kept all carry 0, so swapping two numbers would move nothing.
   */
  const move = async (index: number, delta: number) => {
    const next = [...sections];
    const [row] = next.splice(index, 1);
    if (!row) return;
    next.splice(index + delta, 0, row);
    setBusy(true);
    setRefused(null);
    try {
      for (const [position, section] of next.entries())
        if (section.order !== position)
          await actions.updateSection(section.id, { order: position });
    } catch (caught) {
      setRefused(actionMessage(caught, "the new order"));
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    setNotRemoved(null);
    try {
      await actions.deleteSection(removing.id);
      refresh();
      setRemoving(null);
    } catch (caught) {
      setNotRemoved(actionMessage(caught, "that section"));
    } finally {
      setBusy(false);
    }
  };

  const unfiled = framework.competencies.filter(
    (one) => one.sectionId === null,
  );
  const ready = !loading && !framework.loading;
  const none = sections.length === 0 && unfiled.length === 0;
  const add = (
    <Button variant="accent" onClick={() => setAdding(true)}>
      Add a section
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Sections"
        breadcrumb={SCORING_CRUMBS}
        action={
          editable && ready && !none ? (
            <>
              {add}
              <PageMenu
                label="More for sections"
                items={[
                  {
                    label: "Edit competencies",
                    onSelect: () => setCompetencies(true),
                    available: holds,
                  },
                ]}
              />
            </>
          ) : undefined
        }
      />
      <PageBody className="flex flex-col gap-10">
        {!actions.editable ? (
          <p className="text-body-sm text-muted">{NO_SERVER}</p>
        ) : (
          <>
            <LoadState
              loading={!ready}
              error={null}
              hasData={ready}
              subject="the sections"
              skeleton="table"
            >
              {none ? (
                <EmptyState
                  title="No sections yet"
                  description="A section groups the questions on an appraisal. Add one, then give it a weight under Parts of the score."
                  {...(editable ? { action: add } : {})}
                />
              ) : (
                <div className="flex flex-col gap-3">
                  {!canManage && (
                    <p className="text-body-sm text-muted">{READ_ONLY_MANY}</p>
                  )}
                  <TableWrap caption="Sections" className={LEDGER_TABLE}>
                    <THead>
                      <TH>Section</TH>
                      <TH className="max-md:hidden">Who is asked</TH>
                      <TH align="right" className="max-sm:hidden">
                        Of the score
                      </TH>
                      {editable && <TH />}
                    </THead>
                    <TBody>
                      {sections.map((section, index) => (
                        <SectionRow
                          key={section.id}
                          section={section}
                          competencies={
                            holds
                              ? framework.competencies.filter(
                                  (one) => one.sectionId === section.id,
                                )
                              : []
                          }
                          known={known}
                          split={splits.sectionOf(section.id)?.split ?? null}
                          {...(editable
                            ? { onOpen: () => editing.show(section) }
                            : {})}
                          menu={
                            editable ? (
                              <RowMenu
                                label={`More for ${section.name}`}
                                items={[
                                  {
                                    label: "Edit section",
                                    onSelect: () => editing.show(section),
                                  },
                                  {
                                    label: "Appraiser tiers",
                                    onSelect: () => splitting.show(section),
                                    available:
                                      splits.view?.editable === true &&
                                      splits.sectionOf(section.id)
                                        ?.askedOfManager === true,
                                  },
                                  {
                                    label: "Edit competencies",
                                    onSelect: () => setCompetencies(true),
                                    available: holds,
                                  },
                                  {
                                    label: "Move up",
                                    onSelect: () => void move(index, -1),
                                    available: index > 0 && !busy,
                                  },
                                  {
                                    label: "Move down",
                                    onSelect: () => void move(index, 1),
                                    available:
                                      index < sections.length - 1 && !busy,
                                  },
                                  "separator",
                                  {
                                    label: "Remove",
                                    tone: "danger",
                                    onSelect: () => {
                                      setNotRemoved(null);
                                      setRemoving(section);
                                    },
                                  },
                                ]}
                              />
                            ) : null
                          }
                        />
                      ))}
                      {/* Filed under nothing, which is a state and not a place, so it
                          is not called "Other". */}
                      {holds && unfiled.length > 0 && (
                        <TR>
                          <TD className="text-ink">
                            <span className="block font-medium">
                              No section
                            </span>
                            <span className="block text-muted">
                              {names(unfiled)}
                            </span>
                          </TD>
                          <TD className="max-md:hidden" />
                          <TD align="right" className="max-sm:hidden">
                            Not in the score
                          </TD>
                          {editable && (
                            <TD align="right" className="w-12">
                              <RowMenu
                                label="More for the ones in no section"
                                items={[
                                  {
                                    label: "Edit competencies",
                                    onSelect: () => setCompetencies(true),
                                  },
                                ]}
                              />
                            </TD>
                          )}
                        </TR>
                      )}
                    </TBody>
                  </TableWrap>
                  <Refusal>{refused}</Refusal>
                </div>
              )}
            </LoadState>
            {(features.useSubsections !== null ||
              (features.weightSubsections ?? null) !== null) && (
              <SettingRows>
                <UseSubsectionsRow onChanged={refresh} />
                <WeightSubsectionsRow />
              </SettingRows>
            )}
          </>
        )}
      </PageBody>

      <AddSectionDialog
        open={adding}
        onClose={() => setAdding(false)}
        /* Ordered last, and not left at 0, which would put it first. */
        onAdd={async (body) => {
          try {
            await actions.createSection({ ...body, order: sections.length });
            refresh();
            return null;
          } catch (caught) {
            return actionMessage(caught, "the section");
          }
        }}
      />

      {editing.about && (
        <SectionDialog
          key={editing.key}
          open={editing.open}
          section={editing.about}
          departments={known}
          onClose={editing.close}
          onSave={async (body) => {
            await actions.updateSection(editing.about!.id, body);
            refresh();
          }}
        />
      )}

      {splitting.about && (
        <TierSplitDialog
          key={splitting.key}
          open={splitting.open}
          onClose={splitting.close}
          title={`Appraiser tiers for ${splitting.about.name}`}
          description="Choose which tiers count for this section and how much each counts for. A tier left out does not count."
          removeLabel="Remove split"
          split={splits.sectionOf(splitting.about.id)?.split ?? null}
          onSave={async (split) => {
            try {
              await splits.save(splitting.about!.id, split);
              splitting.close();
              return null;
            } catch (caught) {
              return actionMessage(caught, "that split");
            }
          }}
        />
      )}

      <SectionsDialog
        open={competencies}
        onClose={() => {
          setCompetencies(false);
          refresh();
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => void remove()}
        title={`Remove ${removing?.name ?? "this section"}?`}
        confirmLabel="Remove section"
        loading={busy}
        notice={notRemoved}
        body="Its competencies and their ratings stay, but with no section they count towards no part of the score until they are filed under one."
      />
    </>
  );
}

const names = (competencies: readonly ApiCompetency[]): string =>
  competencies.map((one) => one.name).join(", ");

function SectionRow({
  section,
  competencies,
  known,
  split,
  onOpen,
  menu,
}: {
  section: ApiSection;
  competencies: readonly ApiCompetency[];
  known: readonly DepartmentChoice[] | null;
  split: Parameters<typeof splitWords>[0] | null;
  onOpen?: () => void;
  menu: React.ReactNode;
}) {
  const choice = audienceChoiceOf(section.askedOf);
  /* Said only where it is narrower than everybody. */
  const narrower = [
    section.managersOnly ? "People who lead others only" : null,
    askedOfDepartmentsWords(section.departmentIds, known),
  ].filter((one) => one !== null);
  const who = (
    <>
      {choice && <span className="block">{ASKED[choice]}</span>}
      {narrower.map((one) => (
        <span key={one} className="block text-muted">
          {one}
        </span>
      ))}
      {split && (
        <span className="block text-muted">Split: {splitWords(split)}</span>
      )}
    </>
  );
  return (
    <TR>
      <TD className="align-top text-ink">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="block text-left font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
          >
            {section.name}
          </button>
        ) : (
          <span className="block font-medium">{section.name}</span>
        )}
        {competencies.length > 0 && (
          <span className="mt-0.5 block max-w-prose text-muted">
            {names(competencies)}
          </span>
        )}
        {/* A phone has one column, so the rest of the answer is under the name. */}
        <span className="mt-1 block text-body md:hidden">{who}</span>
        <span className="tabular mt-0.5 block text-body sm:hidden">
          {scoreShareWords(section.weightBp)}
        </span>
      </TD>
      <TD className="align-top max-md:hidden">{who}</TD>
      <TD
        align="right"
        className="tabular align-top whitespace-nowrap max-sm:hidden"
      >
        {section.weightBp !== null && section.weightBp > 0
          ? scoreShareWords(section.weightBp).replace(" of the score", "")
          : scoreShareWords(null)}
      </TD>
      {menu && (
        <TD align="right" className="w-12 align-top">
          {menu}
        </TD>
      )}
    </TR>
  );
}
