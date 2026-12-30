"use client";

import {
  Field,
  FieldRow,
  Input,
  SegmentedControl,
  Select,
} from "@/components/ui";
import {
  INTERVIEW_KIND_LABEL,
  type InterviewKind,
} from "@/lib/api/recruitment";
import {
  JOIN_LINK_HINT,
  cleanJoinLink,
  joinLinkProblem,
} from "@/lib/hiring/interviews/join-link";
import type { InterviewView } from "@/lib/hiring/interviews/model";
import { candidateSees } from "@/lib/hiring/interviews/words";
import {
  formatDate,
  instantFromWall,
  wallClockIn,
  weekdayIn,
  zoneLabel,
} from "@/lib/time";

/**
 * When, how long and where: the part booking and changing an interview share.
 *
 * ## Whose clock
 *
 * A time typed into a form means "on the company's clock", never "on the clock of the
 * laptop it is typed on": two people booking the same interview from different countries
 * would otherwise book two different moments. So the zone is named under the time and
 * the instant sent is made from that zone, whatever the browser thinks it is.
 *
 * ## What is on screen is what is saved
 *
 * A video link that is hidden because the interview is now in person is not sent.
 */

export type Place = "call" | "room" | "both";

export type InterviewDraft = {
  kind: InterviewKind;
  day: string;
  time: string;
  /** Minutes, as typed. */
  minutes: string;
  /** The length is one the list does not have, so it is typed. */
  otherLength: boolean;
  place: Place;
  joinUrl: string;
  location: string;
};

const LENGTHS: readonly [string, string][] = [
  ["15", "15 minutes"],
  ["30", "30 minutes"],
  ["45", "45 minutes"],
  ["60", "1 hour"],
  ["90", "1 hour 30"],
  ["120", "2 hours"],
];

/** The kind a stage's own name suggests, so it need not be asked. */
export function kindForStage(stageName: string | null | undefined) {
  const name = (stageName ?? "").toLowerCase();
  if (/tech|test|task|assess/.test(name)) return "TECHNICAL" as const;
  if (/panel/.test(name)) return "PANEL" as const;
  if (/final/.test(name)) return "FINAL" as const;
  return "SCREEN" as const;
}

export const newDraft = (stageName?: string | null): InterviewDraft => ({
  kind: kindForStage(stageName),
  day: "",
  time: "",
  minutes: "60",
  otherLength: false,
  place: "call",
  joinUrl: "",
  location: "",
});

export function draftOf(
  interview: InterviewView,
  timeZone: string,
): InterviewDraft {
  const wall = wallClockIn(interview.scheduledFor, timeZone);
  const minutes = String(interview.durationMins);
  return {
    kind: interview.kind,
    day: wall?.day ?? "",
    time: wall?.time ?? "",
    minutes,
    otherLength: !LENGTHS.some(([value]) => value === minutes),
    place:
      interview.location && interview.joinUrl
        ? "both"
        : interview.location
          ? "room"
          : "call",
    joinUrl: interview.joinUrl ?? "",
    location: interview.location ?? "",
  };
}

const words = (text: string): string | null =>
  text.trim() === "" ? null : text.trim();

/** What the draft comes to: the instant, the length and the places that show. */
export function readDraft(draft: InterviewDraft, timeZone: string) {
  const length = Number(draft.minutes);
  const online = draft.place !== "room";
  return {
    scheduledFor:
      draft.day && draft.time
        ? instantFromWall(draft.day, draft.time, timeZone)
        : null,
    durationMins:
      Number.isInteger(length) && length >= 5 && length <= 480 ? length : null,
    joinUrl: online ? cleanJoinLink(draft.joinUrl) : null,
    location: draft.place !== "call" ? words(draft.location) : null,
    linkProblem: online ? joinLinkProblem(draft.joinUrl) : null,
  };
}

export type DraftProblems = {
  day?: string | null | undefined;
  time?: string | null | undefined;
  duration?: string | null | undefined;
  joinUrl?: string | null | undefined;
  location?: string | null | undefined;
};

/** What is wrong with it, in the words under each box. Nothing before `tried`. */
export function problemsOf(
  draft: InterviewDraft,
  timeZone: string,
  about: {
    tried: boolean;
    linkTouched: boolean;
    /** The time now. */
    now: number;
    /**
     * It is being booked for, or moved to, this time, so it has to be one still to come.
     * Correcting the room of an interview that has happened leaves its time alone.
     */
    booking: boolean;
    /** What would go: "an updated invitation". Null when nobody is being emailed. */
    message: string | null;
  },
): DraftProblems {
  const read = readDraft(draft, timeZone);
  const { tried } = about;
  const past =
    read.scheduledFor !== null && Date.parse(read.scheduledFor) < about.now;
  return {
    day: tried && !draft.day ? "Choose a day." : null,
    time: !tried
      ? null
      : !draft.time
        ? "Choose a time."
        : draft.day && !read.scheduledFor
          ? "That time does not exist on your company's clock. Choose another."
          : past && about.booking
            ? "That time has already passed. Pick a later one."
            : past && about.message
              ? `That time has passed, so ${about.message} for it would be no use. Choose a later time, or do not email them.`
              : null,
    duration:
      tried && read.durationMins === null
        ? "An interview is 5 to 480 minutes."
        : null,
    joinUrl: tried || about.linkTouched ? read.linkProblem : null,
  };
}

