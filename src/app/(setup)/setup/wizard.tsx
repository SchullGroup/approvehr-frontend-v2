"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { askedQuestions, firstSentence, resumeIndex } from "./questions";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  ApprovalMark,
  Button,
  ButtonLink,
  Field,
  Input,
  ProgressMeter,
  Select,
  Skeleton,
  SuccessMoment,
  TextLink,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import type {
  ApiWizardOption,
  ApiWizardQuestion,
  FeatureKey,
} from "@/lib/api/setup";
import { MODULE_FEATURE_KEYS } from "@/lib/api/setup";
import { NIGERIAN_STATES } from "@/lib/reference/lists";
import { useOrgTaxState } from "@/lib/store/company";
import { useDeductionSwitches } from "@/lib/store/payroll-deductions";
import {
  useWorkLocationList,
  useWorkLocationMutations,
} from "@/lib/store/work-locations";
import type { ApiWorkLocation } from "@/lib/api/attendance";
import {
  PositionError,
  readPosition,
  type PositionFix,
} from "@/lib/geolocation";
import { FEATURE_COPY, useFeatures, useWizard } from "@/lib/store/features";
import { failureMessage } from "@/components/portal/load-failure";
import {
  takePendingVerification,
  type PendingVerification,
} from "@/lib/pending-email-verification";
import { VerificationNudge } from "./verification-nudge";

/**
 * Setup.
 *
 * The second thing a customer sees, and the screen that decides how big the
 * rest of the product looks. Seven questions, one per screen, each answerable
 * from memory by somebody who has never used HR software: how many people you
 * pay, whether you run appraisals, whether you deduct PAYE, whether you run a
 * pension scheme, whether staff check in and out, any extra roles this company
 * needs beyond the eight built in ones, and whether gross pay splits into
 * basic, housing and transport. `shifts`, `loans` and `expenses` used to be
 * three more questions here and are not any more — they still exist as
 * Settings toggles, just no longer asked about during onboarding. See
 * `QUESTION_IDS`'s own header on the API for why that is the one case where a
 * question was removed rather than only ever appended.
 *
 * Three kinds, worth knowing apart. Three decide which **modules** exist and
 * cost nothing to get wrong, because Settings turns them back on. Three decide
 * what the **payroll engine computes**, and getting those wrong is a wrong
 * payslip — a company with no pension scheme, asked nothing, has 8% taken off
 * every salary it runs, and one asked nothing about its salary structure gets
 * a single basic-salary line rather than a guessed three-way split. PAYE and
 * pension's "No" carries the API's own sentence about what it means, on
 * screen, before the click — the salary question has no such sentence,
 * because neither a single line nor a three-way split is unlawful; what the
 * split affects is only which base NHF is charged on, and that lives beside
 * the fields it actually changes, in the sub-form below, rather than blocking
 * the initial click. The last — roles — sets nothing at all; see `RolesStep`
 * below for why it exists here anyway and why it is the one step that can be
 * skipped.
 *
 * ## Three rules it follows
 *
 * **One question per step.** Not a form of five fields. A form invites you to
 * study it; a question invites you to answer it. The answer is a button, never
 * a dropdown-plus-Save.
 *
 * **There is no skip — with one deliberate exception.** Every question gets an
 * answer before the next one shows, and no option is pre-marked as the current
 * or default state — this used to be skippable with a "Now" badge showing what
 * skipping would leave in place, and both let somebody get through setup
 * without deciding anything. The one exception is the roles step: unlike every
 * question above it, getting it wrong is not a wrong payslip or a missing
 * module, so it is allowed to say "skip this, I'll do it later" instead of
 * forcing a decision that has no real consequence either way.
 *
 * **A "yes" that needs a fact gets asked for the fact.** Turning PAYE on is not
 * enough to compute it: `Organization.taxState` decides which state every
 * employee files to, and it used to be possible to answer "Yes" here and land
 * on the dashboard with no state set at all — a blocker that surfaced only
 * when somebody tried to run payroll for real. Answering "Yes" to the PAYE
 * question now asks which state, on the same screen, before letting the
 * wizard move on, so the gap closes at setup time rather than at payroll time.
 *
 * **Progress is the truth.** The bar measures questions *answered on the
 * server*, so a resumed wizard opens where it stopped and the bar agrees with
 * it. It never rounds up to look encouraging.
 *
 * ## The questions are not in this file
 *
 * They come from `GET /setup/wizard` — wording, order, options and the exact
 * flags each answer writes. That is what lets the wording improve without a
 * frontend release, and it is why nothing below hardcodes a question or
 * recomputes what an answer does. (`lib/store/features.ts` keeps one mirrored
 * copy for demonstrations with no API, and says so.)
 */
