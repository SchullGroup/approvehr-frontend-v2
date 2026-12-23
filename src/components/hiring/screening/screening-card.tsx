"use client";

import { Button, LedgerSection } from "@/components/ui";
import {
  AssessmentDialog,
  AssessmentResults,
} from "@/components/hiring/screening/assessment-record";
import { ExplanationPanel } from "@/components/hiring/screening/explanation-panel";
import type { ScreeningSubject } from "@/lib/hiring/screening/model";
import {
  useAssessmentHistory,
  useExplanation,
} from "@/lib/hiring/screening/use-screening";
import { useScreeningGateway } from "@/lib/hiring/screening/use-gateway";
import { useCan } from "@/lib/permissions";

/**
 * How somebody measures up: their fit score and why, and any test they sat.
 *
 * Staff only. The API answers "hidden" to a panelist who may not see scores, and
 * then the whole section goes: a box saying "hidden" would tell them one exists.
 * It goes as well when there is nothing in it, so a job nobody set criteria for
 * says nothing about scores. A test result can still be added from the page's menu.
 */
export function ScreeningCard({
  subject,
  postingId,
  adding,
  onAdding,
}: {
  subject: ScreeningSubject;
  postingId?: string | undefined;
  /** Whether the "Add a test result" dialog is open. */
  adding: boolean;
  onAdding: (open: boolean) => void;
}) {
  const canManage = useCan("MANAGE_HIRING");
  const gateway = useScreeningGateway();
  const state = useExplanation(subject);
  const history = useAssessmentHistory(subject);
  if (state.hidden) return null;

  const tests = gateway.supports.assessment;
  const measured =
    state.explanation !== null &&
    state.explanation.status !== "NO_CRITERIA" &&
    state.explanation.status !== "NO_CV";
  const sat = tests && history.entries.length > 0;
  /* Somebody added by hand has no application to score, which the API says by
     refusing. That is an answer, so only a real failure is worth a line. */
  const failed =
    state.error !== null &&
    (state.error.status === 0 || state.error.status >= 500);

  return (
    <>
      {(measured || sat || failed) && (
        <LedgerSection
          title="How they measure up"
          action={
            tests && canManage && sat ? (
              <Button variant="ghost" size="sm" onClick={() => onAdding(true)}>
                Add a test result
              </Button>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-6 border-t border-line pt-4">
            {(measured || failed) && (
              <ExplanationPanel
                state={state}
                subject={subject}
                criteriaHref={
                  postingId
                    ? `/hiring/postings/${postingId}?tab=screening`
                    : undefined
                }
              />
            )}
            {sat && <AssessmentResults history={history} />}
          </div>
        </LedgerSection>
      )}
      {tests && canManage && (
        <AssessmentDialog
          open={adding}
          onClose={() => onAdding(false)}
          history={history}
        />
      )}
    </>
  );
}
