"use client";

import { StatusLine, TextLink } from "@/components/ui";
import { count } from "@/lib/hiring/screening/score";
import { useScreeningGateway } from "@/lib/hiring/screening/use-gateway";
import { useBelowCount } from "@/lib/hiring/screening/use-screening";

/**
 * How many people a job's pass mark has set aside, with the way to look at them.
 * Nobody is turned down by a score: a person confirms each one on that page.
 */
export function PostingScreeningNote({ postingId }: { postingId: string }) {
  const gateway = useScreeningGateway();
  return gateway.supports.below ? <BelowNote postingId={postingId} /> : null;
}

function BelowNote({ postingId }: { postingId: string }) {
  const below = useBelowCount(postingId).count?.below ?? 0;
  if (below === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm">
      <StatusLine tone="waiting">
        {count(below)} {below === 1 ? "person is" : "people are"} below the pass
        mark
      </StatusLine>
      <TextLink href={`/hiring/postings/${postingId}/below-pass-mark`}>
        Look at them
      </TextLink>
    </p>
  );
}