export function SetupWizard() {
  const wizard = useWizard();
  const features = useFeatures();
  const orgTax = useOrgTaxState();
  /* Only `save` is used here — the wizard writes a fresh split, it does not
     read one back to display, so the hook's own fetch effect (gated on
     `VIEW_SALARIES`) is simply unused rather than worked around. */
  const deductions = useDeductionSwitches();
  /* Not `useWorkLocations()`: that convenience wrapper exposes a create that
     reloads itself but no way to reload after an *update*, and this screen
     needs both — see `confirmOffice` below, which now does either. */
  const offices = useWorkLocationList(false);
  const officeMutations = useWorkLocationMutations();

  /**
   * Where the user has navigated to by hand. `null` means "wherever the server
   * says we got to".
   *
   * Position is **derived**, not synchronised in an effect. Copying the server's
   * step into state on arrival needs a `setState` inside `useEffect`, which is
   * a cascading render and is what `react-hooks/set-state-in-effect` exists to
   * stop. So `resumeAt` is computed every render and this override — only ever
   * written by a click — sits on top of it.
   */
  const [movedTo, setMovedTo] = useState<number | null>(null);
  /**
   * The "confirm your email" nudge, handed off from the register screen.
   *
   * A real side effect (reading and consuming `sessionStorage`), not derived
   * render data, so this is the one piece of state on this screen that
   * belongs in an effect rather than computed inline — same reasoning as the
   * `started` ref on `verify-email-screen.tsx`. Guarded the same way, against
   * the double-invoke React does in development. Rendered from `Frame`
   * rather than threaded through every branch below it as a prop: `Frame` is
   * already the one wrapper every branch but `Done` returns through, and this
   * screen has no persistent shell around it to fall back on — `(setup)`'s
   * own `layout.tsx` is deliberately chrome-free, so
   * `components/portal/verification-banner.tsx` never reaches this route.
   */
  const [pending, setPending] = useState<PendingVerification | null>(null);
  const pendingChecked = useRef(false);
  useEffect(() => {
    if (pendingChecked.current) return;
    pendingChecked.current = true;
    setPending(takePendingVerification());
  }, []);
  const nudge = pending && (
    <VerificationNudge
      email={pending.email}
      hint={pending.hint}
      onDismiss={() => setPending(null)}
    />
  );
  /**
   * `null` until something happens: the wizard has not been finished *in this
   * visit*. That is a different fact from "setup is complete", which the server
   * owns, and the two produce different sentences on the last screen.
   */
  const [phase, setPhase] = useState<"done" | null>(null);
  /** The option currently being saved, so only that button spins. */
  const [busy, setBusy] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  /** Why the last answer, or finishing, was refused. Said under the answers. */
  const [refusal, setRefusal] = useState<string | null>(null);
  const [finishFailed, setFinishFailed] = useState(false);
  /**
   * Set the moment an option that turns PAYE on is chosen and the
   * organisation has no tax state on file yet. While this holds a value, the
   * wizard does not advance — the state prompt below is the only next step,
   * not an extra screen to click past.
   */
  const [awaitingTaxState, setAwaitingTaxState] = useState(false);
  const [taxStateChoice, setTaxStateChoice] = useState("");
  const [savingTaxState, setSavingTaxState] = useState(false);
  const [taxStateError, setTaxStateError] = useState<string | null>(null);
  /**
   * Same shape as the tax-state prompt above, for the same reason: turning
   * attendance on raises a question that has to be answered *here*, because
   * a clock-in with nowhere to clock in to is a feature that looks switched
   * on and does nothing. The company's first office is that answer.
   */
  const [awaitingOffice, setAwaitingOffice] = useState(false);
  const [officeName, setOfficeName] = useState("Head office");
  const [officeAddress, setOfficeAddress] = useState("");
  const [officeFix, setOfficeFix] = useState<PositionFix | null>(null);
  const [locating, setLocating] = useState(false);
  const [savingOffice, setSavingOffice] = useState(false);
  const [officeError, setOfficeError] = useState<string | null>(null);
  /**
   * Reopening the office form to change what was already saved, rather than
   * creating a second office — `null` while the form (if open at all) is
   * making the *first* one. Set only by the "Edit" line under an answered
   * attendance question, never by the initial "Yes".
   */
  const [editingLocationId, setEditingLocationId] = useState<string | null>(
    null,
  );
  /**
   * Same shape as the tax-state and office prompts above, for the same
   * reason: "yes, I split gross pay" is not answerable by clicking an option,
   * it needs three numbers a person has to type and check sum to 100 —
   * exactly the shape `sets`/`payroll` cannot express, which is why the
   * question itself writes nothing (see `QUESTIONS.salaryStructure` on the
   * API). "No" needs none of this: 100% basic is already the default a fresh
   * `PayrollSettings` row gets.
   */
  const [awaitingSalarySplit, setAwaitingSalarySplit] = useState(false);
  const [splitBasic, setSplitBasic] = useState("");
  const [splitHousing, setSplitHousing] = useState("");
  const [splitTransport, setSplitTransport] = useState("");
  const [savingSplit, setSavingSplit] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);

  /* Every question but "roles", which a new company could not answer (U58). */
  const questions = useMemo(
    () => askedQuestions(wizard.questions),
    [wizard.questions],
  );
  const total = questions.length;
  /* The first asked question past the company's `step`, or the last one when
     everything is answered. */
  const resumeAt = resumeIndex(questions, wizard.step);
  const index = movedTo ?? resumeAt;
  const done =
    phase === "done" || (!wizard.loading && wizard.setupCompletedAt !== null);

  const finish = useCallback(async () => {
    setFinishing(true);
    setFinishFailed(false);
    setRefusal(null);
    try {
      await wizard.complete();
      setPhase("done");
    } catch (error) {
      setFinishFailed(true);
      setRefusal(reasonFor(error));
    } finally {
      setFinishing(false);
    }
  }, [wizard]);

  /** What "answer accepted" does next — the shared tail of both paths below. */
  const advance = useCallback(async () => {
    if (index + 1 < total) setMovedTo(index + 1);
    else await finish();
  }, [index, total, finish]);

  const choose = async (
    question: ApiWizardQuestion,
    option: ApiWizardOption,
  ) => {
    setBusy(option.value);
    setRefusal(null);
    setFinishFailed(false);
    try {
      await wizard.answer(question.id, option.value);
      if (option.payroll?.payeEnabled && !orgTax.taxState) {
        setTaxStateChoice("");
        setTaxStateError(null);
        setAwaitingTaxState(true);
      } else if (
        question.id === "attendance" &&
        option.sets.attendance === true &&
        offices.locations.length === 0
      ) {
        /* Only when they have no office on file. A company coming back to
           change this answer already has somewhere to clock in, and asking
           again would create a second one. */
        setOfficeError(null);
        setAwaitingOffice(true);
      } else if (question.id === "salaryStructure" && option.value === "yes") {
        setSplitBasic("");
        setSplitHousing("");
        setSplitTransport("");
        setSplitError(null);
        setAwaitingSalarySplit(true);
      } else {
        await advance();
      }
    } catch (error) {
      setRefusal(reasonFor(error));
    } finally {
      setBusy(null);
    }
  };

  const confirmTaxState = async () => {
    if (!taxStateChoice) {
      setTaxStateError("Choose a state.");
      return;
    }
    setSavingTaxState(true);
    setTaxStateError(null);
    const ok = await orgTax.setTaxState(taxStateChoice);
    setSavingTaxState(false);
    if (!ok) {
      setTaxStateError("That could not be saved. Try again.");
      return;
    }
    setAwaitingTaxState(false);
    await advance();
  };

  const confirmSalarySplit = async () => {
    const basic = Number(splitBasic) || 0;
    const housing = Number(splitHousing) || 0;
    const transport = Number(splitTransport) || 0;
    const sum = basic + housing + transport;
    if (Math.abs(sum - 100) > 0.01) {
      setSplitError(`These add up to ${sum}%. They need to make 100%.`);
      return;
    }
    setSavingSplit(true);
    setSplitError(null);
    try {
      await deductions.save({
        basicPercent: basic / 100,
        housingPercent: housing / 100,
        transportPercent: transport / 100,
      });
      setAwaitingSalarySplit(false);
      await advance();
    } catch (error) {
      setSplitError(
        error instanceof ApiError
          ? error.message
          : "That could not be saved. Try again.",
      );
    } finally {
      setSavingSplit(false);
    }
  };

  /**
   * Capture where the office is from the browser, rather than asking for
   * latitude.
   *
   * There is no geocoding in this product — no maps key, no places API — so
   * an address cannot be turned into coordinates. What is available is the
   * device's own position, and the person setting a company up is very often
   * sitting in the office they are describing. One tap beats reading two
   * six-decimal numbers off a maps app, which is what the settings screen
   * has to ask for later.
   *
   * Entirely optional. Without it the office is still created and staff can
   * still clock in; what is missing is only the check on *where* from.
   */
  const captureOfficeLocation = async () => {
    setLocating(true);
    setOfficeError(null);
    try {
      setOfficeFix(await readPosition());
    } catch (error) {
      setOfficeFix(null);
      setOfficeError(
        error instanceof PositionError
          ? error.message
          : "Your browser would not say where you are. You can set this later in Settings.",
      );
    } finally {
      setLocating(false);
    }
  };

  const confirmOffice = async () => {
    if (!officeName.trim()) {
      setOfficeError("Give the place a name.");
      return;
    }
    setSavingOffice(true);
    setOfficeError(null);
    try {
      /* All three together or none — the API refuses a half-built fence, and
         `readPosition` gives both coordinates at once. 150m covers a building
         and its car park, which is the settings screen's own guidance for a
         first radius. */
      const fence = officeFix
        ? {
            latitude: officeFix.latitude,
            longitude: officeFix.longitude,
            radiusMetres: 150,
          }
        : {};
      if (editingLocationId) {
        /* A correction to what is already on file, not a second office —
           `null` clears the address rather than a blank string leaving the
           old one in place, which is what `WorkLocationPatch` means by
           "absent leaves a field alone; `null` clears it". */
        await officeMutations.update(editingLocationId, {
          name: officeName.trim(),
          addressLine: officeAddress.trim() ? officeAddress.trim() : null,
          ...fence,
        });
        offices.reload();
        setAwaitingOffice(false);
        setEditingLocationId(null);
        /* Correcting an answer already on this question does not move
           forward — only a fresh "Yes" does that. */
        return;
      }
      await officeMutations.create({
        name: officeName.trim(),
        ...(officeAddress.trim() ? { addressLine: officeAddress.trim() } : {}),
        ...fence,
      });
      offices.reload();
      setAwaitingOffice(false);
      await advance();
    } catch (error) {
      setOfficeError(
        error instanceof ApiError
          ? error.message
          : "That could not be saved. Try again.",
      );
    } finally {
      setSavingOffice(false);
    }
  };

  /**
   * Reopen the office form on what is already saved, rather than the blank
   * "Head office" a fresh answer starts from. Only reachable once an office
   * exists — see the preview line below, which is the only thing that renders
   * this button.
   */
  const openEditOffice = (office: ApiWorkLocation) => {
    setOfficeName(office.name);
    setOfficeAddress(office.addressLine ?? "");
    setOfficeFix(
      office.latitude !== null && office.longitude !== null
        ? {
            latitude: office.latitude,
            longitude: office.longitude,
            /* Not a real reading — the office has no stored accuracy, only a
               fence. `accuracyMetres` is never sent to the API or shown on
               screen; it exists purely as `PositionFix`'s third field. */
            accuracyMetres: 0,
          }
        : null,
    );
    setOfficeError(null);
    setEditingLocationId(office.id);
    setAwaitingOffice(true);
  };

  /* ------------------------------------------------------------ loading */

  if (wizard.loading) {
    return (
      <Frame nudge={nudge}>
        <Skeleton className="h-1 w-full" />
        <Skeleton className="mt-12 h-9 w-4/5" />
        <Skeleton className="mt-3 h-4 w-3/5" />
        <div className="mt-10 grid gap-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      </Frame>
    );
  }

  if (wizard.error) {
    return (
      <Frame nudge={nudge}>
        <h1 className="text-h2 text-ink">Setup did not load</h1>
        <p className="mt-3">{failureMessage(wizard.error, "your setup")}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="accent" onClick={wizard.reload}>
            Try again
          </Button>
          <ButtonLink href="/dashboard" variant="outline">
            Go to Home
          </ButtonLink>
        </div>
      </Frame>
    );
  }

  if (done) {
    return (
      <Done
        /* Modules only. The three employee-record field groups are switchable
           in Settings and default on, so listing them here would report
           "you turned on Bank accounts" to somebody who answered five
           questions about shifts and loans. */
        flags={MODULE_FEATURE_KEYS.filter((key) => features[key])}
      />
    );
  }

  const question = questions[index];
  /* Nothing to ask, or somebody without settings access: they can see the
     questions and not answer them, so it is said once instead. */
  if (!question || !wizard.canAnswer) {
    return (
      <Frame nudge={nudge}>
        <h1 className="text-h2 text-ink">
          {question
            ? "Whoever manages settings does this part"
            : "There is nothing to set up"}
        </h1>
        <p className="mt-3">Everything you can use already works.</p>
        <ButtonLink href="/dashboard" variant="accent" className="mt-6">
          Go to Home
        </ButtonLink>
      </Frame>
    );
  }

  /* ---------------------------------------------------------- follow-ups */

  /* One question a screen, so what an answer raises takes the screen over
     rather than opening in a box under it. */

  if (awaitingTaxState) {
    return (
      <Frame nudge={nudge}>
        <Step
          title="Which state do you file PAYE to?"
          lead="Used for anybody whose own record does not say."
          busy={savingTaxState}
          onBack={() => setAwaitingTaxState(false)}
          onContinue={() => void confirmTaxState()}
        >
          <Field
            label="State"
            {...(taxStateError ? { error: taxStateError } : {})}
          >
            <Select
              value={taxStateChoice}
              disabled={savingTaxState}
              onChange={(e) => {
                const next = e.target.value;
                setTaxStateChoice(next);
                setTaxStateError(null);
              }}
            >
              <option value="" disabled>
                Choose a state
              </option>
              {NIGERIAN_STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </Select>
          </Field>
        </Step>
      </Frame>
    );
  }

  if (awaitingOffice) {
    return (
      <Frame nudge={nudge}>
        <Step
          title="Where do people clock in?"
          {...(editingLocationId
            ? {}
            : { lead: "Start with one place. You can add more in Settings." })}
          busy={savingOffice}
          continueLabel={editingLocationId ? "Save" : "Continue"}
          refusal={officeError}
          onBack={() => {
            setAwaitingOffice(false);
            setEditingLocationId(null);
            setOfficeError(null);
          }}
          onContinue={() => void confirmOffice()}
        >
          <Field label="Name">
            <Input
              value={officeName}
              disabled={savingOffice}
              placeholder="Head office"
              onChange={(e) => {
                const next = e.target.value;
                setOfficeName(next);
              }}
            />
          </Field>
          <Field label="Address" optional>
            <Input
              value={officeAddress}
              disabled={savingOffice}
              placeholder="12 Allen Avenue, Ikeja, Lagos"
              onChange={(e) => {
                const next = e.target.value;
                setOfficeAddress(next);
              }}
            />
          </Field>

          {/* The geofence, offered rather than demanded. An address cannot be
              turned into coordinates — there is no geocoding here — but the
              browser knows where this device is, and whoever is setting the
              company up is usually sitting in the office they are describing. */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-4">
            <p className="min-w-0 flex-1 basis-60 text-body-sm">
              {officeFix
                ? "Clock-ins are accepted within 150m of this spot."
                : "At the office now? Only accept clock-ins from near here."}
            </p>
            {officeFix ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setOfficeFix(null)}
              >
                Undo
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                loading={locating}
                disabled={savingOffice}
                onClick={() => void captureOfficeLocation()}
              >
                Use my current location
              </Button>
            )}
          </div>
        </Step>
      </Frame>
    );
  }

  if (awaitingSalarySplit) {
    const parts = [
      { label: "Basic", value: splitBasic, set: setSplitBasic },
      { label: "Housing", value: splitHousing, set: setSplitHousing },
      { label: "Transport", value: splitTransport, set: setSplitTransport },
    ];
    const splitTotal = parts.reduce(
      (sum, part) => sum + (Number(part.value) || 0),
      0,
    );
    return (
      <Frame nudge={nudge}>
        <Step
          title="How does gross pay split up?"
          lead="Pension and the National Housing Fund are charged on the parts you use. A bigger basic share means more NHF on the same gross."
          busy={savingSplit}
          refusal={splitError}
          onBack={() => setAwaitingSalarySplit(false)}
          onContinue={() => void confirmSalarySplit()}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            {parts.map((part) => (
              <Field key={part.label} label={part.label}>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={part.value}
                  disabled={savingSplit}
                  suffix="%"
                  onChange={(e) => {
                    const next = e.target.value;
                    part.set(next);
                    setSplitError(null);
                  }}
                />
              </Field>
            ))}
          </div>
          <p className="tabular flex items-baseline justify-between border-t border-line pt-3 text-body-sm">
            <span>Total</span>
            <span className="font-medium text-ink">{splitTotal}%</span>
          </p>
        </Step>
      </Frame>
    );
  }

  /* ------------------------------------------------------------ question */

  /* `step` counts answers, so a question at or below it has been answered —
     which is what makes marking its answer honest rather than a default
     dressed up as one. See `chosenOption`. */
  const answered = question.step <= wizard.step;
  const chosen = answered
    ? chosenOption(
        question,
        features as unknown as Record<string, unknown>,
        wizard.deductions as unknown as Record<string, unknown> | null,
      )
    : null;
  const waiting = busy !== null || finishing;
  const office = offices.locations[0];

  /* Going back is to look, not only to change, so an answered question can be
     left as it is. Through the same door as picking it, so an answer that still
     needs a state or an office asks for it. */
  const keep = () => {
    const option = question.options.find((one) => one.value === chosen);
    if (option) void choose(question, option);
    else setMovedTo(index + 1);
  };

  return (
    <Frame nudge={nudge}>
      <ProgressMeter
        value={index}
        max={total}
        showValue={false}
        tone="accent"
        size="sm"
      />
      {/* Keyed, so each question arrives rather than swapping its words. */}
      <div key={question.id} className="animate-rise">
        <p className="tabular mt-10 text-body-sm font-medium text-muted">
          {index + 1} of {total}
        </p>
        <h1 className="mt-2 text-h2 text-balance text-ink">
          {question.question}
        </h1>
        <p className="mt-3 text-muted">{question.help}</p>

        <div className="mt-8 grid gap-3">
          {question.options.map((option) => (
            <div key={option.value} className="flex flex-col gap-1.5">
              <OptionButton
                option={option}
                chosen={chosen === option.value}
                busy={busy === option.value}
                disabled={waiting}
                onSelect={() => void choose(question, option)}
              />
              {/* The rest of the API's sentence, outside the button: a
                disclosure inside a button is not allowed (L36). */}
              {option.consequence && firstSentence(option.consequence).rest && (
                <details className="px-5 text-body-sm text-muted">
                  <summary className="cursor-pointer font-medium text-accent-text">
                    More
                  </summary>
                  <p className="mt-1">
                    {firstSentence(option.consequence).rest}
                  </p>
                </details>
              )}
            </div>
          ))}
        </div>

        {/* The two answers that are also a fact: the state filed to, and where
            people clock in. Shown on the way back, with a way to change them. */}
        {answered && question.id === "paye" && orgTax.taxState && (
          <AnsweredLine
            disabled={waiting}
            onChange={() => {
              setTaxStateChoice(orgTax.taxState ?? "");
              setTaxStateError(null);
              setAwaitingTaxState(true);
            }}
          >
            Filing to {orgTax.taxState}
          </AnsweredLine>
        )}
        {answered && question.id === "attendance" && office && (
          /* More than one office, and Settings has the list: changing one by
             name here would be guessing which one somebody means. */
          <AnsweredLine
            disabled={waiting}
            {...(offices.locations.length === 1
              ? { onChange: () => openEditOffice(office) }
              : {})}
          >
            Clocking in at {offices.locations.map((one) => one.name).join(", ")}
          </AnsweredLine>
        )}

        {refusal && (
          <p role="alert" className="mt-6 text-body-sm text-ink">
            {refusal}
          </p>
        )}

        {(index > 0 || index < resumeAt || finishFailed) && (
          <div className="mt-8 flex items-center justify-between gap-3">
            {index > 0 ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setRefusal(null);
                  setMovedTo(index - 1);
                }}
                disabled={waiting}
              >
                Back
              </Button>
            ) : (
              <span />
            )}
            {finishFailed ? (
              <Button
                variant="accent"
                loading={finishing}
                onClick={() => void finish()}
              >
                Finish setup
              </Button>
            ) : (
              index < resumeAt && (
                <Button variant="outline" disabled={waiting} onClick={keep}>
                  Next
                </Button>
              )
            )}
          </div>
        )}
      </div>
    </Frame>
  );
}

