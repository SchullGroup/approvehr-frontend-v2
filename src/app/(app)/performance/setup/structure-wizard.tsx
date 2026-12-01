"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Plus } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { BigChoice, WizardShell } from "@/components/performance/wizard-shell";
import { WeightsPie, sliceColour } from "@/components/performance/weights-pie";
import { serverSentence } from "@/lib/api/failure";
import type {
  ApiScoringStructure,
  ApiStructureBody,
  AppraisalKey,
} from "@/lib/api/performance";
import { balanceWeights } from "@/lib/performance/setup-weights";
import {
  APPRAISAL_ORDER,
  appraisalChoices,
  evenly,
  firstWithoutShare,
  sectionsToAsk,
  startingPoint,
  structureBody,
} from "@/lib/performance/setup-structure";
import { fromWire, type Structure } from "@/lib/performance/structure";
import { useFramework, useFrameworkActions } from "@/lib/store/performance";
import { actionMessage } from "@/lib/use-action";
import { Chip } from "./chip";

/**
 * Setting appraisals up, once, one question to a screen, on a server that has a scoring structure.
 *
 * Which of the three appraisals count towards a score, how much each counts, and (while subsections
 * are in use) what is rated under each section. Every screen is pre-filled with what the company is
 * scored on today, so a company happy with that presses Continue. Nothing is written until the last
 * question has been answered.
 *
 * ## Saving is one write, then the competencies
 *
 * The three weights go in a single request that the server accepts or refuses whole, with
 * everything under them (the sections, their weights, what each is worked out from) sent back exactly
 * as it was read: the wizard never rewrites what it did not ask about. A refusal means nothing was
 * written, and says so. The competency changes come after and each is remembered once it lands, so
 * pressing Save again finishes the rest and never repeats one.
 *
 * ## A total is never asked for
 *
 * The last weight is worked out from the others, so the weights always add up to 100 and Continue is
 * never refused over a figure (`balanceWeights`). The one thing that holds Continue is a ticked
 * appraisal left with nothing to count for, which would be saved as not counting at all.
 *
 * ## What the server says afterwards is said
 *
 * The saved structure's own sentences (an appraisal that counts for something and has nothing to be
 * worked out from, say) are shown on the last screen as they came, so a company is not told "All set"
 * about a set it would be refused at Start.
 */

