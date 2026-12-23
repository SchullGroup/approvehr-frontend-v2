"use client";

import { useState } from "react";
import {
  Button,
  ButtonLink,
  ConfirmDialog,
  Field,
  FieldRow,
  Input,
  LoadState,
  Modal,
  Select,
  SuccessMoment,
  Textarea,
} from "@/components/ui";
import { WellnessArt, artFor } from "@/components/wellness";
import {
  MAX_CHALLENGE_DAYS,
  METRIC_LABEL,
  consentRequired,
  consentStale,
  type ApiChallenge,
  type ChallengeMode,
  type WellnessMetric,
} from "@/lib/api/wellness";
import { addDays, daysBetween } from "@/lib/projects/dates";
import {
  useChallengeDetail,
  useMyConsents,
  useWellnessActions,
} from "@/lib/store/wellness";
import { shortDate } from "@/lib/today";
import { useToday } from "@/lib/use-today";
import { lastAllowedEnd } from "@/lib/wellness/format";
import { DialogActions, refusalText } from "../settings/setting-rows";
import { TrackingConsent } from "./overview-screen";

/**
 * The dialogs a challenge opens: join, leave, create, edit and cancel.
 *
 * ## Joining is a consent of its own
 *
 * Tracking consent is per purpose and joining is a second, specific agreement,
 * so the dialog shows the API's own statement for this mode and the floor in
 * force, in full, and sends back the wording version it showed. The statement is
 * not a banner to be shortened: it says what everybody who joins sees, what an
 * employer can come to see and that a manager or HR who joins an individual
 * challenge sees its board. That is the promise, and it is only as good as its
 * words.
 *
 * Somebody who has not agreed to keep a record is asked that first, here, in the
 * same words as on Overview, and then asked this. They are two agreements with
 * two buttons and never one press for both.
 */

/* -------------------------------------------------------------------- join */