/* -------------------------------------------------------------------------- */

function reasonFor(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Try again.";
}

/**
 * Which option this company is already on, or `null`.
 *
 * ## Read the call site before changing this
 *
 * It is consulted **only for a question that has already been answered** —
 * `question.step <= wizard.step`. That restriction is the whole reason this
 * is safe to have at all, given that this file's own header says no option is
 * pre-marked as the current state.
 *
 * The thing that rule was written against was a "Now" badge marking a
 * *default* on a question nobody had answered yet, which let somebody click
 * through setup without ever deciding anything. Marking what you actually
 * chose, on a question you actually answered, is the opposite of that: going
 * Back and finding both options blank reads as though the answer was thrown
 * away, and the answer was not thrown away — it is on the server, which is
 * where the values compared below come from.
 *
 * ## Matching on what the answer *wrote*, not on a stored answer
 *
 * There is no "which option did they pick" column anywhere: `POST
 * /wizard/answer` applies `option.sets` to `OrgFeatures` and `option.payroll`
 * to `PayrollSettings` and keeps no record of the option itself. So the
 * option is identified by its effect — the one whose whole patch agrees with
 * the current state. An option that constrains nothing is skipped rather than
 * matching vacuously.
 */
function chosenOption(
  question: ApiWizardQuestion,
  features: Record<string, unknown>,
  deductions: Record<string, unknown> | null,
): string | null {
  for (const option of question.options) {
    const sets = Object.entries(option.sets);
    const payroll = Object.entries(option.payroll ?? {});
    if (sets.length + payroll.length === 0) continue;
    const agrees =
      sets.every(([key, value]) => features[key] === value) &&
      payroll.every(([key, value]) => deductions?.[key] === value);
    if (agrees) return option.value;
  }
  return null;
}

