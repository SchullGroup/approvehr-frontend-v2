/**
 * The question asked when a move would lose something half typed, and who asks it.
 *
 * `LeaveQuestionHost` is on the page and draws it. A page without one (a test, a layout
 * that has none) falls back to the browser's own box: being asked in the wrong typeface
 * beats losing the work.
 */
type Asker = (answer: (leave: boolean) => void) => void;

let asker: Asker | null = null;

/** Called by the host while it is on the page. Returns what takes it off again. */
export function setAsker(next: Asker): () => void {
  asker = next;
  return () => {
    if (asker === next) asker = null;
  };
}

export function askToLeave(answer: (leave: boolean) => void): void {
  if (asker) asker(answer);
  else answer(window.confirm("Leave without saving?"));
}