const error = (text: string | null | undefined) =>
  text ? { error: text } : {};

type Part = {
  draft: InterviewDraft;
  onChange: (change: Partial<InterviewDraft>) => void;
  problems: DraftProblems;
};

/** The day, the time on the company's clock, and how long. */
export function WhenFields({
  draft,
  onChange,
  problems,
  timeZone,
}: Part & { timeZone: string }) {
  return (
    <FieldRow cols={3}>
      <Field label="Date" required {...error(problems.day)}>
        <Input
          type="date"
          value={draft.day}
          onChange={(event) => onChange({ day: event.currentTarget.value })}
        />
      </Field>
      <Field label="Time" required {...error(problems.time)}>
        <Input
          type="time"
          value={draft.time}
          onChange={(event) => onChange({ time: event.currentTarget.value })}
        />
        <p className="text-meta text-muted">{zoneLabel(timeZone)}</p>
      </Field>
      <div className="flex flex-col gap-2">
        <Field
          label="How long"
          {...(draft.otherLength ? {} : error(problems.duration))}
        >
          <Select
            value={draft.otherLength ? "other" : draft.minutes}
            onChange={(event) =>
              event.currentTarget.value === "other"
                ? onChange({ otherLength: true })
                : onChange({
                    otherLength: false,
                    minutes: event.currentTarget.value,
                  })
            }
          >
            {LENGTHS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            <option value="other">Another length</option>
          </Select>
        </Field>
        {draft.otherLength && (
          <Field label="Minutes" {...error(problems.duration)}>
            <Input
              inputMode="numeric"
              value={draft.minutes}
              onChange={(event) =>
                onChange({ minutes: event.currentTarget.value })
              }
            />
          </Field>
        )}
      </div>
    </FieldRow>
  );
}

const PLACES: { value: Place; label: string }[] = [
  { value: "call", label: "Video call" },
  { value: "room", label: "In person" },
  { value: "both", label: "Both" },
];

/** A call, a room, or both. Only the boxes that show are saved. */
export function WhereFields({
  draft,
  onChange,
  problems,
  onLinkLeft,
}: Part & { onLinkLeft: () => void }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <p className="text-body-sm font-medium text-ink">Where</p>
      <SegmentedControl
        label="Where"
        value={draft.place}
        onChange={(place) => onChange({ place })}
        options={PLACES}
      />
      {draft.place !== "room" && (
        <Field
          label="Join link"
          hideLabel
          className="w-full"
          {...error(problems.joinUrl)}
        >
          <Input
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder={JOIN_LINK_HINT}
            value={draft.joinUrl}
            onChange={(event) =>
              onChange({ joinUrl: event.currentTarget.value })
            }
            onBlur={onLinkLeft}
          />
        </Field>
      )}
      {draft.place !== "call" && (
        <Field
          label="Room or address"
          hideLabel
          className="w-full"
          {...error(problems.location)}
        >
          <Input
            value={draft.location}
            maxLength={200}
            placeholder="A room or an address"
            onChange={(event) =>
              onChange({ location: event.currentTarget.value })
            }
          />
        </Field>
      )}
    </div>
  );
}

export function KindField({
  draft,
  onChange,
}: Pick<Part, "draft" | "onChange">) {
  return (
    <Field label="Kind of interview" className="sm:max-w-60">
      <Select
        value={draft.kind}
        onChange={(event) =>
          onChange({ kind: event.currentTarget.value as InterviewKind })
        }
      >
        {(Object.keys(INTERVIEW_KIND_LABEL) as InterviewKind[]).map((kind) => (
          <option key={kind} value={kind}>
            {INTERVIEW_KIND_LABEL[kind]}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/**
 * "They will see: Tuesday 20 October 2026 at 10:00, Lagos time (WAT), for 60 minutes,
 * online." Said once the day and the time make a real moment, and not before.
 */
export function WhatTheyWillSee({
  draft,
  timeZone,
}: {
  draft: InterviewDraft;
  timeZone: string;
}) {
  const read = readDraft(draft, timeZone);
  if (!read.scheduledFor) return null;
  return (
    <p>
      They will see:{" "}
      {candidateSees({
        weekday: weekdayIn(read.scheduledFor, timeZone),
        date: formatDate(read.scheduledFor, timeZone),
        time: draft.time,
        zone: zoneLabel(timeZone),
        durationMins: read.durationMins,
        location: read.location,
        online: read.joinUrl !== null && !read.linkProblem,
      })}
    </p>
  );
}