/** The column every screen of the wizard sits in. */
function Frame({
  nudge,
  children,
}: {
  /** From `SetupWizard`'s own `pending` state — see the note there. */
  nudge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-xl px-5 pb-16 pt-6 sm:px-7 sm:pt-12">
      {nudge}
      {children}
    </div>
  );
}

/** What an answer raised, as a screen of its own: a few boxes and one button. */
function Step({
  title,
  lead,
  busy,
  refusal = null,
  continueLabel = "Continue",
  onBack,
  onContinue,
  children,
}: {
  title: string;
  lead?: string;
  busy: boolean;
  refusal?: string | null;
  continueLabel?: string;
  onBack: () => void;
  onContinue: () => void;
  children: React.ReactNode;
}) {
  return (
    <form
      noValidate
      className="animate-rise pt-8"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onContinue();
      }}
    >
      <h1 className="text-h2 text-balance text-ink">{title}</h1>
      {lead && <p className="mt-3 text-muted">{lead}</p>}
      <div className="mt-8 flex flex-col gap-5">{children}</div>
      {refusal && (
        <p role="alert" className="mt-6 text-body-sm text-ink">
          {refusal}
        </p>
      )}
      <div className="mt-8 flex items-center justify-between gap-3">
        <Button variant="ghost" disabled={busy} onClick={onBack}>
          Back
        </Button>
        <Button type="submit" variant="accent" loading={busy}>
          {continueLabel}
        </Button>
      </div>
    </form>
  );
}

