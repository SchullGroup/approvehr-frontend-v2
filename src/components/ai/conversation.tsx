"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { AssistantOrb } from "@/components/portal/assistant-orb";
import { AnswerText } from "@/components/ai/answer-text";
import { LiveTurn } from "@/components/ai/turn-progress";
import { UsageLine } from "@/components/ai/usage-gauge";
import type { Live } from "@/lib/store/ai2-turn";

/**
 * A conversation with the assistant, for both of its pages.
 *
 * Empty, it is one question and a few things to ask. After that the person's words
 * sit in a tint on the right and the answers are plain text on the page, with the
 * box to type in kept at the bottom.
 */
export type Conversation<T extends { id: string }> = {
  turns: readonly T[];
  live: Live | null;
  sending: boolean;
  error: string | null;
  /** The allowance is spent, and `capReason` says when it comes back. */
  capped: boolean;
  capReason: string | null;
  /** The conversation is as long as it may be. */
  full: boolean;
  send: (text: string) => Promise<boolean>;
  retry: () => Promise<unknown>;
  stop: () => void;
  reset: () => void;
};

export function ConversationView<T extends { id: string }>({
  chat,
  title,
  intro,
  questions,
  label,
  placeholder,
  maxChars,
  turn,
}: {
  chat: Conversation<T>;
  title: string;
  /** One line under the title: what it can be asked about. */
  intro: string;
  questions: readonly string[];
  /** The box's name, for somebody who cannot see it. */
  label: string;
  placeholder: string;
  maxChars: number;
  turn: (turn: T) => React.ReactNode;
}) {
  const [draft, setDraft] = useState("");
  const foot = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  /* Follows finished turns and not the words as they arrive, so it never fights
     somebody reading back up. */
  const landed = chat.turns.length;
  useEffect(() => {
    if (landed === 0) return;
    foot.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [landed]);

  const send = async () => {
    if (await chat.send(draft)) setDraft("");
  };

  const empty = landed === 0 && !chat.sending && !chat.capped;
  const closed = chat.full || chat.capped;
  const over = draft.length > maxChars;
  const near = draft.length > maxChars * 0.9;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-16rem)] w-full max-w-3xl flex-col">
      {empty ? (
        <div className="flex flex-1 flex-col justify-center gap-8 py-10">
          <div className="flex flex-col items-start gap-4">
            <AssistantOrb size={40} />
            <div className="flex flex-col gap-1.5">
              <h2 className="text-h2 font-semibold text-ink">{title}</h2>
              <p className="text-body-sm text-muted">{intro}</p>
            </div>
          </div>
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {questions.map((question) => (
              <li key={question}>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(question);
                    box.current?.focus();
                  }}
                  className="w-full cursor-pointer py-3 text-left text-body-sm text-ink transition-colors hover:text-accent-text"
                >
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ol className="flex flex-1 flex-col gap-7 py-4">
          {chat.turns.map((one) => (
            <li key={one.id}>{turn(one)}</li>
          ))}
          {chat.live && (
            <li>
              <LiveTurn live={chat.live} />
            </li>
          )}
        </ol>
      )}

      <div
        ref={foot}
        className="sticky bottom-0 flex flex-col gap-2 bg-surface pt-3 pb-4"
      >
        {chat.error && (
          <p
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-ink"
          >
            {chat.error}
            {!chat.sending && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void chat.retry()}
              >
                Try again
              </Button>
            )}
          </p>
        )}

        <div
          className={cn(
            "flex items-end gap-2 rounded-xl border border-control-line bg-surface p-2 pl-4 shadow-xs",
            "transition-[border-color,box-shadow] duration-150 focus-within:border-accent focus-within:shadow-sm",
            closed && "bg-sunken",
          )}
        >
          <textarea
            ref={box}
            rows={1}
            value={draft}
            aria-label={label}
            placeholder={
              chat.capped ? "Nothing left to use for now" : placeholder
            }
            disabled={closed}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            className="field-sizing-content max-h-48 min-h-9 w-full resize-none self-center bg-transparent py-1.5 text-[1rem] leading-6 text-ink outline-none placeholder:text-faint disabled:cursor-not-allowed"
          />
          {chat.sending ? (
            <RoundButton name="Stop" onClick={chat.stop}>
              <Square aria-hidden="true" className="size-3.5 fill-current" />
            </RoundButton>
          ) : (
            <RoundButton
              name="Send"
              disabled={draft.trim().length === 0 || closed}
              onClick={() => void send()}
            >
              <ArrowUp aria-hidden="true" className="size-4.5" />
            </RoundButton>
          )}
        </div>

        <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-meta text-muted">
          <p>
            {chat.capped
              ? chat.capReason
              : chat.full
                ? "This conversation is as long as it can be. Start again to carry on."
                : "Closing this page ends the conversation."}
          </p>
          <div className="flex items-center gap-4">
            <UsageLine />
            {near && (
              <span className={over ? "text-ink" : undefined}>
                {draft.length.toLocaleString()} / {maxChars.toLocaleString()}
              </span>
            )}
            {landed > 0 && !chat.sending && (
              <button
                type="button"
                onClick={chat.reset}
                className="cursor-pointer font-medium text-ink underline-offset-4 hover:underline"
              >
                Start again
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function RoundButton({
  name,
  disabled = false,
  onClick,
  children,
}: {
  name: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      disabled={disabled}
      onClick={onClick}
      className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-white transition-[background-color,transform,opacity] duration-150 hover:bg-accent-hover active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:size-11"
    >
      {children}
    </button>
  );
}

/** What the person typed. */
export function Asked({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] rounded-2xl rounded-br-md bg-accent-soft px-4 py-2.5 text-body-sm whitespace-pre-wrap text-ink">
        {children}
      </p>
    </div>
  );
}

/** What came back: text on the page, not another box. */
export function Answered({ children }: { children: string }) {
  return (
    <p className="text-body-sm leading-relaxed whitespace-pre-wrap text-ink">
      <AnswerText>{children}</AnswerText>
    </p>
  );
}
