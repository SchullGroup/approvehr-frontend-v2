import { ButtonLink, Card, CardBody } from "@/components/ui";

/**
 * The way from a period to who is in each tier for each person, on the period's own Settings tab.
 *
 * A company that splits a score across tiers of appraiser reaches **Who appraises whom** without turning on
 * several appraisers per person, but the sidebar's own entry belongs to that switch, so the period carries its
 * own link. It is drawn only where the server says the period uses tiers, and it says what the server says about
 * empty spots (`summary`) and nothing of its own.
 */
export function TiersLinkCard({
  cycleId,
  summary,
}: {
  cycleId: string;
  /** The server's one sentence naming who has a tier with nobody in it, or `null` when every spot is filled. */
  summary: string | null;
}) {
  return (
    <Card>
      <CardBody className="flex flex-col gap-3">
        <p className="text-body-sm font-semibold text-ink">
          Who appraises whom
        </p>
        <p className="text-body-sm text-muted">
          {summary ??
            "Each person's tiers come from the reporting line. Change anyone if you like."}
        </p>
        <div>
          <ButtonLink
            href={`/performance/appraisers?period=${cycleId}`}
            variant="secondary"
            size="sm"
          >
            Review who appraises whom
          </ButtonLink>
        </div>
      </CardBody>
    </Card>
  );
}
