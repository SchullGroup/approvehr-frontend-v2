"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  Button,
  Disclosure,
  Field,
  IconButton,
  Input,
  LedgerSection,
  LoadState,
  Modal,
  SegmentedControl,
} from "@/components/ui";
import { InfoTooltip } from "@/components/ui/field";
import {
  HeatMap,
  StreakLead,
  WeekBars,
  WellnessArt,
} from "@/components/wellness";
import {
  BACKFILL_DAYS,
  METRIC_LABEL,
  WELLNESS_LIMITS,
  consentRequired,
  consentStale,
  type ApiConsent,
  type ApiConsents,
  type ApiLogEntry,
  type ApiSummary,
  type WellnessMetric,
} from "@/lib/api/wellness";
import { addDays } from "@/lib/projects/dates";
import { useOrgTimezone } from "@/lib/store/session";
import {
  useMyConsents,
  useMyLogs,
  useMySummary,
  useWellnessActions,
  useWellnessSettings,
} from "@/lib/store/wellness";
import { formatDateShort } from "@/lib/time";
import { useToday } from "@/lib/use-today";
import {
  amountText,
  compactCount,
  dayWord,
  daysText,
  entryProblem,
  valueOn,
  weekEndingOn,
  weekPoints,
  weekTotals,
} from "@/lib/wellness/format";
import {
  bestDay,
  daysAgoText,
  heatGrid,
  lastRun,
  loggedDays,
  streakOf,
  weekDots,
} from "@/lib/wellness/streak";
import { DialogActions, refusalText } from "../settings/setting-rows";
import { WellnessAction } from "./wellness-shell";
import { YourData } from "./your-data";

/**
 * Overview: your run of days, today's steps and water, and the days before.
 *
 * ## Nothing is logged until the person says so
 *
 * The first thing here, for somebody who has not agreed, is the consent and
 * nothing else: no empty log, no entry form, no chart of nothing. The wording is
 * the API's own and is shown in full with the version it came from, because what
 * a person agreed to has to be recoverable from the words they were shown. The
 * floor is shown beside it (the API makes it readable to everybody for exactly
 * this screen), since "your employer sees results only when enough people take
 * part" is only honest if the number is the real one.
 *
 * ## What is not on this page
 *
 * A target. There is no "8 glasses" and no ring to close: the limits the server
 * enforces are sanity bounds against a typo, not a claim about health, so the
 * screen shows what was logged and nothing about whether it was enough.
 */

/**
 * The amounts one press adds. Conveniences, not targets: nothing here says what
 * a person should log, and the server's limits are a separate matter.
 */
const QUICK = {
  WATER_ML: [250, 500],
  STEPS: [1000, 5000],
} as const;

const METRICS = ["STEPS", "WATER_ML"] as const;

const METRIC_OPTIONS: { value: WellnessMetric; label: string }[] = METRICS.map(
  (metric) => ({ value: metric, label: METRIC_LABEL[metric] }),
);

export function OverviewScreen() {
  const consents = useMyConsents();

  const tracking = consents.data?.consents.find(
    (consent) => consent.purpose === "SELF_TRACKING",
  );

  return (
    <LoadState
      loading={consents.loading}
      error={consents.error}
      onRetry={consents.reload}
      hasData={consents.data !== null}
      subject="your wellness record"
      skeleton="list"
    >
      {consents.data && tracking ? (
        tracking.granted ? (
          <Tracking consents={consents.data} onChanged={consents.reload} />
        ) : (
          <NotTracking
            consent={tracking}
            version={consents.data.version}
            onChanged={consents.reload}
          />
        )
      ) : null}
    </LoadState>
  );
}

/* ----------------------------------------------------------------- consent */

