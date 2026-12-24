"use client";

import {
  Answered,
  Asked,
  ConversationView,
} from "@/components/ai/conversation";
import {
  MAX_AI2_MESSAGE_CHARS,
  useAi2Available,
  useAi2Chat,
} from "@/lib/store/ai2-chat";

/** Things to ask, so an empty page is not a blank one. */
const QUESTIONS = [
  "How many people are on the payroll?",
  "Whose leave requests are still waiting?",
  "What did we spend on overtime last month?",
];

/**
 * The assistant that only answers. It has no way to change anything, so unlike
 * `AssistantChat` there is never something here to confirm.
 *
 * Draws nothing until the server says an assistant is there.
 */
export function Ai2Chat() {
  const assistant = useAi2Available();
  const chat = useAi2Chat();
  if (assistant.loading || !assistant.available) return null;

  return (
    <ConversationView
      chat={chat}
      title="What would you like to know?"
      intro="Ask about your people, leave, payroll or deductions."
      questions={QUESTIONS}
      label="Your question"
      placeholder="Ask a question"
      maxChars={MAX_AI2_MESSAGE_CHARS}
      turn={(turn) =>
        turn.role === "user" ? (
          <Asked>{turn.content}</Asked>
        ) : (
          <Answered>{turn.content}</Answered>
        )
      }
    />
  );
}
