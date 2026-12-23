"use client";

import { useState } from "react";
import { Avatar, Input, LoadState, Modal } from "@/components/ui";
import { stageLabel } from "@/components/hiring/stage-pill";
import type { ScheduleFor } from "@/components/hiring/schedule-interview";
import { ApiError } from "@/lib/api/client";
import { recruitmentApi } from "@/lib/api/recruitment";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import { pipelineSnapshot } from "@/lib/store/hiring";
import { fullName } from "@/lib/types";
import { useDebounced } from "@/lib/use-debounced";
import { useLoaded } from "@/lib/use-loaded";

/**
 * "Who is it with?": the candidates somebody could be interviewing now.
 *
 * ## Only people still in play
 *
 * The API searches everybody who ever applied, so each match is read for the jobs they
 * are still being considered for, and somebody with none is left out. A person in play for
 * two jobs is two rows, because an interview is for one of them.
 */

/** People shown at a time: each is read once to see what they are in play for. */
const PEOPLE = 12;

/** Every word has to be in the name: "Ada Ok" finds Ada Okafor. */
const matches = (name: string, q: string): boolean =>
  q
    .toLowerCase()
    .split(/\s+/)
    .every((word) => name.toLowerCase().includes(word));

type InPlay = Omit<ScheduleFor, "stageId" | "stageName"> & {
  /** Known for a practice copy; read when the person is picked otherwise. */
  stage: { id: string | null; name: string | null } | null;
};

async function fromApi(q: string, signal: AbortSignal): Promise<InPlay[]> {
  /* The API looks for the whole phrase inside one name or the other, so a full
     name finds nobody. It is asked for the first word and the rest is matched here. */
  const [word] = q.split(/\s+/);
  const found = await recruitmentApi.listCandidates(
    {
      pageSize: 50,
      sort: "createdAt",
      order: "desc",
      ...(word ? { q: word } : {}),
    },
    signal,
  );
  const people = await Promise.all(
    found.data
      .filter((person) => !q.includes(" ") || matches(person.name, q))
      .slice(0, PEOPLE)
      .map((person) => recruitmentApi.getCandidate(person.id, signal)),
  );
  return people.flatMap((person) =>
    person.applications
      .filter((application) => application.outcome === "IN_PROGRESS")
      .map((application) => ({
        applicationId: application.id,
        requisitionId: application.requisitionId,
        candidateName: person.name,
        role: application.requisitionJobTitle,
        stage: null,
      })),
  );
}

function fromPractice(q: string): InPlay[] {
  return pipelineSnapshot()
    .inPlay.map((card) => ({
      applicationId: card.id,
      requisitionId: card.requisitionId,
      candidateName: fullName(card.candidate),
      role: card.requisition.title,
      stage: {
        id: `${card.requisitionId}:${card.stage}`,
        name: stageLabel(card.stage),
      },
    }))
    .filter((one) => matches(one.candidateName, q))
    .slice(0, PEOPLE);
}

export function PickCandidate({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (who: ScheduleFor) => void;
}) {
  const { mode } = useInterviewsGateway();
  const [text, setText] = useState("");
  const [picking, setPicking] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setText("");
      setPicking(null);
      setRefused(null);
    }
  }

  const q = useDebounced(text.trim(), 250);
  const found = useLoaded(`in-play:${mode}:${q}`, open, async (signal) =>
    mode === "api" ? fromApi(q, signal) : fromPractice(q),
  );
  const people = found.data ?? [];

  async function pick(one: InPlay) {
    setRefused(null);
    const { stage, ...who } = one;
    if (stage) {
      onPick({ ...who, stageId: stage.id, stageName: stage.name });
      return;
    }
    setPicking(one.applicationId);
    try {
      const now = await recruitmentApi.getApplication(one.applicationId);
      onPick({ ...who, stageId: now.stageId, stageName: now.stageName });
    } catch (error) {
      setRefused(
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setPicking(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Who is the interview with?"
    >
      <div className="flex flex-col gap-3">
        <Input
          type="search"
          autoFocus
          value={text}
          placeholder="Search candidates"
          aria-label="Search candidates"
          onChange={(event) => setText(event.currentTarget.value)}
        />
        {refused && (
          <p role="alert" className="text-body-sm font-medium text-ink">
            {refused}
          </p>
        )}
        <div className="min-h-64">
          <LoadState
            loading={found.loading}
            error={found.error}
            subject="candidates"
            onRetry={found.reload}
            skeleton="list"
            hasData={people.length > 0}
          >
            {people.length === 0 ? (
              <p className="py-6 text-body-sm text-muted">
                {q
                  ? `Nobody called ${q} is being considered for a job.`
                  : "Nobody is being considered for a job yet."}
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {people.map((one) => (
                  <li key={one.applicationId}>
                    <button
                      type="button"
                      disabled={picking !== null}
                      aria-busy={picking === one.applicationId || undefined}
                      onClick={() => void pick(one)}
                      className="flex w-full items-center gap-3 rounded-sm py-3 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text disabled:opacity-60"
                    >
                      <Avatar
                        name={one.candidateName}
                        size="sm"
                        tone="accent"
                      />
                      <span className="min-w-0">
                        <span className="block text-body-sm font-medium text-ink">
                          {one.candidateName}
                        </span>
                        <span className="block text-meta text-muted">
                          {one.role}
                          {one.stage?.name ? ` · ${one.stage.name}` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </LoadState>
        </div>
      </div>
    </Modal>
  );
}
