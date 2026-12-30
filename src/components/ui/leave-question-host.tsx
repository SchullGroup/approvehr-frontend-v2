"use client";

import { useEffect, useState } from "react";
import { setAsker } from "@/lib/leaving";
import { LeaveQuestion } from "./modal";

/** Draws the question `askToLeave` asks. One per layout. */
export function LeaveQuestionHost() {
  const [answer, setAnswer] = useState<{
    give: (leave: boolean) => void;
  } | null>(null);

  useEffect(() => setAsker((give) => setAnswer({ give })), []);

  const say = (leave: boolean) => {
    setAnswer(null);
    answer?.give(leave);
  };
  return (
    <LeaveQuestion
      open={answer !== null}
      onStay={() => say(false)}
      onLeave={() => say(true)}
    />
  );
}
