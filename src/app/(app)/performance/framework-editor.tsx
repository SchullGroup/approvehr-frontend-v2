"use client";

import { useRef, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  ConfirmDialog,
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
import { weightLabel } from "@/lib/api/performance";
import type {
  ApiCompetency,
  ApiSection,
  ScoreComponent,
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
import { DepartmentScope } from "@/components/performance/department-scope";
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
  const [countingFor, setCountingFor] = useState<ApiSection | null>(null);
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
    setCountingFor(null);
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

  const addSection = async (typed: string) => {
    const name = typed.trim();
    if (name === "") {
      setAddingSection(false);
      return;
    }
    if (name.length < 2) {
      setError("Give the section a name.");
      setAddingSection(false);
      return;
    }
    /* Ordered last rather than left at the column default of 0, which every
       section created through this API otherwise shares — see `move`. It counts
       towards nothing until somebody chooses a part for it, which its row says. */
    const ok = await run("the section", () =>
      actions.createSection({ name, order: sections.length }),
    );
    if (ok) setAddingSection(false);
    return ok;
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
    { label: "Counts towards", onSelect: () => setCountingFor(section) },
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

  const competencyRows = (items: ApiCompetency[], sectionId: string | null) => (
    <ul className="mt-1 flex flex-col divide-y divide-line">
      {items.map((competency) => {
        const parent = sections.find((one) => one.id === competency.sectionId);
        return (
          <li key={competency.id} className="py-2">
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
                        <Pencil aria-hidden="true" />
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
      {sectionId !== null && addingSubTo === sectionId && (
        <li key={`add-${String(addRound)}`} className="py-2">
          <NameInput
            value=""
            label="New competency"
            placeholder="Communication"
            onSave={(name) => addSubsection(sectionId, name)}
            onCancel={() => setAddingSubTo(null)}
          />
        </li>
      )}
    </ul>
  );

  return (
    <>
      <div className="flex flex-col gap-5">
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

        {loading ? (
          <span className="flex items-center gap-2 text-body-sm text-muted">
            <Spinner size="sm" />
            Loading the framework
          </span>
        ) : (
          <>
            <ul className="flex flex-col gap-6">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <div className="flex items-center gap-1.5">
                    {renamingSection === section.id ? (
                      <NameInput
                        value={section.name}
                        label={`Rename ${section.name}`}
                        onSave={(name) => void renameSection(section, name)}
                        onCancel={() => setRenamingSection(null)}
                      />
                    ) : (
                      <>
                        <h3 className="min-w-0 text-body-md font-semibold text-ink">
                          {section.name}
                        </h3>
                        {editable && (
                          <IconButton
                            label={`Rename ${section.name}`}
                            size="sm"
                            disabled={busy}
                            onClick={() => setRenamingSection(section.id)}
                          >
                            <Pencil aria-hidden="true" />
                          </IconButton>
                        )}
                        {/* Null is "not scored", never 0%. A section outside
                            ScoreComponent has its ratings recorded and
                            excluded; 0% would read as a weight somebody
                            chose. */}
                        <span className="tabular text-meta text-muted">
                          {section.weightBp === null
                            ? "Not scored"
                            : weightLabel(section.weightBp)}
                        </span>
                        {editable && (
                          <span className="ml-auto flex items-center gap-0.5">
                            {showSubsections && (
                              <IconButton
                                label={`Add a competency to ${section.name}`}
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                  setAddingSubTo(section.id);
                                  setAddRound((round) => round + 1);
                                }}
                              >
                                <Plus aria-hidden="true" />
                              </IconButton>
                            )}
                            <RowActions
                              label={`More actions for ${section.name}`}
                              items={sectionMenu(section, index)}
                              disabled={busy}
                            />
                          </span>
                        )}
                      </>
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
                    departments={{
                      ids: section.departmentIds,
                      known,
                      onSave: (ids) => setSectionDepartments(section, ids),
                    }}
                  />
                  {showSubsections &&
                    competencyRows(subsectionsOf(section.id), section.id)}
                </li>
              ))}

              {/* Its own group, and deliberately not called "Other" — the
                  framework read groups an absent section under that word, which
                  reads as a section somebody named. These are filed under
                  nothing, which is a state rather than a place. */}
              {showSubsections && unfiled.length > 0 && (
                <li>
                  <h3 className="text-body-md font-semibold text-ink">
                    No section
                  </h3>
                  {competencyRows(unfiled, null)}
                </li>
              )}
            </ul>

            {editable &&
              (addingSection ? (
                <NameInput
                  value=""
                  label="New section"
                  placeholder="Behavioural competency"
                  onSave={(name) => addSection(name)}
                  onCancel={() => setAddingSection(false)}
                />
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  onClick={() => setAddingSection(true)}
                >
                  <Plus aria-hidden="true" className="size-3.5" />
                  Add a section
                </Button>
              ))}
          </>
        )}
      </div>

      <Modal
        open={countingFor !== null}
        onClose={() => setCountingFor(null)}
        title={countingFor?.name ?? "Section"}
        size="sm"
        footer={<Button onClick={() => setCountingFor(null)}>Done</Button>}
      >
        {countingFor && (
          <CountsTowards
            value={countingFor.component ?? ""}
            disabled={busy}
            label={`What ${countingFor.name} counts towards`}
            onChange={(value) => void setComponent(countingFor, value)}
          />
        )}
      </Modal>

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

/**
 * Who is asked, and managers only, for one section or competency.
 *
 * A small second line under the name, so a row stays one thing to read and the two settings are
 * there to be changed without opening anything. **Nothing is drawn for a server that sends neither
 * value**: an absent audience is not "both", and a control over a value that server does not have
 * would look saved and change nothing.
 *
 * For a competency, `parent` is its section, which it can narrow and never widen. The choices the
 * section does not allow stay visible and greyed, with the reason beside them, so nobody is offered
 * a button whose one outcome is a refusal and nobody has to guess why a choice is missing. The API
 * still decides, and what it refuses comes back in its own sentence.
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
}) {
  const asked = audienceChoiceOf(askedOf);
  const scope = departmentScopeOf(departments.ids);
  if (asked === null && managersOnly === undefined && scope === null)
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
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-meta text-muted">
      {asked !== null && (
        <span className="flex flex-wrap items-center gap-2">
          <span>Who is asked</span>
          <SegmentedControl
            label={`Who is asked about ${name}`}
            value={asked}
            options={AUDIENCE_CHOICES.map((choice) => ({
              ...choice,
              disabled: disabled || !open.includes(choice.value),
            }))}
            onChange={onAsked}
          />
          {reason && <span>{reason}</span>}
        </span>
      )}
      {managersOnly !== undefined && (
        <span className="flex items-center gap-2">
          {/* The name begins with the words drawn beside the switch (label in name), then says whose
              it is, because there is one of these on every row. */}
          <Switch
            label="Managers only"
            aria-label={`Managers only, ${name}`}
            checked={managersOnly}
            disabled={disabled}
            onChange={(event) => onManagersOnly(event.target.checked)}
            className="gap-3"
          />
          <InfoTooltip
            label={`About managers only for ${name}`}
            text={MANAGERS_ONLY_MEANING}
          />
        </span>
      )}
      {scope !== null && (
        <DepartmentScope
          name={name}
          value={scope}
          offered={offered}
          known={departments.known}
          /* Not offered while the company's list is not in: a picker on no departments would say
             there is nothing to choose. */
          disabled={disabled || departments.known === null}
          reason={departmentReason}
          onSave={departments.onSave}
        />
      )}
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

/**
 * Which part of the mark a section's ratings feed.
 *
 * Every one of the company's own parts that ratings can feed is listed, from
 * Settings under Appraisal scoring, by the names it gave them, so the list
 * matches Settings. The competency and leadership parts are made of the
 * manager's ratings on the sections filed under them. A Self-assessment part is
 * made of the person's own answers to the sections filed under it, which is how
 * a company writes its self-appraisal questions.
 *
 * The others are **not listed**: Tasks done comes from graded tasks, Delivery
 * against objectives from the objectives themselves and Manager appraisal from
 * the appraisers' overall mark, so a rating filed under a section could not
 * reach any of them, and an option that can only be refused is absent rather
 * than greyed. A source the company has no part for is not listed either: a
 * section filed under it would count for nothing. A section that feeds the same
 * part as another is averaged in with it.
 */
const SECTION_SOURCES: readonly ScoreComponent[] = [
  "CORE_COMPETENCY",
  "BEHAVIOURAL_COMPETENCY",
  "LEADERSHIP",
  "SELF_ASSESSMENT",
];

export function CountsTowards({
  value,
  disabled,
  label,
  onChange,
}: {
  value: ScoreComponent | "";
  disabled: boolean;
  label: string;
  onChange: (value: ScoreComponent | "") => void;
}) {
  const { weights: settings } = useScoringWeights();
  const offered = (settings?.rows ?? []).filter(
    (row) => row.isPart !== false && SECTION_SOURCES.includes(row.component),
  );
  const known = offered.some((part) => part.component === value);
  /* A section filed under something that is not one of the company's parts
     counts for nothing, which is what "Not scored" says, so it reads that. Only
     while the parts are still on their way is its own value kept, so it is not
     shown as unscored for a moment it is not. */
  const reading = value !== "" && !known && settings === null;
  return (
    <Field label="Counts towards">
      <Select
        value={known || reading ? value : ""}
        disabled={disabled}
        aria-label={label}
        onChange={(event) =>
          onChange(event.target.value as ScoreComponent | "")
        }
      >
        <option value="">Not scored</option>
        {offered.map((part) => (
          <option key={part.component} value={part.component}>
            {part.label}
          </option>
        ))}
        {reading && <option value={value}>Loading…</option>}
      </Select>
    </Field>
  );
}
