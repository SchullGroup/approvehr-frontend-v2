"use client";

import { useState } from "react";
import type { Person } from "@/components/hiring/people-editor";
import { usePanelPeople } from "@/lib/hiring/access/use-panel-people";
import { seatKey } from "@/lib/hiring/comms/seats";
import type { ChangeResult } from "@/lib/hiring/interviews/model";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import {
  useEmailReadiness,
  useStageMail,
} from "@/lib/hiring/pipeline/use-comms";
import { useOrgTimezone } from "@/lib/store/session";
import { useLoaded } from "@/lib/use-loaded";
import { ScheduleInterviewDialog } from "./interviews/interview-dialogs";

/** Whose interview it is. Everything else the dialog needs is asked for here. */
export type ScheduleFor = {
  applicationId: string;
  requisitionId: string;
  candidateName: string;
  role: string | null;
  stageId: string | null;
  stageName: string | null;
};

/**
 * Schedule an interview from anywhere: the board, a candidate's page, the
 * Interviews page.
 *
 * The dialog itself takes the company's clock, the stage's panel, the staff list
 * and whether email would leave. Only a candidate's page used to have those, which
 * is why the only way to book an interview was a small button at the bottom of it.
 */
export function ScheduleInterview({
  who,
  onClose,
  onScheduled,
}: {
  /** Null is closed. */
  who: ScheduleFor | null;
  onClose: () => void;
  onScheduled?: (result: ChangeResult) => void;
}) {
  /* The last person asked about, so the dialog keeps its words while it leaves. */
  const [last, setLast] = useState(who);
  if (who && who !== last) setLast(who);
  if (!last) return null;
  return (
    <Schedule
      key={last.applicationId}
      who={last}
      open={who !== null}
      onClose={onClose}
      {...(onScheduled ? { onScheduled } : {})}
    />
  );
}

function Schedule({
  who,
  open,
  onClose,
  onScheduled,
}: {
  who: ScheduleFor;
  open: boolean;
  onClose: () => void;
  onScheduled?: (result: ChangeResult) => void;
}) {
  const gateway = useInterviewsGateway();
  const timeZone = useOrgTimezone();
  const readiness = useEmailReadiness(true);
  const mail = useStageMail(who.requisitionId, true);
  const directory = usePanelPeople(who.requisitionId, true);
  const explainer = useLoaded(
    `interview-explainer:${gateway.mode}`,
    true,
    (signal) => gateway.explainer(signal),
  );
  const supported = readiness.data?.supported === true;
  const panel: Person[] | null =
    mail.stages
      ?.find((stage) => stage.stageId === who.stageId)
      ?.panel?.map((member) => ({
        id: seatKey(member),
        name: member.name,
      })) ?? null;

  return (
    <ScheduleInterviewDialog
      open={open}
      onClose={onClose}
      onConfirm={async (input) => {
        const result = await gateway.schedule(
          {
            applicationId: who.applicationId,
            candidateName: who.candidateName,
            role: who.role,
            stageName: who.stageName,
            stageSeats: (panel ?? []).map((person) => person.id),
          },
          input,
        );
        onScheduled?.(result);
        return result;
      }}
      getFile={(interview) => gateway.calendarFile(interview, "staff")}
      candidateName={who.candidateName}
      stageName={who.stageName}
      timeZone={timeZone}
      now={gateway.now()}
      stagePanel={panel}
      people={directory.people}
      peopleLoading={directory.loading || mail.loading}
      panelSupported={supported}
      readiness={supported ? readiness.data : null}
      explainer={explainer.data}
    />
  );
}
