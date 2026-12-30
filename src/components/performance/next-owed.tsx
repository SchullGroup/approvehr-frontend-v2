import { Button, ButtonLink } from "@/components/ui";
import { useAppraisals } from "@/lib/store/performance";

/** The buttons under a finished job: the next form this person owes, or nothing more to do here. */
export function NextOwed({
  after,
  onClose,
}: {
  /** The form just dealt with, which is not the next one. */
  after?: string | undefined;
  onClose: () => void;
}) {
  const { mine, loading } = useAppraisals();
  if (loading) return null;
  const next = mine.toComplete.find(
    (other) => other.id !== after && !other.submitted,
  );
  return next ? (
    <>
      <ButtonLink
        variant="accent"
        href={`/performance/reviews/${next.id}/answer`}
      >
        {next.kind === "SELF"
          ? "Write your self-appraisal"
          : next.kind === "MANAGER"
            ? `Appraise ${next.subjectName}`
            : `Give feedback on ${next.subjectName}`}
      </ButtonLink>
      <Button variant="ghost" onClick={onClose}>
        Done
      </Button>
    </>
  ) : (
    <Button variant="accent" onClick={onClose}>
      Done
    </Button>
  );
}
