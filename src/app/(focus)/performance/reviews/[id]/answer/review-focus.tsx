"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ButtonLink, Skeleton } from "@/components/ui";
import { useReview, useSubjectSelfReview } from "@/lib/store/performance";
import { asOwnForm } from "@/lib/performance/own-words";
import { arrangeForm } from "@/lib/performance/form-groups";
import { useShowsSubsections } from "@/lib/store/features";
import { FocusForm, type SentInfo } from "./focus-form";
import { SentScreen } from "./focus-sent";

/**
 * False until the stores this component reads have had their turn; true after.
 *
 * Not the plain "is this the client" flag. The demo's data lives in browser
 * storage, and the store loads it a microtask *after* something first
 * subscribes — so a form mounted on the render right after hydration would read
 * an empty review, decide it was new, and open on the first page. This turns
 * true one microtask after its own subscription, which is after the store's
 * (it subscribed first, because `useReview` is read before this), and the
 * render that follows sees both. Connected, the review is not in hand until the
 * request lands, and none of this matters.
 */
let subscribed = false;
const subscribe = (notify: () => void) => {
  let live = true;
  queueMicrotask(() => {
    if (!live) return;
    subscribed = true;
    notify();
  });
  return () => {
    live = false;
  };
};
const useStoresReady = () =>
  useSyncExternalStore(
    subscribe,
    () => subscribed,
    () => false,
  );

/**
 * Loads the review and decides what the person is looking at.
 *
 * The form itself mounts only once the review is in hand **and** the browser
 * has hydrated. It starts from browser storage (the unsent mark and note) and
 * from the answers already saved, and a first render that guessed either would
 * not match what the server drew.
 */
export function ReviewFocus({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  const { review: latest, loading, error } = useReview(reviewId);

  /* The last review that loaded. The store asks again whenever the window comes
     back into focus, and one failed ask — a busy API, a dropped connection —
     clears what it holds. Showing the error then would have thrown the form away
     with the last second of typing in it. So a review that has loaded stays on
     screen, and the error is for one that never did. */
  const [held, setHeld] = useState<typeof latest>(null);
  if (latest && latest !== held) setHeld(latest);
  const review = latest ?? held;
  /* On a manager's form, what the person wrote about themselves, to be read beside each question
     both were asked. Only a sent self review is listed, so before they have sent it this is null
     and the form is as it was. Read here and not in the form, so it is asked for once. */
  const { selfReview } = useSubjectSelfReview(review);
  /* The person's own form asks "you", not "they" (L9). Held, so the form's
     effects that depend on the questions do not run on every render. */
  const subsections = useShowsSubsections();
  /* In the order the section headings put the questions, with a subsection's name left off while
     the company does not use subsections (`arrangeForm`): the form itself reads neither setting. */
  const own = useMemo(
    () => (review ? arrangeForm(asOwnForm(review), { subsections }) : null),
    [review, subsections],
  );
  const ready = useStoresReady();

  /* What was sent, once it has been. Held here rather than in the form so that
     the moment survives the review turning into a sent one underneath it: the
     store reports it as sent the instant it is, and a page that then decided
     "this is the record" would send somebody away from the confirmation. */
  const [sent, setSent] = useState<SentInfo | null>(null);
  const [sending, setSending] = useState(false);

  /* Only a review that is still theirs to write is answered here. One that has
     gone, or is somebody else's, is the record. */
  const answerable = Boolean(review && review.mine && !review.submitted);
  const gone = Boolean(review && !answerable) && sent === null && !sending;
  useEffect(() => {
    if (gone) router.replace(`/performance/reviews/${reviewId}`);
  }, [gone, reviewId, router]);

  if (!ready || loading || gone) {
    return (
      <div
        role="status"
        aria-label="Loading the form"
        className="flex h-dvh flex-col"
      >
        <div className="flex h-16 shrink-0 items-center border-b border-line px-5 sm:h-18 sm:px-7">
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-5 py-8 sm:justify-center sm:py-12">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-5 w-48" />
        </div>
      </div>
    );
  }

  if (!review) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-5">
        <p className="text-body-md text-ink">
          {error?.message ?? "That review is not available to you."}
        </p>
        <ButtonLink href="/performance" variant="accent">
          Back to performance
        </ButtonLink>
      </div>
    );
  }

  if (sent) {
    return (
      <SentScreen review={review} answered={sent.answered} mark={sent.mark} />
    );
  }

  return (
    <FocusForm
      review={own ?? review}
      selfReview={selfReview}
      onSent={setSent}
      onSending={setSending}
    />
  );
}
