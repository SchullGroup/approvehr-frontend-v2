"use client";

import { Check } from "lucide-react";
import { Button } from "@/components/ui";
import {
  Answered,
  Asked,
  ConversationView,
} from "@/components/ai/conversation";
import { MAX_CHAT_MESSAGE_CHARS } from "@/lib/api/ai";
import { openersFor, standingFrom } from "@/lib/assistant-openers";
import { cn } from "@/lib/cn";
import { usePermissions } from "@/lib/permissions";
import { useAssistantAvailable } from "@/lib/store/ai";
import { useAssistantChat, type ChatTurn } from "@/lib/store/ai-chat";

/**
 * The assistant that can also offer to do something.
 *
 * It never does it by itself. An offer is one clear step in the conversation, with
 * what will change written out by the server, and nothing happens until the person
 * presses Confirm.
 *
 * Draws nothing until the server says an assistant is there.
 */
export function AssistantChat() {
  const assistant = useAssistantAvailable("assistant");
  const chat = useAssistantChat();
  const { permissions } = usePermissions();
  const who = standingFrom(permissions);
  const suggested = openersFor(who);
  /* The standalone sales demo answers four prepared questions and nothing else, so
     it offers those to the person it presents as the administrator. The ternary
     sits inside this function so a production build folds it away with its strings
     (see `lib/sales-script.ts`). Everything else comes from
     `lib/assistant-openers.ts`, which asks only what this person's lookups can
     answer. */
  const questions =
    SALES_SCRIPT_ENABLED && who.editsRecords
      ? [
          "How many people have no bank account?",
          "Whose leave requests are still waiting?",
          "Is anyone missing something before payday?",
          "How's the H2 2026 review going?",
        ]
      : suggested.questions;

  if (assistant.loading || !assistant.available) return null;

  return (
    <ConversationView
      chat={chat}
      title="What can I help with?"
      intro={suggested.intro}
      questions={questions}
      label="Your message"
      placeholder="Ask a question, or ask for something to be done"
      maxChars={MAX_CHAT_MESSAGE_CHARS}
      turn={(turn) => (
        <Turn
          turn={turn}
          confirming={chat.confirming === turn.id}
          busy={chat.confirming !== null}
          onConfirm={() => void chat.confirm(turn.id)}
          onDiscard={() => chat.discard(turn.id)}
        />
      )}
    />
  );
}

function Turn({
  turn,
  confirming,
  busy,
  onConfirm,
  onDiscard,
}: {
  turn: ChatTurn;
  confirming: boolean;
  busy: boolean;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  if (turn.role === "user") return <Asked>{turn.content}</Asked>;

  if (turn.receipt) {
    return (
      <p className="flex items-start gap-2.5 text-body-sm font-medium text-ink">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-success text-white"
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
        {turn.content}
      </p>
    );
  }

  /* The server writes the offer, and sometimes the answer is that same sentence. */
  const repeats = turn.content === turn.proposed?.proposal.summary;
  return (
    <div className="flex flex-col gap-4">
      {turn.content && !repeats && <Answered>{turn.content}</Answered>}
      {turn.proposed && (
        <Offer
          turn={turn}
          confirming={confirming}
          busy={busy}
          onConfirm={onConfirm}
          onDiscard={onDiscard}
        />
      )}
    </div>
  );
}

/** One thing it offers to do: what will change, and the press that does it. */
function Offer({
  turn,
  confirming,
  busy,
  onConfirm,
  onDiscard,
}: {
  turn: Extract<ChatTurn, { role: "assistant" }>;
  confirming: boolean;
  busy: boolean;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  const { proposed, done } = turn;
  if (!proposed) return null;
  /* Once it is done this is the server's own reading at that moment, not a copy of
     what was offered. */
  const what = done ? done.confirmed : proposed.proposal;
  const open = !done && !turn.discarded;

  return (
    <section
      aria-label={what.summary}
      className={cn(
        "flex flex-col gap-3 border-l-2 pl-4",
        open ? "border-accent" : "border-line",
      )}
    >
      <div className="flex flex-col gap-1">
        <h3
          className={cn(
            "text-body-sm font-semibold",
            turn.discarded ? "text-muted" : "text-ink",
          )}
        >
          {what.summary}
        </h3>
        {what.details.map((line) => (
          <p key={line} className="text-body-sm text-muted">
            {line}
          </p>
        ))}
        {what.irreversible && !turn.discarded && (
          <p className="text-body-sm text-ink">{what.irreversible}</p>
        )}
      </div>

      {turn.actionError && (
        <p role="alert" className="text-body-sm text-ink">
          {turn.actionError}
        </p>
      )}

      {open ? (
        <div className="flex flex-wrap items-center gap-2">
          {/* Refused is refused: pressing again would get the same answer. */}
          {!turn.actionRefused && (
            <Button
              variant="accent"
              size="sm"
              loading={confirming}
              disabled={busy && !confirming}
              onClick={onConfirm}
            >
              {turn.actionError ? "Try again" : "Confirm"}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={confirming}
            onClick={onDiscard}
          >
            {turn.actionRefused ? "Close" : "Not now"}
          </Button>
        </div>
      ) : (
        /* Done says so itself, in the line that follows. */
        turn.discarded && (
          <p className="text-body-sm text-muted">Not done. Nothing changed.</p>
        )
      )}
    </section>
  );
}