export function StructureWizardInner({
  open,
  onClose,
  onDone,
  structure,
  save,
  reload,
  editable,
  refusal,
}: {
  open: boolean;
  onClose: () => void;
  /** Called after everything is saved, when the person chooses to start an appraisal. */
  onDone: (startPeriod: boolean) => void;
  /** What the company is scored on today, already read: this is where the wizard starts. */
  structure: Structure;
  save: (body: ApiStructureBody) => Promise<ApiScoringStructure>;
  reload: () => void;
  editable: boolean;
  refusal: string;
}) {
  const framework = useFramework();
  const actions = useFrameworkActions();

  const choices = useMemo(() => appraisalChoices(structure), [structure]);
  const nameOf = (appraisal: AppraisalKey) =>
    choices.find((choice) => choice.appraisal === appraisal)?.name ?? appraisal;

  const [initial] = useState(() => startingPoint(structure));
  const [picked, setPicked] = useState<AppraisalKey[]>(initial.ticked);
  const [weights, setWeights] = useState(initial.percents);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<Record<string, string[]>>({});
  const [draft, setDraft] = useState("");
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* What the server said about the saved set, for the last screen. */
  const [said, setSaid] = useState<Structure | null>(null);
  /* What has already landed, so pressing Save again after a failure finishes the rest and never
     makes one of these twice. */
  const landed = useRef(new Set<string>());

  const ticked = APPRAISAL_ORDER.filter((one) => picked.includes(one));
  const asked = useMemo(
    () => sectionsToAsk(structure, ticked),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ticked` is derived from `picked` each render; that is the input
    [structure, picked],
  );
  const total = 3 + asked.length;
  // 0 appraisals, 1 weights, 2.. what is rated, last = done
  const kind =
    step === 0
      ? "parts"
      : step === 1
        ? "weights"
        : step === total - 1
          ? "done"
          : "competencies";
  const section = asked[step - 2];

  /* The last appraisal is the remainder, so the total is 100 whatever is typed. */
  const shares = balanceWeights(ticked, weights);
  const percent = (appraisal: AppraisalKey) => shares[appraisal] ?? 0;
  const lastOne = ticked[ticked.length - 1];
  const empty = firstWithoutShare(ticked, percent);

  /* What a box shows: what was typed, unless the others have left less than that, and then what it
     really counts for. */
  const shown = (appraisal: AppraisalKey) => {
    const typed = weights[appraisal] ?? "";
    return (Number(typed) || 0) === percent(appraisal)
      ? typed
      : String(percent(appraisal));
  };

  /* What was typed, held to what the other typed appraisals have left. */
  const changeWeight = (appraisal: AppraisalKey, text: string) => {
    const others = ticked
      .slice(0, -1)
      .filter((one) => one !== appraisal)
      .reduce((n, one) => n + percent(one), 0);
    const allowed = 100 - others;
    const typed = Number(text);
    setWeights({
      ...weights,
      [appraisal]:
        text !== "" && Number.isFinite(typed) && typed > allowed
          ? String(allowed)
          : text,
    });
  };

  const toggle = (appraisal: AppraisalKey) => {
    const next = picked.includes(appraisal)
      ? picked.filter((one) => one !== appraisal)
      : [...picked, appraisal];
    setPicked(next);
    /* A part just added starts without a number, and says so, rather than the wizard rewriting the
       others before anything has been pressed. */
  };

  const save_ = async () => {
    if (!editable) {
      setError(refusal);
      return;
    }
    setSaving(true);
    setError(null);
    let phase: "structure" | "competencies" = "structure";
    try {
      /* The whole set, in one write. If the server refuses it, nothing below has run and nothing
         has changed. */
      const saved = await save(structureBody(structure, ticked, percent));
      setSaid(fromWire(saved));

      phase = "competencies";
      for (const id of removed) {
        if (landed.current.has(id)) continue;
        await actions.updateCompetency(id, { active: false });
        landed.current.add(id);
      }
      for (const one of asked) {
        for (const name of added[one.id] ?? []) {
          const key = `${one.id}|${name}`;
          if (landed.current.has(key)) continue;
          await actions.createCompetency({
            name,
            sectionId: one.id,
            scaleMax: 5,
          });
          landed.current.add(key);
        }
      }
      framework.reload();
      reload();
      setStep(total - 1);
    } catch (caught) {
      if (phase === "competencies") {
        setError(
          `The weights are saved. ${actionMessage(caught, "the change to what is rated")} Press Save to finish the rest.`,
        );
      } else {
        const message = actionMessage(caught, "the setup");
        /* A refusal of the one write means nothing was written, which is the point of it being one
           write. A timeout means nobody can say, so it says nothing. */
        setError(
          serverSentence(caught) ? `${message} Nothing was changed.` : message,
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const next = () => {
    setError(null);
    if (step === total - 2) void save_();
    else setStep(step + 1);
  };

  const addDraft = () => {
    const name = draft.trim();
    if (!name || !section) return;
    setAdded({ ...added, [section.id]: [...(added[section.id] ?? []), name] });
    setDraft("");
  };

  const chipsFor = (sectionId: string) => ({
    existing: framework.competencies.filter(
      (c) => c.active && !c.archived && c.sectionId === sectionId,
    ),
    extra: added[sectionId] ?? [],
  });

  const title =
    kind === "parts"
      ? "What counts towards someone's score?"
      : kind === "weights"
        ? "How much does each count?"
        : kind === "done"
          ? "All set"
          : `What do you rate under ${section?.name ?? "this section"}?`;

  const sentences = said?.problems ?? [];

  return (
    <WizardShell
      open={open}
      onClose={onClose}
      step={step}
      total={total}
      title={title}
      onBack={() => setStep(step - 1)}
      onNext={next}
      canNext={
        kind === "parts"
          ? ticked.length > 0
          : kind === "weights"
            ? empty === undefined
            : true
      }
      busy={saving}
      error={error}
      nextLabel={step === total - 2 ? "Save" : "Continue"}
      hideNext={kind === "done"}
    >
      {kind === "parts" && (
        <div className="grid gap-2">
          {choices.map((choice) => {
            const on = ticked.includes(choice.appraisal);
            return (
              <button
                key={choice.appraisal}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(choice.appraisal)}
                className={
                  "flex min-h-14 items-start justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 " +
                  (on
                    ? "border-accent bg-accent-soft text-accent-text"
                    : "border-line bg-surface text-ink hover:border-accent")
                }
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-body font-medium">{choice.name}</span>
                  <span className="text-body-sm text-muted">
                    {choice.description}
                  </span>
                </span>
                {on && (
                  <Check aria-hidden="true" className="mt-1 size-4 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {kind === "weights" && (
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-10">
          <WeightsPie
            slices={ticked.map((one) => ({
              id: one,
              label: nameOf(one),
              percent: percent(one),
            }))}
          />
          <div className="flex flex-1 flex-col gap-3">
            {ticked.map((one, index) => (
              <label
                key={one}
                className="flex items-center justify-between gap-3"
              >
                <span className="flex items-center gap-2 text-body-md text-ink">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full"
                    style={{ background: sliceColour(index) }}
                  />
                  {nameOf(one)}
                </span>
                <span className="w-28">
                  {one === lastOne ? (
                    /* The remainder: worked out, so it is shown and not typed. */
                    <Input
                      type="number"
                      suffix="%"
                      aria-label={nameOf(one)}
                      value={percent(one)}
                      readOnly
                      className="bg-sunken"
                    />
                  ) : (
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      suffix="%"
                      aria-label={nameOf(one)}
                      value={shown(one)}
                      onChange={(event) =>
                        changeWeight(one, event.target.value)
                      }
                    />
                  )}
                </span>
              </label>
            ))}
            {empty !== undefined && (
              <p role="status" className="text-body-sm text-warning-text">
                {nameOf(empty)} needs a share. Give it at least 1%, or take it
                off on the first page.
              </p>
            )}
            <button
              type="button"
              onClick={() => setWeights(evenly(ticked))}
              className="self-start text-body-sm text-accent-text hover:underline"
            >
              Split evenly
            </button>
          </div>
        </div>
      )}

      {kind === "competencies" && section && (
        <>
          <div className="flex flex-wrap gap-2">
            {chipsFor(section.id)
              .existing.filter((c) => !removed.has(c.id))
              .map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  onRemove={() => setRemoved(new Set([...removed, c.id]))}
                />
              ))}
            {chipsFor(section.id).extra.map((name) => (
              <Chip
                key={name}
                label={name}
                onRemove={() =>
                  setAdded({
                    ...added,
                    [section.id]: (added[section.id] ?? []).filter(
                      (n) => n !== name,
                    ),
                  })
                }
              />
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              aria-label="Add one"
              placeholder="Add one"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                /* Enter adds the name; it does not move the wizard on. */
                event.preventDefault();
                event.stopPropagation();
                addDraft();
              }}
            />
            <Button type="button" variant="secondary" onClick={addDraft}>
              <Plus aria-hidden="true" className="size-4" />
              Add
            </Button>
          </div>
        </>
      )}

      {kind === "done" && (
        <div className="flex flex-col gap-4">
          {sentences.length > 0 && (
            <div className="flex flex-col gap-1">
              {sentences.map((problem) => (
                <p
                  key={problem.sentence}
                  role="status"
                  className={
                    "text-body-sm " +
                    (problem.severity === "BLOCKER"
                      ? "text-danger-text"
                      : "text-warning-text")
                  }
                >
                  {problem.sentence}
                </p>
              ))}
              <p className="text-body-sm text-muted">
                Settings, under Appraisal scoring, is where to put that right.
              </p>
            </div>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            <BigChoice selected onClick={() => onDone(true)}>
              Start an appraisal
            </BigChoice>
            <BigChoice onClick={() => onDone(false)}>Later</BigChoice>
          </div>
        </div>
      )}
    </WizardShell>
  );
}
