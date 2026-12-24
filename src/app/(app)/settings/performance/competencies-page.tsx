"use client";

import { useEffect, useState } from "react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  LedgerSection,
  LoadState,
  Modal,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { PageBody, PageHeader } from "@/components/portal/shell";
import type {
  ApiCompetency,
  ApiSection,
  CreateCompetencyBody,
} from "@/lib/api/performance";
import { KIND_BADGE, answerKindOf } from "@/lib/performance/answer-kind";
import {
  askedOfDepartmentsWords,
  audienceChoiceOf,
  type DepartmentChoice,
} from "@/lib/performance/section-audience";
import { showsSubsections } from "@/lib/performance/subsections-wording";
import { useCan } from "@/lib/permissions";
import { useDepartments } from "@/lib/store/departments";
import { useFeatureSettings } from "@/lib/store/features";
import {
  useFramework,
  useFrameworkActions,
  useSections,
} from "@/lib/store/performance";
import { actionMessage } from "@/lib/use-action";
import { RowMenu } from "../../people/attendance/page-menu";
import { DirectAnswerPanel } from "../../performance/direct-answer-panel";
import { NewVersionDialog } from "../../performance/new-version-dialog";
import { CompetencyDialog } from "./competency-dialog";
import { SCORING_CRUMBS, SECTIONS_HREF, sectionAnchor } from "./places";
import { NO_SERVER, READ_ONLY_MANY } from "./setting-copy";

const ONLY = {
  person: "Asked of the employee only",
  manager: "Asked of the manager only",
  both: "Asked of the employee and their manager",
} as const;

/**
 * The company's competencies: one plain list under each section of an appraisal.
 *
 * A competency belongs to the company and is written here once; every new period asks it.
 * A row is its name, and says who is asked, of which departments or how it is answered
 * only where that is not simply what its section does. Pressing one opens its short form
 * (`CompetencyDialog`); how it is answered, and archiving it, are in its menu.
 *
 * ## Archived, never deleted
 *
 * A past rating is the evidence somebody improved, so archiving keeps every one and the
 * question says how many. There is no order to set: the server keeps none, and lists them
 * by name.
 */
