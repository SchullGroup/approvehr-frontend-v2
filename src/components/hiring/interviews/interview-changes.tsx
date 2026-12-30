"use client";

import { useState } from "react";
import { Button, Callout, Modal } from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { INTERVIEW_KIND_LABEL } from "@/lib/api/recruitment";
import type { InterviewView } from "@/lib/hiring/interviews/model";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import { useEmailReadiness } from "@/lib/hiring/pipeline/use-comms";
import { useOrgTimezone } from "@/lib/store/session";
import { formatWeekdayTime } from "@/lib/time";
import { useLoaded } from "@/lib/use-loaded";
import {
  CancelInterviewDialog,
  RescheduleInterviewDialog,
} from "./interview-dialogs";

/**
 * Moving, cancelling and closing an interview from a list of them.
 *
 * One of these serves the whole list: what is open is a verb and the interview it is
 * about. Asking the API what it would tell people waits until somebody opens a dialog
 * that needs it.
 */

export type Change = {
  what: "move" | "cancel" | "close";
  interview: InterviewView;
};

export function InterviewChanges({
  change,
  onClose,
  onChanged,
}: {
  change: Change | null;
  onClose: () => void;
  /** Read the list again. `how` is what closing it came to. */
  onChanged: (how?: "took_place" | "no_show") => void;
}) {
  const gateway = useInterviewsGateway();
  const timeZone = useOrgTimezone();
  /* The last one asked about, so a dialog keeps its words while it leaves. */
  const [last, setLast] = useState(change);
  if (change && change !== last) setLast(change);

  const asks = last !== null && last.what !== "close";
  const readiness = useEmailReadiness(asks);
  const explainer = useLoaded(
    `interview-explainer:${gateway.mode}`,
    asks,
    (signal) => gateway.explainer(signal),
  );
  if (!last) return null;

  const { interview } = last;
  const is = (what: Change["what"]) => change?.what === what;
  const shared = {
    interview,
    onClose,
    timeZone,
    getFile: (view: InterviewView) => gateway.calendarFile(view, "staff"),
    readiness: readiness.data?.supported ? readiness.data : null,
    explainer: explainer.data,
  };

  return (
    <>
      <RescheduleInterviewDialog
        {...shared}
        open={is("move")}
        now={gateway.now()}
        onConfirm={async (input) => {
          const result = await gateway.change(interview, input);
          onChanged();
          return result;
        }}
      />
      <CancelInterviewDialog
        {...shared}
        open={is("cancel")}
        askReason={gateway.storesCancelReason}
        onConfirm={async (input) => {
          const result = await gateway.cancel(interview, input);
          onChanged();
          return result;
        }}
      />
      <CloseInterview
        open={is("close")}
        interview={interview}
        timeZone={timeZone}
        onClose={onClose}
        onAnswer={async (how) => {
          if (how === "took_place") await gateway.complete(interview.id);
          else await gateway.noShow(interview.id);
          onChanged(how);
        }}
      />
    </>
  );
}

/** Its time has passed: did it happen? Both answers are one press. */
function CloseInterview({
  open,
  interview,
  timeZone,
  onClose,
  onAnswer,
}: {
  open: boolean;
  interview: InterviewView;
  timeZone: string;
  onClose: () => void;
  onAnswer: (how: "took_place" | "no_show") => Promise<void>;
}) {
  const [busy, setBusy] = useState<"took_place" | "no_show" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setBusy(null);
      setRefused(null);
    }
  }

  async function answer(how: "took_place" | "no_show") {
    setBusy(how);
    setRefused(null);
    try {
      await onAnswer(how);
      onClose();
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
      setBusy(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Did this interview take place?"
      footer={
        <>
          <Button
            variant="ghost"
            loading={busy === "no_show"}
            disabled={busy !== null}
            onClick={() => void answer("no_show")}
          >
            They did not come
          </Button>
          <Button
            variant="accent"
            loading={busy === "took_place"}
            disabled={busy !== null}
            onClick={() => void answer("took_place")}
          >
            It took place
          </Button>
        </>
      }
    >
      <p className="text-body-sm text-body">
        {INTERVIEW_KIND_LABEL[interview.kind]} with {interview.candidateName},{" "}
        {formatWeekdayTime(
          interview.scheduledFor,
          interview.timeZone ?? timeZone,
        )}
      </p>
      {refused && <Callout tone="danger">{refused}</Callout>}
    </Modal>
  );
}
