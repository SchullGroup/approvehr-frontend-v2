"use client";

import { BandPosition } from "@/app/(app)/payroll/pay-setup/band-position";
import { bandStanding } from "@/lib/grades/band";
import { useOfferBands } from "@/lib/store/hiring";
import type { OfferRow } from "./use-offer-rows";

/**
 * What an approver of a practice offer is shown beside the figure: where it falls in the
 * grade, and whether every interviewer has scored the person.
 *
 * An offer from the API carries its own answer to "is this outside the band".
 */
export function PracticeBand({ offer }: { offer: OfferRow }) {
  const bands = useOfferBands();
  const placement = bands.bandFor(offer.gross);
  const scorecards = offer.card?.scorecards ?? [];
  const missing = scorecards.filter((card) => !card.submittedAt).length;
  const standing = placement
    ? bandStanding(placement.offerKobo, placement.band)
    : null;
  return (
    <div className="flex flex-col gap-3 text-body-sm text-body">
      {placement ? (
        <BandPosition
          grade={placement.band}
          offerKobo={placement.offerKobo}
          gradeLabel={placement.label}
          label="Offer against the grade"
        />
      ) : (
        bands.note && !bands.loading && <p>{bands.note}</p>
      )}
      {placement && standing === "above" && (
        <p>
          Approving this sets a new internal reference for {placement.label}.
          The next offer at this level will be argued against it.
        </p>
      )}
      {placement && standing === "below" && (
        <p>They would start under what {placement.label} pays.</p>
      )}
      {missing > 0 && (
        <p>
          {missing === 1
            ? "1 interviewer has not handed in a scorecard."
            : `${String(missing)} interviewers have not handed in a scorecard.`}
        </p>
      )}
    </div>
  );
}