export function CompetenciesPage() {
  const canManage = useCan("MANAGE_SETTINGS");
  const actions = useFrameworkActions();
  const features = useFeatureSettings();
  const { sections, loading, reload } = useSections();
  const framework = useFramework();
  const departments = useDepartments();

  const writing = useOpened<{
    competency: ApiCompetency | null;
    startsIn: string | null;
  }>();
  const answering = useOpened<ApiCompetency>();
  const [versioning, setVersioning] = useState<ApiCompetency | null>(null);
  const archiving = useOpened<ApiCompetency>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const editable = actions.editable && canManage;
  /* Never named from a list that is not in: the count is said instead. */
  const known: readonly DepartmentChoice[] | null =
    departments.loading || departments.error ? null : departments.flat;
  const refresh = () => {
    reload();
    framework.reload();
  };

  const under = (id: string | null) =>
    framework.competencies.filter((one) => one.sectionId === id);
  const unfiled = under(null);
  const ready =
    !loading && (!framework.loading || framework.competencies.length > 0);

  /* Opened from one section on the page before: go to it once the lists are in. */
  useEffect(() => {
    if (!ready || window.location.hash === "") return;
    document
      .getElementById(window.location.hash.slice(1))
      ?.scrollIntoView({ block: "start" });
  }, [ready]);

  const archive = async () => {
    if (!archiving.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await actions.archiveCompetency(archiving.about.id);
      archiving.close();
      refresh();
    } catch (caught) {
      setRefused(actionMessage(caught, "that competency"));
    } finally {
      setBusy(false);
    }
  };

  /* As the list has it now, so a choice saved in the pop-up is the one it goes on showing. */
  const answered =
    framework.competencies.find((one) => one.id === answering.about?.id) ??
    answering.about;
  const sectionOf = (competency: ApiCompetency) => {
    const section = sections.find((one) => one.id === competency.sectionId);
    return section ? { name: section.name, weightBp: section.weightBp } : null;
  };

  const list = (items: readonly ApiCompetency[], section: ApiSection | null) =>
    items.length > 0 && (
      <ul className="divide-y divide-line border-y border-line">
        {items.map((competency) => (
          <Row
            key={competency.id}
            competency={competency}
            section={section}
            known={known}
            {...(editable
              ? {
                  onOpen: () =>
                    writing.show({
                      competency,
                      startsIn: competency.sectionId,
                    }),
                  menu: (
                    <RowMenu
                      label={`More for ${competency.name}`}
                      items={[
                        {
                          label: "How it is answered",
                          onSelect: () => answering.show(competency),
                        },
                        "separator",
                        {
                          label: "Archive",
                          tone: "danger",
                          onSelect: () => {
                            setRefused(null);
                            archiving.show(competency);
                          },
                        },
                      ]}
                    />
                  ),
                }
              : {})}
          />
        ))}
      </ul>
    );

  return (
    <>
      <PageHeader
        title="Competencies"
        breadcrumb={[
          ...SCORING_CRUMBS,
          { href: SECTIONS_HREF, label: "Sections" },
        ]}
      />
      <PageBody className="flex flex-col gap-10">
        {!actions.editable ? (
          <p className="text-body-sm text-muted">{NO_SERVER}</p>
        ) : (
          <LoadState
            loading={!ready}
            error={framework.error}
            hasData={ready && framework.error === null}
            onRetry={refresh}
            subject="the competencies"
            skeleton="table"
          >
            {sections.length === 0 && unfiled.length === 0 ? (
              <EmptyState
                title="No sections yet"
                description="A competency belongs to a section, so add a section first."
                action={
                  <ButtonLink variant="accent" href={SECTIONS_HREF}>
                    Go to Sections
                  </ButtonLink>
                }
              />
            ) : (
              <div className="flex flex-col gap-10">
                {(!canManage || !showsSubsections(features.useSubsections)) && (
                  <p className="text-body-sm text-muted">
                    {canManage
                      ? "Subsections are off, so appraisals do not ask about these. Turn them on under Sections."
                      : READ_ONLY_MANY}
                  </p>
                )}
                {sections.map((section) => {
                  const items = under(section.id);
                  return (
                    <div
                      key={section.id}
                      id={sectionAnchor(section.id)}
                      className="scroll-mt-24"
                    >
                      <LedgerSection title={section.name}>
                        {list(items, section)}
                        {items.length === 0 && !editable && (
                          <p className="text-body-sm text-muted">None yet</p>
                        )}
                        {editable && (
                          <button
                            type="button"
                            className="mt-3 text-body-sm font-medium text-accent-text underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
                            aria-label={`Add a competency to ${section.name}`}
                            onClick={() =>
                              writing.show({
                                competency: null,
                                startsIn: section.id,
                              })
                            }
                          >
                            Add a competency
                          </button>
                        )}
                      </LedgerSection>
                    </div>
                  );
                })}
                {/* Filed under nothing, which is a state and not a place, so it is not
                    called "Other". */}
                {unfiled.length > 0 && (
                  <LedgerSection title="No section">
                    <p className="mb-2 text-body-sm text-muted">
                      These count towards no part of the score.
                    </p>
                    {list(unfiled, null)}
                  </LedgerSection>
                )}
              </div>
            )}
          </LoadState>
        )}
      </PageBody>

      {writing.about && (
        <CompetencyDialog
          key={writing.key}
          open={writing.open}
          competency={writing.about.competency}
          startsIn={writing.about.startsIn}
          sections={sections}
          departments={known}
          onClose={writing.close}
          onSave={async (body) => {
            const { competency } = writing.about!;
            if (competency) await actions.updateCompetency(competency.id, body);
            else
              await actions.createCompetency({
                scaleMax: 5,
                ...body,
              } as CreateCompetencyBody);
            refresh();
          }}
        />
      )}

      {answered && (
        <Modal
          open={answering.open}
          onClose={answering.close}
          title={answered.name}
          footer={
            <Button variant="accent" onClick={answering.close}>
              Done
            </Button>
          }
        >
          <DirectAnswerPanel
            key={answering.key}
            competency={answered}
            section={sectionOf(answered)}
            editable={editable}
            whyNot={null}
            onChanged={refresh}
            onStartNewVersion={(competency) => {
              answering.close();
              setVersioning(competency);
            }}
          />
        </Modal>
      )}
      {versioning && (
        <NewVersionDialog
          competency={versioning}
          onClose={() => setVersioning(null)}
          onStarted={() => {
            setVersioning(null);
            refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={archiving.open}
        onClose={archiving.close}
        onConfirm={() => void archive()}
        title={`Archive ${archiving.about?.name ?? "this competency"}?`}
        confirmLabel="Archive"
        loading={busy}
        notice={refused}
        body={`New periods will not ask about it. ${ratingsKept(archiving.about?.ratingCount ?? 0)}`}
      />
    </>
  );
}

/** What archiving leaves alone, counted. */
function ratingsKept(count: number): string {
  if (count === 0) return "Nobody has been rated on it yet.";
  return count === 1
    ? "Its 1 rating is kept."
    : `Its ${String(count)} ratings are kept.`;
}

/** One competency: its name, and whatever is not simply what its section does. */
function Row({
  competency,
  section,
  known,
  onOpen,
  menu,
}: {
  competency: ApiCompetency;
  section: ApiSection | null;
  known: readonly DepartmentChoice[] | null;
  onOpen?: () => void;
  menu?: React.ReactNode;
}) {
  const kind = answerKindOf(competency);
  const choice = audienceChoiceOf(competency.askedOf);
  const parent = section ? audienceChoiceOf(section.askedOf) : "both";
  const said = [
    kind === "RATING" ? null : KIND_BADGE[kind],
    choice !== null && choice !== parent ? ONLY[choice] : null,
    competency.managersOnly && !section?.managersOnly
      ? "People who lead others only"
      : null,
    askedOfDepartmentsWords(competency.departmentIds, known),
  ].filter((one) => one !== null);
  return (
    <li className="flex min-h-12 items-center justify-between gap-4 py-1.5">
      <div className="min-w-0 text-body-sm">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="block text-left font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text"
          >
            {competency.name}
          </button>
        ) : (
          <span className="block font-medium text-ink">{competency.name}</span>
        )}
        {said.length > 0 && (
          <span className="block text-muted">{said.join(" · ")}</span>
        )}
      </div>
      {menu}
    </li>
  );
}
