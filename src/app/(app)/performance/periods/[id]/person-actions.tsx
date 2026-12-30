"use client";

import { useState } from "react";
import { RowActions, useToast, type RowAction } from "@/components/ui";
import { CalibrateDialog } from "@/components/performance/calibrate-dialog";
import { RevisionDialog } from "@/components/performance/revision-dialog";
import { performanceApi, type ApiScoreRow } from "@/lib/api/performance";
import type { PersonRow } from "@/lib/performance/period-table";
import { actionMessage } from "@/lib/use-action";
import { AskPeersDialog } from "./ask-peers";

/** What this reader may do about somebody at the stage the period is in. */
export type PersonActs = {
  /** Remind somebody to write their own. */
  remind: boolean;
  askColleagues: boolean;
  changeScore: boolean;
  sendBack: boolean;
};

/** One person's menu. Nothing in it is nothing drawn. */
export function PersonActions({
  cycleId,
  row,
  score,
  acts,
  onChanged,
}: {
  cycleId: string;
  row: PersonRow;
  score: ApiScoreRow | null;
  acts: PersonActs;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState<"peers" | "score" | "back" | null>(null);
  /* The colleagues' list is read when it is first asked for, and is then kept
     so closing it can be seen. */
  const [peersOpened, setPeersOpened] = useState(false);
  const canChange = acts.changeScore && score !== null;

  const remind = async () => {
    try {
      await performanceApi.nudgePerson(cycleId, row.employeeId);
      toast.push({ title: `${row.name} reminded`, tone: "success" });
    } catch (caught) {
      toast.push({
        title: "Not sent",
        tone: "danger",
        detail: actionMessage(caught, "the reminder"),
      });
    }
  };

  const items: RowAction[] = [
    {
      label: "Remind them",
      available: acts.remind && row.standing === "self",
      onSelect: () => void remind(),
    },
    {
      label: "Ask colleagues",
      available: acts.askColleagues,
      onSelect: () => {
        setPeersOpened(true);
        setOpen("peers");
      },
    },
    {
      label: score?.calibration ? "Change the moved score" : "Change the score",
      /* There is nothing to move where nothing was scored. */
      available: canChange && score.scoreBp !== null,
      onSelect: () => setOpen("score"),
    },
    {
      label: "Send back",
      /* Somebody already asked to do it again is not asked twice. */
      available: acts.sendBack && row.standing !== "sent-back",
      onSelect: () => setOpen("back"),
    },
  ];
  if (!items.some((item) => item.available)) return null;

  const written = score?.signOff.submitted ?? false;
  return (
    <>
      <RowActions label={`More for ${row.name}`} items={items} />
      {peersOpened && (
        <AskPeersDialog
          open={open === "peers"}
          cycleId={cycleId}
          subjectId={row.employeeId}
          subjectName={row.name}
          onClose={() => setOpen(null)}
          onAsked={() => {
            setOpen(null);
            onChanged();
          }}
        />
      )}
      {canChange && (
        <CalibrateDialog
          open={open === "score"}
          onClose={() => setOpen(null)}
          onChanged={onChanged}
          cycleId={cycleId}
          employeeId={row.employeeId}
          employeeName={row.name}
          computedBp={score.computedBp ?? score.scoreBp ?? 0}
          existing={score.calibration}
        />
      )}
      {acts.sendBack && (
        <RevisionDialog
          open={open === "back"}
          onClose={() => setOpen(null)}
          cycleId={cycleId}
          employeeId={row.employeeId}
          employeeName={row.name}
          onChanged={onChanged}
          choose={written}
          target={written ? "MANAGER" : "SELF"}
        />
      )}
    </>
  );
}