/** The fact behind an answer already given, and the way to change it. */
function AnsweredLine({
  onChange,
  disabled,
  children,
}: {
  onChange?: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <p className="mt-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-y border-line py-3 text-body-sm text-ink">
      <span className="min-w-0">{children}</span>
      {onChange && (
        <button
          type="button"
          className="cursor-pointer font-medium text-accent-text underline-offset-4 hover:underline"
          disabled={disabled}
          onClick={onChange}
        >
          Change
        </button>
      )}
    </p>
  );
}

/**
 * One answer. Pressing it is the answer: there is no second button to find.
 *
 * `consequence` is what choosing it means in practice, shown before it is
 * chosen and never as a warning after.
 */
function OptionButton({
  option,
  chosen,
  busy,
  disabled,
  onSelect,
}: {
  option: ApiWizardOption;
  /** Only ever true on a question already answered — see `chosenOption`. */
  chosen: boolean;
  busy: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={chosen}
      aria-busy={busy || undefined}
      className={cn(
        "flex min-h-16 w-full cursor-pointer items-center justify-between gap-4 rounded-lg border px-5 py-4 text-left",
        "transition-[border-color,background-color,transform] duration-150 ease-out active:scale-[0.99]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text",
        "disabled:cursor-default disabled:active:scale-100",
        busy || chosen
          ? "border-accent bg-surface"
          : "border-line bg-surface hover:border-control-line hover:bg-canvas disabled:opacity-60",
      )}
    >
      <span className="min-w-0">
        <span className="block font-medium text-ink">
          {option.label.replace(" \u2014 ", ", ")}
        </span>
        {option.consequence && (
          <span className="mt-1 block text-body-sm text-muted">
            {firstSentence(option.consequence).first}
          </span>
        )}
      </span>
      {busy ? (
        <Loader2
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin text-accent-text"
        />
      ) : (
        chosen && (
          <Check
            aria-hidden="true"
            className="size-4 shrink-0 text-accent-text"
          />
        )
      )}
    </button>
  );
}

/* -------------------------------------------------------------------------- */

/** Set up. The next thing is people: one at a time, or the list they have. */
function Done({ flags }: { flags: FeatureKey[] }) {
  const on = flags
    .filter((key) => !FEATURE_COPY[key].soon)
    .map((key) => FEATURE_COPY[key].label);
  return (
    <Frame>
      <SuccessMoment
        headingLevel={1}
        focusHeading
        art={<ApprovalMark state="done" size={84} />}
        title="You are set up"
        lead="Next, add the people you pay."
        details={
          on.length > 0
            ? [
                <span key="on">
                  Turned on: {on.join(", ")}.{" "}
                  <TextLink href="/settings/features">Change</TextLink>
                </span>,
              ]
            : []
        }
        actions={
          <>
            <ButtonLink href="/people/new" variant="accent">
              Add your first employee
            </ButtonLink>
            <ButtonLink href="/people/import" variant="outline">
              Import a staff list
            </ButtonLink>
            <ButtonLink href="/dashboard" variant="ghost">
              Go to Home
            </ButtonLink>
          </>
        }
      />
    </Frame>
  );
}