function NotTracking({
  consent,
  version,
  onChanged,
}: {
  consent: ApiConsent;
  version: string;
  onChanged: () => void;
}) {
  const timeZone = useOrgTimezone();
  return (
    <div className="flex flex-col gap-12">
      <div className="flex max-w-3xl flex-col gap-6 sm:flex-row sm:gap-8">
        <WellnessArt name="avocado" mood="happy" size={104} />
        <TrackingConsent
          consent={consent}
          version={version}
          onAgreed={onChanged}
          onStale={onChanged}
        />
      </div>
      {/* Somebody who stopped and kept their log can still have it deleted. */}
      {consent.withdrawnAt && (
        <div className="max-w-3xl">
          <p className="mb-6 text-body-sm text-muted">
            You turned this off on{" "}
            {formatDateShort(consent.withdrawnAt, timeZone)}.
          </p>
          <YourData tracking={false} onChanged={onChanged} />
        </div>
      )}
    </div>
  );
}

/**
 * The agreement to keep a record: the API's title and statement in full, who
 * sees what, and the button. Shown on Overview and as the first step of joining
 * a challenge, in the same words.
 */
export function TrackingConsent({
  consent,
  version,
  onAgreed,
  onStale,
  onCancel,
}: {
  consent: ApiConsent;
  version: string;
  onAgreed: () => void;
  /** The wording moved on: the caller asks for it again. */
  onStale: () => void;
  /** In a dialog: the way out, beside the button. */
  onCancel?: () => void;
}) {
  /* The floor is part of what a person agrees to, so the agreement is not
     offered while it cannot say what the number is. Only this needs it: somebody
     who is already tracking has no use for the setting here. */
  const settings = useWellnessSettings();
  const actions = useWellnessActions();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const heading = useId();

  const grant = async () => {
    setBusy(true);
    setSaid(null);
    try {
      await actions.grantConsent("SELF_TRACKING", version);
      onAgreed();
    } catch (error) {
      if (consentStale(error)) {
        /* The wording moved on while this was open. Showing the new text is the
           whole point of refusing, so the screen reloads and asks again. */
        setSaid("The wording changed. Read it again before you agree.");
        onStale();
      } else {
        setSaid(refusalText(error));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <LoadState
      loading={settings.loading}
      error={settings.error}
      onRetry={settings.reload}
      hasData={settings.data !== null}
      subject="the privacy floor"
      skeleton="detail"
    >
      {settings.data && (
        <section aria-labelledby={heading} className="min-w-0">
          <h2 id={heading} className="text-h4 text-ink">
            {consent.title}
          </h2>
          <p className="mt-3 text-body-sm leading-relaxed text-body">
            {consent.statement}
          </p>
          <p className="mt-3 text-body-sm leading-relaxed text-body">
            Your employer sees totals only once at least{" "}
            {settings.data.privacyFloor} people take part.{" "}
            <span className="inline-flex align-middle">
              <InfoTooltip
                id="wellness-floor"
                label="About what your employer sees"
                text={`Counts and totals, never anybody's own figures. The number is set for the company and can never be lower than ${String(settings.data.privacyFloorMinimum)}.`}
              />
            </span>
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button
              variant="accent"
              loading={busy}
              onClick={() => void grant()}
            >
              Turn on tracking
            </Button>
            {onCancel && (
              <Button variant="ghost" disabled={busy} onClick={onCancel}>
                Cancel
              </Button>
            )}
            {said && (
              <p role="alert" className="min-w-0 text-body-sm text-ink">
                {said}
              </p>
            )}
          </div>
        </section>
      )}
    </LoadState>
  );
}

/* ---------------------------------------------------------------- tracking */

/** How far back the summary reaches: thirteen weeks and a few days, for the heat map. */
const SUMMARY_DAYS = 90;
/** The weeks a bar looks back over for the person's own best day. */
const BEST_DAY_WEEKS = 4;

function Tracking({
  consents,
  onChanged,
}: {
  consents: ApiConsents;
  onChanged: () => void;
}) {
  const today = useToday();
  const timeZone = useOrgTimezone();
  const windowFrom = addDays(today, -SUMMARY_DAYS);

  const summary = useMySummary(windowFrom, today);
  const logs = useMyLogs(addDays(today, -BACKFILL_DAYS));

  const tracking = consents.consents.find(
    (consent) => consent.purpose === "SELF_TRACKING",
  );
  const deviceSync = consents.consents.find(
    (consent) => consent.purpose === "DEVICE_SYNC",
  );
  const hasDeviceTotal = (logs.data ?? []).some(
    (entry) => entry.source === "DEVICE",
  );

  const reload = () => {
    summary.reload();
    logs.reload();
  };

  const [adding, setAdding] = useState(false);
  const days = summary.data;
  const entries = logs.data;

  return (
    <LoadState
      loading={summary.loading || logs.loading}
      error={summary.error ?? logs.error}
      onRetry={reload}
      hasData={days !== null && entries !== null}
      subject="your week"
      skeleton="list"
    >
      {days && entries && (
        <div className="flex flex-col gap-12">
          <WellnessAction>
            <Button variant="accent" onClick={() => setAdding(true)}>
              Add an entry
            </Button>
          </WellnessAction>

          <YourRun summary={days} today={today} windowFrom={windowFrom} />

          <LedgerSection title="Today">
            <ul className="divide-y divide-line border-y border-line">
              {METRICS.map((metric) => (
                <TodayRow
                  key={metric}
                  metric={metric}
                  today={today}
                  summary={days}
                  deviceNote={
                    metric === "STEPS" &&
                    (hasDeviceTotal || deviceSync?.granted === true)
                  }
                  onAdded={reload}
                  onConsentGone={onChanged}
                />
              ))}
            </ul>
          </LedgerSection>

          {days.days.length > 0 && <YourDays summary={days} today={today} />}

          <div className="flex flex-col gap-8">
            {entries.length > 0 && (
              <Entries entries={entries} today={today} onChanged={reload} />
            )}
            <YourData
              tracking
              trackingText={
                tracking?.grantedAt
                  ? `On since ${formatDateShort(tracking.grantedAt, timeZone)}`
                  : "On"
              }
              deviceSyncOn={deviceSync?.granted === true}
              onChanged={() => {
                onChanged();
                reload();
              }}
            />
          </div>

          {adding && (
            <AddEntryDialog
              today={today}
              onClose={() => setAdding(false)}
              onAdded={() => {
                setAdding(false);
                reload();
              }}
              onConsentGone={() => {
                setAdding(false);
                onChanged();
              }}
            />
          )}
        </div>
      )}
    </LoadState>
  );
}

/** Derived from the summary this screen already holds, and kept nowhere. */
function YourRun({
  summary,
  today,
  windowFrom,
}: {
  summary: ApiSummary;
  today: string;
  windowFrom: string;
}) {
  const logged = loggedDays(summary);
  const streak = streakOf(logged, today, windowFrom);
  const last = streak.days === 0 ? lastRun(logged, today, windowFrom) : null;
  return (
    <StreakLead
      streak={streak}
      last={last}
      dots={weekDots(logged, today)}
      {...(last ? { lastRunText: daysAgoText(last.endedOn, today) } : {})}
    />
  );
}

/**
 * One metric, today: what was logged, and one press to add more.
 *
 * ## The bar is drawn against the person's own best day, and says so
 *
 * There is no target to fill: no goal in the API, no health claim to make and
 * nowhere in the browser to keep one. So the mark is the best day this person
 * had in the previous four weeks, taken from their own summary and worded as
 * exactly that. Beating it says "a new best for you" and nothing about health.
 * Before there is an earlier day there is no bar.
 */
function TodayRow({
  metric,
  today,
  summary,
  deviceNote,
  onAdded,
  onConsentGone,
}: {
  metric: WellnessMetric;
  today: string;
  summary: ApiSummary;
  /** Steps only, and only when a phone has sent a total. */
  deviceNote: boolean;
  onAdded: () => void;
  onConsentGone: () => void;
}) {
  const actions = useWellnessActions();
  const [adding, setAdding] = useState<number | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const value = valueOn(summary, metric, today);
  const mark = bestDay(
    summary,
    metric,
    addDays(today, -7 * BEST_DAY_WEEKS),
    today,
  );
  const newBest = value !== null && mark !== null && value > mark.value;

  const add = async (amount: number) => {
    setAdding(amount);
    setRefused(null);
    try {
      await actions.addLog({ metric, value: amount });
      onAdded();
    } catch (error) {
      setRefused(refusalText(error));
      /* Consent can be withdrawn from another tab or the phone. The API says so
         with its own code, and the screen goes back to asking. */
      if (consentRequired(error)) onConsentGone();
    } finally {
      setAdding(null);
    }
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4 py-5">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex items-center gap-2">
          <h3 className="text-body-sm font-medium text-muted">
            {METRIC_LABEL[metric]}
          </h3>
          {deviceNote && (
            <InfoTooltip
              id={`wellness-device-${metric}`}
              label="About steps from your phone"
              text="A total sent from your phone counts for that day instead of the steps you type here. Delete the phone's total and yours count again."
            />
          )}
        </div>
        <p
          aria-live="polite"
          className={
            value === null
              ? "mt-1 text-body-md text-muted"
              : "tabular mt-0.5 text-h4 text-ink"
          }
        >
          {value === null
            ? `No ${WELLNESS_LIMITS[metric].noun} logged today`
            : amountText(metric, value)}
        </p>
        {mark && (
          <>
            <div
              role="img"
              aria-label={`${METRIC_LABEL[metric]} today: ${
                value === null
                  ? "nothing logged yet"
                  : amountText(metric, value)
              }. Your best day in the last four weeks was ${amountText(metric, mark.value)}.`}
              className="mt-3 h-1.5 max-w-md overflow-hidden rounded-full bg-sunken"
            >
              <span
                className="block h-full rounded-full bg-accent-text transition-[width] duration-500 ease-out-soft motion-reduce:transition-none"
                style={{
                  width: `${String(Math.min(100, ((value ?? 0) / mark.value) * 100))}%`,
                }}
              />
            </div>
            <p className="mt-2 text-meta text-muted">
              {newBest
                ? "A new best for you"
                : `Your best day in the last ${String(BEST_DAY_WEEKS)} weeks: ${amountText(metric, mark.value)}`}
            </p>
          </>
        )}
        {refused && (
          <p role="alert" className="mt-2 text-body-sm text-ink">
            {refused}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {QUICK[metric].map((amount) => (
          <Button
            key={amount}
            size="sm"
            variant="outline"
            loading={adding === amount}
            disabled={adding !== null}
            onClick={() => void add(amount)}
          >
            +{amountText(metric, amount)}
          </Button>
        ))}
      </div>
    </li>
  );
}

/** The last week as bars and the weeks before it as a map, one metric at a time. */
function YourDays({ summary, today }: { summary: ApiSummary; today: string }) {
  const [shown, setShown] = useState<WellnessMetric>(() =>
    summary.days.some((day) => day.metric === "STEPS") ? "STEPS" : "WATER_ML",
  );
  const days = weekEndingOn(today);
  const week = weekTotals(summary, shown, days);
  const heat = heatGrid(summary, shown, today, 13);
  const heatDays = heat.columns.flat().filter((cell) => !cell.upcoming).length;
  const noun = WELLNESS_LIMITS[shown].noun;

  return (
    <LedgerSection
      title="Your days"
      action={
        <SegmentedControl
          label="Show"
          value={shown}
          onChange={setShown}
          options={METRIC_OPTIONS}
        />
      }
    >
      <div className="mt-4 grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <h3 className="text-body-sm text-muted">Last 7 days</h3>
          <p className="tabular text-body-md font-semibold text-ink">
            {week.daysLogged === 0
              ? `No ${noun} logged`
              : `${amountText(shown, week.total)} over ${daysText(week.daysLogged)}`}
          </p>
          {week.daysLogged > 0 && (
            <WeekBars
              className="mt-5"
              points={weekPoints(summary, shown, days)}
              todayIndex={days.length - 1}
              format={compactCount}
              height={200}
              caption={`${METRIC_LABEL[shown]} per day, last 7 days. A dashed column means nothing was logged.`}
            />
          )}
        </div>
        <div className="min-w-0">
          <h3 className="text-body-sm text-muted">Last 13 weeks</h3>
          <p className="tabular mb-5 text-body-md font-semibold text-ink">
            Logged on {heat.loggedCount} of {daysText(heatDays)}
          </p>
          <HeatMap
            columns={heat.columns}
            loggedCount={heat.loggedCount}
            total={heatDays}
            label={METRIC_LABEL[shown]}
            valueText={(value) => amountText(shown, value)}
          />
        </div>
      </div>
    </LedgerSection>
  );
}

/* ----------------------------------------------------------------- entries */

function Entries({
  entries,
  today,
  onChanged,
}: {
  entries: ApiLogEntry[];
  today: string;
  onChanged: () => void;
}) {
  const actions = useWellnessActions();
  const [removing, setRemoving] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(
    null,
  );

  const remove = async (entry: ApiLogEntry) => {
    setRemoving(entry.id);
    setRefused(null);
    try {
      await actions.deleteLog(entry.id);
      onChanged();
    } catch (error) {
      setRefused({ id: entry.id, why: refusalText(error) });
    } finally {
      setRemoving(null);
    }
  };

  return (
    <Disclosure
      title="Your entries"
      level={2}
      meta={
        <span className="tabular text-body-sm text-muted">
          {entries.length} in the last {daysText(BACKFILL_DAYS)}
        </span>
      }
    >
      <ul className="divide-y divide-line">
        {entries.map((entry) => {
          const amount = amountText(entry.metric, entry.value);
          const day = dayWord(entry.day, today);
          return (
            <li key={entry.id} className="py-2">
              <div className="flex items-center gap-4">
                <p className="tabular min-w-0 flex-1 text-body-sm font-medium text-ink">
                  {amount}
                  <span className="block text-meta font-normal text-muted">
                    {day}
                    {entry.source === "DEVICE" && ", from your phone"}
                  </span>
                </p>
                <IconButton
                  label={`Delete ${amount}, ${day}`}
                  size="sm"
                  className="bg-transparent"
                  loading={removing === entry.id}
                  onClick={() => void remove(entry)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </IconButton>
              </div>
              {refused?.id === entry.id && (
                <p role="alert" className="mt-1 text-body-sm text-ink">
                  {refused.why}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Disclosure>
  );
}

/* --------------------------------------------------------------- add an entry */

function AddEntryDialog({
  today,
  onClose,
  onAdded,
  onConsentGone,
}: {
  today: string;
  onClose: () => void;
  onAdded: () => void;
  onConsentGone: () => void;
}) {
  const actions = useWellnessActions();
  const earliest = addDays(today, -BACKFILL_DAYS);
  const [metric, setMetric] = useState<WellnessMetric>("STEPS");
  const [day, setDay] = useState(today);
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<{ amount?: string; day?: string }>({});
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const amount = entryProblem(metric, text);
    const late = !(day >= earliest && day <= today);
    if (amount || late) {
      setWrong({
        ...(amount ? { amount } : {}),
        ...(late
          ? {
              day: `Choose a day from the last ${daysText(BACKFILL_DAYS)}, up to today.`,
            }
          : {}),
      });
      return;
    }
    setBusy(true);
    setRefused(null);
    try {
      /* Today is left for the server to say, in the company's own zone. */
      await actions.addLog({
        metric,
        value: Number(text.trim()),
        ...(day === today ? {} : { day }),
      });
      onAdded();
    } catch (error) {
      setRefused(refusalText(error));
      setBusy(false);
      if (consentRequired(error)) onConsentGone();
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Add an entry"
      size="sm"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          label="Add"
          onCancel={onClose}
          onSave={() => void submit()}
        />
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <SegmentedControl
          label="What"
          value={metric}
          onChange={(next) => {
            setMetric(next);
            setWrong({});
          }}
          options={METRIC_OPTIONS}
          className="self-start"
        />
        <Field
          label={metric === "STEPS" ? "How many steps" : "How much water"}
          {...(wrong.amount ? { error: wrong.amount } : {})}
        >
          <Input
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            suffix={WELLNESS_LIMITS[metric].unit}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setWrong({});
            }}
          />
        </Field>
        <Field
          label="Day"
          help={`Up to ${daysText(BACKFILL_DAYS)} back.`}
          {...(wrong.day ? { error: wrong.day } : {})}
        >
          <Input
            type="date"
            value={day}
            min={earliest}
            max={today}
            onChange={(event) => {
              setDay(event.target.value);
              setWrong({});
            }}
          />
        </Field>
        {/* The visible button is in the footer: this one is for Enter. */}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