export function JoinDialog({
  challenge,
  onClose,
  onJoined,
  boardHref,
}: {
  challenge: ApiChallenge;
  onClose: () => void;
  /** The person is in. The caller reloads; the dialog stays to say so. */
  onJoined: () => void;
  /** Where their board is. Left out where the board is the page underneath. */
  boardHref?: string;
}) {
  const detail = useChallengeDetail(challenge.id);
  const consents = useMyConsents();
  const actions = useWellnessActions();
  const [teamId, setTeamId] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  /* Two steps for somebody who had not turned tracking on when this opened. */
  const [twoSteps, setTwoSteps] = useState(false);

  const d = detail.data;
  const tracking = consents.data?.consents.find(
    (consent) => consent.purpose === "SELF_TRACKING",
  );
  const asksTracking = tracking !== undefined && !tracking.granted;
  if (asksTracking && !twoSteps) setTwoSteps(true);

  const teams = d?.myTeams ?? [];
  const isTeam = d?.mode === "TEAM";
  const noTeam = isTeam && teams.length === 0;

  const join = async () => {
    if (!d) return;
    if (isTeam && teamId === "") {
      setMissing(true);
      return;
    }
    setBusy(true);
    setRefused(null);
    try {
      await actions.joinChallenge(
        challenge.id,
        d.consentVersion,
        isTeam ? teamId : undefined,
      );
      setJoined(true);
      onJoined();
    } catch (error) {
      if (consentStale(error)) {
        setRefused("The wording changed. Read it again before you join.");
        detail.reload();
      } else {
        setRefused(refusalText(error));
        if (consentRequired(error)) consents.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  if (joined) {
    return (
      <Modal open onClose={onClose} title={challenge.title} size="sm">
        <SuccessMoment
          align="center"
          headingLevel={3}
          art={
            <WellnessArt name={artFor(challenge)} mood="cheering" size={120} />
          }
          title="You have joined"
          lead={
            challenge.status === "UPCOMING"
              ? `It counts from ${shortDate(challenge.startsOn)}.`
              : "What you log from today counts."
          }
          details={[
            isTeam
              ? "Only you see your own total. The board shows each team's average."
              : "People who joined can see your name and your total on the board.",
            "You can leave any time, and what you logged stays yours.",
          ]}
          actions={
            boardHref ? (
              <ButtonLink href={boardHref} variant="accent">
                See the board
              </ButtonLink>
            ) : (
              <Button variant="accent" onClick={onClose}>
                See the board
              </Button>
            )
          }
        />
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Join ${challenge.title}`}
      footer={
        asksTracking ? undefined : noTeam || !d ? (
          <Button variant="ghost" onClick={onClose}>
            {noTeam ? "Close" : "Cancel"}
          </Button>
        ) : (
          <DialogActions
            refused={refused}
            busy={busy}
            label="Join challenge"
            onCancel={onClose}
            onSave={() => void join()}
          />
        )
      }
    >
      <LoadState
        loading={detail.loading || consents.loading}
        error={detail.error ?? consents.error}
        onRetry={() => {
          detail.reload();
          consents.reload();
        }}
        hasData={d !== null && consents.data !== null}
        subject="this challenge"
        skeleton="detail"
      >
        {d && consents.data && tracking && (
          <div className="flex flex-col gap-4">
            {twoSteps && (
              <p className="text-meta text-muted">
                {asksTracking ? "Step 1 of 2" : "Step 2 of 2"}
              </p>
            )}
            {asksTracking ? (
              <TrackingConsent
                consent={tracking}
                version={consents.data.version}
                onAgreed={consents.reload}
                onStale={consents.reload}
                onCancel={onClose}
              />
            ) : (
              <>
                <p className="text-body-sm leading-relaxed text-body">
                  {d.joinStatement}
                </p>
                {noTeam && (
                  <p className="text-body-sm text-ink">
                    You are not on a team, so you cannot join this one.
                  </p>
                )}
                {isTeam && !noTeam && (
                  <Field
                    label="The team you compete for"
                    help="You name it every time, and it cannot be changed after you join."
                    {...(missing ? { error: "Choose your team." } : {})}
                  >
                    <Select
                      value={teamId}
                      placeholder="Choose your team"
                      onChange={(event) => {
                        setTeamId(event.target.value);
                        setMissing(false);
                      }}
                    >
                      {teams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}, {team.members}{" "}
                          {team.members === 1 ? "person" : "people"}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </>
            )}
          </div>
        )}
      </LoadState>
    </Modal>
  );
}

/* -------------------------------------------------------- leave and cancel */

/** One act behind a confirm, with its refusal said in the confirm. */
function useConfirmed(act: () => Promise<unknown>, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setRefused(null);
    try {
      await act();
      onDone();
    } catch (error) {
      setRefused(refusalText(error));
      setBusy(false);
    }
  };
  return { busy, refused, run: () => void run() };
}

export function LeaveDialog({
  challenge,
  onClose,
  onLeft,
}: {
  challenge: ApiChallenge;
  onClose: () => void;
  onLeft: () => void;
}) {
  const actions = useWellnessActions();
  const { busy, refused, run } = useConfirmed(
    () => actions.leaveChallenge(challenge.id),
    onLeft,
  );
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      loading={busy}
      notice={refused}
      tone="primary"
      title={`Leave ${challenge.title}?`}
      body="You disappear from its board at once. What you logged stays yours, and you can join again later."
      confirmLabel="Leave"
      onConfirm={run}
    />
  );
}

export function CancelChallengeDialog({
  challenge,
  onClose,
  onCancelled,
}: {
  challenge: ApiChallenge;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const actions = useWellnessActions();
  const { busy, refused, run } = useConfirmed(
    () => actions.cancelChallenge(challenge.id),
    onCancelled,
  );
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      loading={busy}
      notice={refused}
      title={`Cancel ${challenge.title}?`}
      body="It stops for everybody and no totals are ever released. This cannot be undone."
      cancelLabel="Keep it"
      confirmLabel="Cancel challenge"
      onConfirm={run}
    />
  );
}

/* -------------------------------------------------------- the two forms */

const nameProblem = (title: string): string | null =>
  title.trim() === ""
    ? "Give it a name."
    : title.trim().length > 80
      ? "A name is at most 80 characters."
      : null;

const descriptionProblem = (description: string): string | null =>
  description.trim().length > 500
    ? "A description is at most 500 characters."
    : null;

const errorOf = (shown: boolean, problem: string | null) =>
  shown && problem ? { error: problem } : {};

export function EditChallengeDialog({
  challenge,
  onClose,
  onSaved,
}: {
  challenge: ApiChallenge;
  onClose: () => void;
  onSaved: () => void;
}) {
  const actions = useWellnessActions();
  const [title, setTitle] = useState(challenge.title);
  const [description, setDescription] = useState(challenge.description ?? "");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const save = async () => {
    setShown(true);
    if (nameProblem(title) || descriptionProblem(description)) return;
    const body = {
      ...(title.trim() !== challenge.title ? { title: title.trim() } : {}),
      ...(description.trim() !== (challenge.description ?? "")
        ? {
            description: description.trim() === "" ? null : description.trim(),
          }
        : {}),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    setRefused(null);
    try {
      await actions.updateChallenge(challenge.id, body);
      onSaved();
    } catch (error) {
      setRefused(refusalText(error));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit challenge"
      size="sm"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          onCancel={onClose}
          onSave={() => void save()}
        />
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field label="Name" {...errorOf(shown, nameProblem(title))}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field
          label="Description"
          optional
          help="The dates, what counts and who plays cannot change once people may have joined. Cancel it and start a new one for that."
          {...errorOf(shown, descriptionProblem(description))}
        >
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

export function CreateChallengeDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const actions = useWellnessActions();
  const today = useToday();
  const [title, setTitle] = useState("");
  const [describing, setDescribing] = useState(false);
  const [description, setDescription] = useState("");
  const [metric, setMetric] = useState<WellnessMetric>("STEPS");
  const [mode, setMode] = useState<ChallengeMode>("INDIVIDUAL");
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(addDays(today, 6));
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const span = (daysBetween(startsOn, endsOn) ?? 0) + 1;
  const problems = {
    title: nameProblem(title),
    description: descriptionProblem(description),
    startsOn:
      startsOn === ""
        ? "Choose a start day."
        : startsOn < today
          ? "A challenge cannot start in the past."
          : null,
    endsOn:
      endsOn === ""
        ? "Choose an end day."
        : endsOn < startsOn
          ? "It cannot end before it starts."
          : span > MAX_CHALLENGE_DAYS
            ? `It can run for at most ${String(MAX_CHALLENGE_DAYS)} days.`
            : null,
  };

  const create = async () => {
    setShown(true);
    if (Object.values(problems).some((problem) => problem !== null)) return;
    setBusy(true);
    setRefused(null);
    try {
      await actions.createChallenge({
        title: title.trim(),
        ...(description.trim() !== ""
          ? { description: description.trim() }
          : {}),
        metric,
        mode,
        startsOn,
        endsOn,
      });
      onCreated();
    } catch (error) {
      setRefused(refusalText(error));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="New challenge"
      footer={
        <DialogActions
          refused={refused}
          busy={busy}
          label="Create challenge"
          onCancel={onClose}
          onSave={() => void create()}
        />
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <Field label="Name" {...errorOf(shown, problems.title)}>
          <Input
            autoFocus
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <FieldRow>
          <Field label="What counts">
            <Select
              value={metric}
              onChange={(e) => setMetric(e.target.value as WellnessMetric)}
            >
              <option value="STEPS">{METRIC_LABEL.STEPS}</option>
              <option value="WATER_ML">{METRIC_LABEL.WATER_ML}</option>
            </Select>
          </Field>
          <Field
            label="Who plays"
            help="Each person shows a board of the people who joined. In teams, people compete for a team of theirs and nobody is shown anyone else's own number."
          >
            <Select
              value={mode}
              onChange={(e) => setMode(e.target.value as ChallengeMode)}
            >
              <option value="INDIVIDUAL">Each person</option>
              <option value="TEAM">Teams</option>
            </Select>
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label="Starts on" {...errorOf(shown, problems.startsOn)}>
            <Input
              type="date"
              value={startsOn}
              min={today}
              onChange={(e) => setStartsOn(e.target.value)}
            />
          </Field>
          <Field
            label="Ends on"
            help={`It runs at most ${String(MAX_CHALLENGE_DAYS)} days. The dates cannot be moved afterwards.`}
            {...errorOf(shown, problems.endsOn)}
          >
            <Input
              type="date"
              value={endsOn}
              min={startsOn}
              max={
                startsOn
                  ? lastAllowedEnd(startsOn, MAX_CHALLENGE_DAYS)
                  : undefined
              }
              onChange={(e) => setEndsOn(e.target.value)}
            />
          </Field>
        </FieldRow>
        {describing ? (
          <Field label="Description" {...errorOf(shown, problems.description)}>
            <Textarea
              autoFocus
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => setDescribing(true)}
          >
            Add a description
          </Button>
        )}
        {/* The visible button is in the footer: this one is for Enter. */}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
