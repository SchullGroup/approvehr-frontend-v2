"use client";

import { useRef, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import {
  AttentionMark,
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  RowActions,
  SegmentedControl,
  Select,
  Spinner,
  Switch,
  useToast,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import type { RowActionItem } from "@/components/ui";
import type {
  ApiCompetency,
  ApiSection,
  ScoreComponent,
  SectionBody,
} from "@/lib/api/performance";
import { answerKindOf } from "@/lib/performance/answer-kind";
import {
  AUDIENCE_CHOICES,
  MANAGERS_ONLY_MEANING,
  allowedUnder,
  audienceChoiceOf,
  audienceOf,
  departmentScopeOf,
  limitedBy,
  limitedByDepartments,
  offeredDepartments,
  type AudienceChoice,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";
import { AddSectionDialog } from "@/components/performance/add-section-dialog";
import { CountsTowardsSelect } from "@/components/performance/counts-towards";
import { DepartmentScope } from "@/components/performance/department-scope";
import {
  scoreShareWords,
  sectionSourcesOf,
  suggestedSections,
  type SectionSource,
} from "@/lib/performance/section-sources";
import { useDepartments } from "@/lib/store/departments";
import {
  useFramework,
  useFrameworkActions,
  useScoringWeights,
  useSections,
} from "@/lib/store/performance";
import { actionMessage } from "@/lib/use-action";
import { useCan } from "@/lib/permissions";
import { NoticeLine } from "@/components/portal/notice-line";
import { READ_ONLY_MANY } from "@/app/(app)/settings/performance/setting-copy";
import { DirectAnswerPanel } from "./direct-answer-panel";
import { NewVersionDialog } from "./new-version-dialog";
import { KindTag } from "./subsection-title";

/**
 * The appraisal framework: sections, and the competencies filed under them.
 *
 * ## Why this exists
 *
 * The four sections a company starts with — Core competency, Behavioural
 * competency, Key result area, Leadership — and every competency under them
 * were readable everywhere and editable nowhere. A company could add to its
 * framework and never correct it: a section named wrongly on day one stayed
 * named wrongly.
 *
 * **There is no such thing as a section this refuses to edit.** The API never
 * protected the ones it seeds, and `modules/performance/framework.ts` says so
 * in as many words — the four are "a starting point, not a model". A rename is
 * safe because the engine stopped resolving a section by its name:
 * `AppraisalSection.component` names the scored component instead, precisely
 * so renaming "Leadership" could not silently stop every rating under it
 * counting towards the mark.
 *
 * ## A flat list, edited where it is read
 *
 * Every section is a heading with its competencies beneath it, all on screen at
 * once. Nothing is a form until it is touched:
 *
 * - **A pencil renames**, in place. Enter or leaving the field saves, Escape
 *   puts the old name back. There is no Save button to find, and nothing waits.
 * - **A menu holds the rare acts.** On a section: move up, move down, what it
 *   counts towards, remove. On a competency: move it to another section,
 *   archive it. An act that cannot be done (move up from the top) is not listed.
 * - **A small plus adds**: a competency to a section, a section at the foot.
 *
 * One noun each: **section** and **competency**, here and everywhere the
 * framework is edited.
 *
 * ## Three things it refuses to render as a number
 *
 * - A section outside `ScoreComponent` reads **"Not scored"**, never 0%. Its
 *   ratings are recorded and excluded from the mark, which is a different fact
 *   from a section somebody weighted at nothing.
 * - Archiving keeps every rating, and says how many in the API's own sentence.
 *   A competency is never deleted: a past rating is the evidence somebody
 *   improved.
 * - Removing a section leaves its competencies, unfiled, because
 *   `Competency.sectionId` is `onDelete: SetNull`.
 *
 * ## Who is asked, and managers only, on the row
 *
 * Each section and competency says who is asked about it (Employee, Manager or
 * Both) and whether only people who lead others are asked. Both are set here once
 * instead of on each question. **A competency can narrow its section and never
 * widen it**, so under a section asked of the employee only, "Manager" and "Both"
 * stay visible and greyed with the reason beside them; every other rule (a
 * section narrowed while a competency under it is wider, a colleague, nobody) is
 * the API's, refused in its own sentence and shown as it comes. A server one
 * deploy behind sends none of this, and then no control is drawn: it would be
 * changing something that server does not have.
 *
 * ## One editor, two doors
 *
 * This is the body of both **Edit competencies** on Competency ratings and the
 * Sections tab in Settings, which is why it is not a dialog. `showSubsections`
 * is the one difference: the tab follows the company's *Use subsections* switch,
 * and the dialog always shows them, because Competency ratings is about the
 * competencies and a company with the switch off must still be able to edit the
 * thing it rates.
 */
export function FrameworkEditor({
  showSubsections,
}: {
  /** Whether the competencies under each section are listed. */
  showSubsections: boolean;
}) {
  const canManage = useCan("MANAGE_SETTINGS");
  const actions = useFrameworkActions();
  const toast = useToast();
  const {
    sections,
    loading: sectionsLoading,
    reload: reloadSections,
  } = useSections();
  const {
    competencies,
    loading: frameworkLoading,
    reload: reloadFramework,
  } = useFramework();

  /* The company's live departments, for the departments a section or subsection is asked of. `null`
     until they are in, so a list is never named from nothing and a picker is never opened on none. */
  const {
    flat: departmentList,
    loading: departmentsLoading,
    error: departmentsError,
  } = useDepartments();
  const known: readonly DepartmentChoice[] | null =
    departmentsLoading || departmentsError ? null : departmentList;

  /* What is being edited in place: one name at a time. */
  const [renamingSection, setRenamingSection] = useState<string | null>(null);
  const [renamingSub, setRenamingSub] = useState<string | null>(null);
  const [addingSubTo, setAddingSubTo] = useState<string | null>(null);
  /* Bumped after each add, so the field starts empty again and keeps the
     cursor: the next name can be typed the moment the last one is sent. */
  const [addRound, setAddRound] = useState(0);
  const [addingSection, setAddingSection] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [movingSub, setMovingSub] = useState<ApiCompetency | null>(null);
  /* How a competency is answered, and starting a new version of one: the doors
     the period's By-section view used to hold, now that the framework has one
     editor. */
  const [answeringSub, setAnsweringSub] = useState<ApiCompetency | null>(null);
  const [versioningSub, setVersioningSub] = useState<ApiCompetency | null>(
    null,
  );
  const [confirmDelete, setConfirmDelete] = useState<ApiSection | null>(null);
  const [confirmArchive, setConfirmArchive] = useState<ApiCompetency | null>(
    null,
  );

  const editable = actions.editable && canManage;
  /* The parts of the score a section can feed, by the company's own names: what an empty page starts from. */
  const { weights: partsSettings, loading: partsLoading } = useScoringWeights();
  const sectionOf = (competency: ApiCompetency) => {
    const section = sections.find((one) => one.id === competency.sectionId);
    return section ? { name: section.name, weightBp: section.weightBp } : null;
  };
  const loading = sectionsLoading || frameworkLoading;

  const refresh = () => {
    reloadSections();
    reloadFramework();
  };

  /** Runs a write, reports its refusal in the server's words, and reloads. */
  const run = async (what: string, act: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await act();
      refresh();
      return true;
    } catch (caught) {
      setError(actionMessage(caught, what));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const subsectionsOf = (sectionId: string | null) =>
    competencies.filter((competency) => competency.sectionId === sectionId);

  const unfiled = subsectionsOf(null);

  /**
   * Move a section one place, then renumber every one of them.
   *
   * Not a swap of two `order` values, because `createSection` on the API does
   * not compute an order at all — every section made since the seed carries
   * the column default of 0, so a swap between two zeroes moves nothing.
   * Renumbering 0..n-1 in the order on screen is idempotent, fixes the
   * collisions on the first move, and writes only the rows that actually
   * changed.
   */
  const move = async (index: number, delta: number) => {
    const next = [...sections];
    const row = next[index];
    const target = next[index + delta];
    if (!row || !target) return;
    next.splice(index, 1);
    next.splice(index + delta, 0, row);

    await run("the new order", async () => {
      for (const [position, section] of next.entries()) {
        if (section.order !== position) {
          await actions.updateSection(section.id, { order: position });
        }
      }
    });
  };

  /* A name that is blank leaves things as they were; one that is too short says
     so. Either way the field closes: it is saved on leaving, never held open. */
  const renameSection = async (section: ApiSection, typed: string) => {
    setRenamingSection(null);
    const name = typed.trim();
    if (name === "" || name === section.name) return;
    if (name.length < 2) {
      setError("Give the section a name.");
      return;
    }
    await run("the new name", () =>
      actions.updateSection(section.id, { name }),
    );
  };

  const setComponent = async (
    section: ApiSection,
    component: ScoreComponent | "",
  ) => {
    await run("what it counts towards", () =>
      actions.updateSection(section.id, { component: component || null }),
    );
  };

  /* Who is asked, and managers only. Each is one write that says only what changed, so a change
     to one never rewrites the other, and the API's refusal (a competency wider than its section,
     a section narrowed under a wider competency) comes back in its own sentence. */
  const setSectionAudience = async (
    section: ApiSection,
    choice: AudienceChoice,
  ) => {
    if (audienceChoiceOf(section.askedOf) === choice) return;
    await run("who is asked", () =>
      actions.updateSection(section.id, { askedOf: audienceOf(choice) }),
    );
  };

  const setSectionManagersOnly = async (
    section: ApiSection,
    managersOnly: boolean,
  ) => {
    await run("managers only", () =>
      actions.updateSection(section.id, { managersOnly }),
    );
  };

  const setSubAudience = async (
    competency: ApiCompetency,
    choice: AudienceChoice,
  ) => {
    if (audienceChoiceOf(competency.askedOf) === choice) return;
    await run("who is asked", () =>
      actions.updateCompetency(competency.id, { askedOf: audienceOf(choice) }),
    );
  };

  const setSubManagersOnly = async (
    competency: ApiCompetency,
    managersOnly: boolean,
  ) => {
    await run("managers only", () =>
      actions.updateCompetency(competency.id, { managersOnly }),
    );
  };

  /* Which departments are asked. Each is one write that says only that, and resolves the server's own
     sentence when it is refused (a subsection wider than its section, a section narrowed under a wider
     subsection) so the dialog that asked can show it where the choice was made. */
  const writeDepartments = async (
    write: () => Promise<unknown>,
  ): Promise<string | null> => {
    setBusy(true);
    try {
      await write();
      refresh();
      return null;
    } catch (caught) {
      return actionMessage(caught, "which departments");
    } finally {
      setBusy(false);
    }
  };

  const setSectionDepartments = (
    section: ApiSection,
    departmentIds: string[],
  ) =>
    writeDepartments(() =>
      actions.updateSection(section.id, { departmentIds }),
    );

  const setSubDepartments = (
    competency: ApiCompetency,
    departmentIds: string[],
  ) =>
    writeDepartments(() =>
      actions.updateCompetency(competency.id, { departmentIds }),
    );

  /* From the dialog: the server's own sentence comes back for the dialog to show under the name, and a section
     made here is ordered last rather than left at the column default of 0, which every section created
     through this API otherwise shares (see `move`). */
  const addSection = async (
    body: SectionBody & { name: string },
  ): Promise<string | null> => {
    setBusy(true);
    setError(null);
    try {
      await actions.createSection({ ...body, order: sections.length });
      refresh();
      return null;
    } catch (caught) {
      return actionMessage(caught, "the section");
    } finally {
      setBusy(false);
    }
  };

  /* A starter has no field to show a refusal under, so the sentence goes where every other refusal on this
     page goes. A button that is refused and says nothing is the one thing it must not be. */
  const addStarter = async (one: SectionSource) => {
    const refused = await addSection({
      name: one.label,
      component: one.component,
    });
    if (refused !== null) setError(refused);
  };

  const addSubsection = async (sectionId: string, typed: string) => {
    const name = typed.trim();
    if (name === "") {
      setAddingSubTo(null);
      return;
    }
    if (name.length < 2) {
      setError("Give the competency a name.");
      setAddingSubTo(null);
      return;
    }
    const ok = await run("the competency", () =>
      actions.createCompetency({ name, scaleMax: 5, sectionId }),
    );
    if (ok) setAddRound((round) => round + 1);
    return ok;
  };

  const renameSub = async (competency: ApiCompetency, typed: string) => {
    setRenamingSub(null);
    const name = typed.trim();
    if (name === "" || name === competency.name) return;
    if (name.length < 2) {
      setError("Give the competency a name.");
      return;
    }
    await run("the new name", () =>
      actions.updateCompetency(competency.id, { name }),
    );
  };

  const refile = async (competency: ApiCompetency, sectionId: string) => {
    setMovingSub(null);
    await run("the new section", () =>
      actions.updateCompetency(competency.id, {
        sectionId: sectionId === "" ? null : sectionId,
      }),
    );
  };

  const remove = async (section: ApiSection) => {
    const ok = await run("the removal", () =>
      actions.deleteSection(section.id),
    );
    if (ok) setConfirmDelete(null);
  };

  const archive = async (competency: ApiCompetency) => {
    setBusy(true);
    setError(null);
    try {
      const result = await actions.archiveCompetency(competency.id);
      /* The API says how many ratings it kept. That sentence is the reason
         this is an archive, so it is shown rather than swallowed. */
      toast.push({
        tone: "success",
        title: `${competency.name} archived`,
        detail: result.note,
      });
      setConfirmArchive(null);
      refresh();
    } catch (caught) {
      setError(actionMessage(caught, "the archive"));
    } finally {
      setBusy(false);
    }
  };

  const sectionMenu = (
    section: ApiSection,
    index: number,
  ): readonly RowActionItem[] => [
    {
      label: "Move up",
      onSelect: () => void move(index, -1),
      available: index > 0,
    },
    {
      label: "Move down",
      onSelect: () => void move(index, 1),
      available: index < sections.length - 1,
    },
    "separator",
    {
      label: "Remove",
      tone: "danger",
      onSelect: () => setConfirmDelete(section),
    },
  ];

  const subsectionMenu = (
    competency: ApiCompetency,
  ): readonly RowActionItem[] => [
    {
      label: "Move to another section",
      onSelect: () => setMovingSub(competency),
    },
    {
      label: "How it is answered",
      onSelect: () => setAnsweringSub(competency),
      available: editable,
    },
    "separator",
    {
      label: "Archive",
      tone: "danger",
      onSelect: () => setConfirmArchive(competency),
    },
  ];

  const competencyRows = (items: ApiCompetency[]) => (
    <ul className="mt-2 flex flex-col divide-y divide-line rounded-md border border-line">
      {items.map((competency) => {
        const parent = sections.find((one) => one.id === competency.sectionId);
        return (
          <li key={competency.id} className="flex flex-col gap-2.5 px-3 py-2.5">
            <div className="flex items-center gap-2">
              {renamingSub === competency.id ? (
                <NameInput
                  value={competency.name}
                  label={`Rename ${competency.name}`}
                  onSave={(name) => void renameSub(competency, name)}
                  onCancel={() => setRenamingSub(null)}
                />
              ) : (
                <>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    {/* In front of the name, as in By section, so two that read
                        alike are told apart here as well. */}
                    <KindTag kind={answerKindOf(competency)} />
                    <span className="text-body-sm font-medium text-ink">
                      {competency.name}
                    </span>
                    {competency.isCore && (
                      <Badge tone="neutral" size="sm">
                        Everybody
                      </Badge>
                    )}
                    {/* Recorded ratings, so somebody can see what a move or an
                        archive is actually carrying with it. */}
                    {competency.ratingCount > 0 && (
                      <Badge tone="neutral" size="sm">
                        {competency.ratingCount === 1
                          ? "1 rating"
                          : `${String(competency.ratingCount)} ratings`}
                      </Badge>
                    )}
                  </span>
                  {editable && (
                    <span className="flex items-center gap-0.5">
                      <IconButton
                        label={`Rename ${competency.name}`}
                        size="sm"
                        disabled={busy}
                        onClick={() => setRenamingSub(competency.id)}
                      >
                        <Pencil aria-hidden="true" className="size-4" />
                      </IconButton>
                      <RowActions
                        label={`More actions for ${competency.name}`}
                        items={subsectionMenu(competency)}
                        disabled={busy}
                      />
                    </span>
                  )}
                </>
              )}
            </div>
            <AudienceRow
              name={competency.name}
              askedOf={competency.askedOf}
              managersOnly={competency.managersOnly}
              {...(parent
                ? { parent: { name: parent.name, askedOf: parent.askedOf } }
                : {})}
              disabled={busy || !editable}
              onAsked={(choice) => void setSubAudience(competency, choice)}
              onManagersOnly={(on) => void setSubManagersOnly(competency, on)}
              departments={{
                ids: competency.departmentIds,
                known,
                ...(parent
                  ? {
                      parent: {
                        name: parent.name,
                        departmentIds: parent.departmentIds,
                      },
                    }
                  : {}),
                onSave: (ids) => setSubDepartments(competency, ids),
              }}
            />
          </li>
        );
      })}
    </ul>
  );

  /* The competencies under one section, or the unfiled ones: a heading with a count and, where they can be
     added, the button that adds one, then the rows. A new one is typed into a field in the list, so the next
     can follow it at once. */
  const competencyBlock = (
    items: ApiCompetency[],
    sectionId: string | null,
  ) => {
    const adding = sectionId !== null && addingSubTo === sectionId;
    return (
      <div className="border-t border-line px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-body-sm font-medium text-ink">
            Competencies
            {/* A count only when there is something to count: "0" beside "None yet." says it twice. */}
            {items.length > 0 && (
              <span className="tabular ml-1.5 font-normal text-muted">
                {items.length}
              </span>
            )}
          </p>
          {editable && sectionId !== null && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Add a competency to ${
                sections.find((one) => one.id === sectionId)?.name ?? "section"
              }`}
              disabled={busy}
              onClick={() => {
                setAddingSubTo(sectionId);
                setAddRound((round) => round + 1);
              }}
            >
              <Plus aria-hidden="true" className="size-3.5" />
              Add a competency
            </Button>
          )}
        </div>
        {items.length === 0 && !adding && (
          <p className="mt-1 text-body-sm text-muted">None yet.</p>
        )}
        {items.length > 0 && competencyRows(items)}
        {adding && (
          <div key={`add-${String(addRound)}`} className="mt-2">
            <NameInput
              value=""
              label="New competency"
              placeholder="Communication"
              onSave={(name) => addSubsection(sectionId, name)}
              onCancel={() => setAddingSubTo(null)}
            />
          </div>
        )}
      </div>
    );
  };

  const starters = suggestedSections(
    sectionSourcesOf(partsSettings) ?? [],
    sections,
  );
  const empty = sections.length === 0 && unfiled.length === 0;

  return (
    <>
      <div className="flex flex-col gap-4">
        {!actions.editable && (
          <NoticeLine tone="muted">
            <span>Editing needs a connection to the server.</span>
          </NoticeLine>
        )}

        {/* The reason beside every control that is not there, said once. */}
        {actions.editable && !canManage && (
          <NoticeLine tone="muted">
            <span>{READ_ONLY_MANY}</span>
          </NoticeLine>
        )}

        {error && (
          <Callout tone="danger" title="That did not go through">
            {error}
          </Callout>
        )}

        {/* An empty page waits for the company's parts as well, so its starters are not added to it a moment
            after the page has been drawn without them. */}
        {loading || (empty && partsLoading) ? (
          <span className="flex items-center gap-2 text-body-sm text-muted">
            <Spinner size="sm" />
            Loading the framework
          </span>
        ) : empty ? (
          <EmptyState
            title="No sections yet"
            description="A section groups questions on the review form and decides which part of the score their answers feed."
            {...(editable
              ? {
                  action: (
                    <div className="flex flex-col items-center gap-3">
                      {starters.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-2">
                          {starters.map((one) => (
                            <Button
                              key={one.component}
                              variant="secondary"
                              size="sm"
                              disabled={busy}
                              onClick={() => void addStarter(one)}
                            >
                              <Plus aria-hidden="true" className="size-3.5" />
                              {one.label}
                            </Button>
                          ))}
                        </div>
                      )}
                      <Button
                        variant={starters.length > 0 ? "ghost" : "accent"}
                        size="sm"
                        onClick={() => setAddingSection(true)}
                      >
                        Add a section
                      </Button>
                    </div>
                  ),
                }
              : {})}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-body-sm text-muted">
                {sections.length === 1
                  ? "1 section"
                  : `${String(sections.length)} sections`}
              </p>
              {editable && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setAddingSection(true)}
                >
                  <Plus aria-hidden="true" className="size-3.5" />
                  Add a section
                </Button>
              )}
            </div>
            <ul className="flex flex-col gap-4">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <Card className="@container overflow-hidden">
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3.5">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        {renamingSection === section.id ? (
                          <NameInput
                            value={section.name}
                            label={`Rename ${section.name}`}
                            onSave={(name) => void renameSection(section, name)}
                            onCancel={() => setRenamingSection(null)}
                          />
                        ) : (
                          <>
                            <div className="flex min-w-0 items-center gap-1.5">
                              <h3 className="min-w-0 break-words text-body-md font-semibold text-ink">
                                {section.name}
                              </h3>
                              {editable && (
                                <IconButton
                                  label={`Rename ${section.name}`}
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => setRenamingSection(section.id)}
                                >
                                  <Pencil
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </IconButton>
                              )}
                            </div>
                            {/* What it is worth: its share of the whole score, or that it is not in it. Null
                                is "not in the score", never 0%: its ratings are recorded and excluded, and 0%
                                would read as a weight somebody chose. */}
                            <p className="tabular flex items-center gap-1.5 text-meta text-muted">
                              {scoreShareWords(section.weightBp)}
                              {(section.weightBp === null ||
                                section.weightBp <= 0) && (
                                <AttentionMark
                                  tone="info"
                                  text="Its ratings are recorded and do not enter the score. Weights are set under Parts of the score."
                                />
                              )}
                            </p>
                          </>
                        )}
                      </div>
                      {editable && renamingSection !== section.id && (
                        <RowActions
                          label={`More actions for ${section.name}`}
                          items={sectionMenu(section, index)}
                          disabled={busy}
                        />
                      )}
                    </div>
                    <AudienceRow
                      name={section.name}
                      askedOf={section.askedOf}
                      managersOnly={section.managersOnly}
                      disabled={busy || !editable}
                      onAsked={(choice) =>
                        void setSectionAudience(section, choice)
                      }
                      onManagersOnly={(on) =>
                        void setSectionManagersOnly(section, on)
                      }
                      countsTowards={{
                        value: section.component ?? "",
                        label: `Counts towards, ${section.name}`,
                        onChange: (value) => void setComponent(section, value),
                      }}
                      band
                      departments={{
                        ids: section.departmentIds,
                        known,
                        onSave: (ids) => setSectionDepartments(section, ids),
                      }}
                    />
                    {showSubsections &&
                      competencyBlock(subsectionsOf(section.id), section.id)}
                  </Card>
                </li>
              ))}

              {/* Its own group, and deliberately not called "Other" — the
                  framework read groups an absent section under that word, which
                  reads as a section somebody named. These are filed under
                  nothing, which is a state rather than a place. */}
              {showSubsections && unfiled.length > 0 && (
                <li>
                  <Card className="@container overflow-hidden">
                    <div className="px-4 py-3.5">
                      <h3 className="text-body-md font-semibold text-ink">
                        No section
                      </h3>
                      <p className="text-meta text-muted">
                        Filed under no section, so they count towards no part of
                        the score.
                      </p>
                    </div>
                    {competencyBlock(unfiled, null)}
                  </Card>
                </li>
              )}
            </ul>
          </>
        )}
      </div>

      <AddSectionDialog
        open={addingSection}
        onClose={() => setAddingSection(false)}
        onAdd={addSection}
        suggestions={starters}
      />

      <Modal
        open={movingSub !== null}
        onClose={() => setMovingSub(null)}
        title={movingSub?.name ?? "Competency"}
        size="sm"
        footer={<Button onClick={() => setMovingSub(null)}>Done</Button>}
      >
        {movingSub && (
          <Field label="Section">
            <Select
              value={movingSub.sectionId ?? ""}
              disabled={busy}
              aria-label={`Section for ${movingSub.name}`}
              onChange={(event) => void refile(movingSub, event.target.value)}
            >
              <option value="">No section</option>
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {section.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </Modal>

      <Modal
        open={answeringSub !== null}
        onClose={() => setAnsweringSub(null)}
        title={answeringSub?.name ?? "Competency"}
        size="md"
        footer={<Button onClick={() => setAnsweringSub(null)}>Done</Button>}
      >
        {answeringSub && (
          <DirectAnswerPanel
            competency={answeringSub}
            section={sectionOf(answeringSub)}
            editable={editable}
            whyNot={null}
            onChanged={refresh}
            onStartNewVersion={(competency) => {
              setAnsweringSub(null);
              setVersioningSub(competency);
            }}
          />
        )}
      </Modal>

      {versioningSub && (
        <NewVersionDialog
          competency={versioningSub}
          onClose={() => setVersioningSub(null)}
          onStarted={() => {
            setVersioningSub(null);
            refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) void remove(confirmDelete);
        }}
        title={`Remove ${confirmDelete?.name ?? "this section"}?`}
        confirmLabel="Remove"
        loading={busy}
        body="Its competencies and their ratings stay, but with no section they count towards no part of the score until they are filed under one."
      />

      <ConfirmDialog
        open={confirmArchive !== null}
        onClose={() => setConfirmArchive(null)}
        onConfirm={() => {
          if (confirmArchive) void archive(confirmArchive);
        }}
        title={`Archive ${confirmArchive?.name ?? "this competency"}?`}
        confirmLabel="Archive"
        loading={busy}
        body="Its ratings are kept."
      />
    </>
  );
}

/** Behind the info icon beside **Counts towards**: what the choice decides, and what "Not scored" means. */
const COUNTS_TOWARDS_MEANING =
  "The part of the score this section's ratings feed. Not scored means they are recorded and enter no part.";

/**
 * What is asked of a section or a competency, as a small form of its own under the name.
 *
 * Each setting is a label and its control on one line, in the same order and the same place on every
 * section and competency, so the page reads down a column of labels and a row is checked at a glance.
 * A section also says what it **counts towards** here, in the open: it is the setting that decides
 * whether a section's ratings reach the score at all, and it used to sit in a menu.
 *
 * **Nothing is drawn for a server that sends none of the values**: an absent audience is not "both", and a
 * control over a value that server does not have would look saved and change nothing.
 *
 * For a competency, `parent` is its section, which it can narrow and never widen. The choices the section
 * does not allow stay visible and greyed, with the reason beside them, so nobody is offered a button whose
 * one outcome is a refusal and nobody has to guess why a choice is missing. The API still decides, and what
 * it refuses comes back in its own sentence.
 */
function AudienceRow({
  name,
  askedOf,
  managersOnly,
  parent,
  disabled,
  onAsked,
  onManagersOnly,
  departments,
  countsTowards,
  band = false,
}: {
  name: string;
  askedOf: ApiSection["askedOf"];
  managersOnly: boolean | undefined;
  parent?: { name: string; askedOf: ApiSection["askedOf"] };
  disabled: boolean;
  onAsked: (choice: AudienceChoice) => void;
  onManagersOnly: (on: boolean) => void;
  /**
   * Which departments it is asked of. The row draws the control only where the server sent a list at
   * all (`ids`), and offers a child only its parent's departments.
   */
  departments: {
    ids: readonly string[] | undefined;
    known: readonly DepartmentChoice[] | null;
    parent?: { name: string; departmentIds: readonly string[] | undefined };
    onSave: (ids: string[]) => Promise<string | null>;
  };
  /** A section's own: which part of the score its ratings feed. */
  countsTowards?: {
    value: ScoreComponent | "";
    label: string;
    onChange: (value: ScoreComponent | "") => void;
  };
  /** On a tinted band across the foot of a section's header, with a line above it. */
  band?: boolean;
}) {
  const asked = audienceChoiceOf(askedOf);
  const scope = departmentScopeOf(departments.ids);
  if (
    asked === null &&
    managersOnly === undefined &&
    scope === null &&
    countsTowards === undefined
  )
    return null;
  const parentChoice = parent ? audienceChoiceOf(parent.askedOf) : null;
  const open = allowedUnder(parentChoice);
  const reason = parent ? limitedBy(parent.name, parentChoice) : null;
  const offered = offeredDepartments(
    departments.known ?? [],
    departments.parent?.departmentIds,
  );
  const departmentReason = departments.parent
    ? limitedByDepartments(
        departments.parent.name,
        departments.parent.departmentIds,
        departments.known,
      )
    : null;
  /* Two columns only where the card is wide enough for them (a container query on the card, not the screen):
     the same editor is a page and a dialog, and a dialog on a wide screen is still a narrow place. */
  return (
    <div
      className={
        band
          ? "grid gap-x-8 gap-y-3 border-t border-line bg-canvas px-4 py-3 @2xl:grid-cols-2"
          : "grid gap-x-8 gap-y-2.5 @2xl:grid-cols-2"
      }
    >
      {countsTowards && (
        <SettingRow
          label="Counts towards"
          info={{
            label: `About what ${name} counts towards`,
            text: COUNTS_TOWARDS_MEANING,
          }}
        >
          <CountsTowardsSelect
            value={countsTowards.value}
            disabled={disabled}
            label={countsTowards.label}
            onChange={countsTowards.onChange}
          />
        </SettingRow>
      )}
      {asked !== null && (
        <SettingRow label="Who is asked">
          <SegmentedControl
            label={`Who is asked about ${name}`}
            value={asked}
            options={AUDIENCE_CHOICES.map((choice) => ({
              ...choice,
              disabled: disabled || !open.includes(choice.value),
            }))}
            onChange={onAsked}
          />
          {reason && <span className="text-meta text-muted">{reason}</span>}
        </SettingRow>
      )}
      {managersOnly !== undefined && (
        <SettingRow label="Managers only">
          {/* The label is drawn by the row, so the switch carries none of its own and is named for what it
              changes: it begins with the words drawn beside it (label in name), then says whose it is,
              because there is one of these on every row. */}
          <Switch
            label=""
            aria-label={`Managers only, ${name}`}
            checked={managersOnly}
            disabled={disabled}
            onChange={(event) => onManagersOnly(event.target.checked)}
            className="gap-0"
          />
          <InfoTooltip
            label={`About managers only for ${name}`}
            text={MANAGERS_ONLY_MEANING}
          />
        </SettingRow>
      )}
      {scope !== null && (
        <SettingRow label="Departments">
          <DepartmentScope
            name={name}
            value={scope}
            offered={offered}
            known={departments.known}
            showLabel={false}
            /* Not offered while the company's list is not in: a picker on no departments would say
               there is nothing to choose. */
            disabled={disabled || departments.known === null}
            reason={departmentReason}
            onSave={departments.onSave}
          />
        </SettingRow>
      )}
    </div>
  );
}

/** One setting: its label (and, where it has one, an info icon), then its control, on one line that wraps. */
function SettingRow({
  label,
  info,
  children,
}: {
  label: string;
  info?: { label: string; text: string };
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="flex w-32 shrink-0 items-center gap-1 whitespace-nowrap text-body-sm font-medium text-ink">
        {label}
        {info && <InfoTooltip label={info.label} text={info.text} />}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {children}
      </div>
    </div>
  );
}

/**
 * A name that is typed in place and saved when it is done: Enter saves, leaving
 * the field saves, Escape puts things back. There is no Save button to find.
 *
 * It tells the dialog's own Escape not to close the whole dialog while it has the
 * cursor (`data-escape-to-popup`, the opt-out `useFocusTrap` reads), so the first
 * Escape cancels the edit and the second closes the dialog. Saved once: Enter
 * and the blur that follows it are one act.
 */
function NameInput({
  value,
  label,
  placeholder,
  onSave,
  onCancel,
}: {
  value: string;
  label: string;
  placeholder?: string;
  /** `false` from a write that was refused keeps the field, with what was typed. */
  onSave: (name: string) => void | Promise<boolean | void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const finished = useRef(false);

  const save = () => {
    if (finished.current) return;
    finished.current = true;
    void Promise.resolve(onSave(draft)).then((result) => {
      if (result === false) finished.current = false;
    });
  };

  return (
    <span data-escape-to-popup="" className="min-w-0 flex-1">
      <Input
        autoFocus
        value={draft}
        aria-label={label}
        {...(placeholder ? { placeholder } : {})}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finished.current = true;
            onCancel();
          }
        }}
      />
    </span>
  );
}

/* Which part of the score a section's ratings feed: the choice itself now lives with the controls that use it,
   and is re-exported here because the editor's dialog and its tests have always imported it from this file. */
export { CountsTowards } from "@/components/performance/counts-towards";
