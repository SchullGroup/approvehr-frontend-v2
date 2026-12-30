"use client";

import { ButtonLink, EmptyState, Spinner } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { AssistantChat } from "@/components/portal/assistant-chat";
import { salesScriptAssistantName } from "@/lib/sales-script";
import { useAssistantAvailable } from "@/lib/store/ai";

/**
 * The assistant's own page. Has its own address and nav item so it is not
 * only reachable by scrolling another screen. Answers for itself when no
 * assistant is wired, since the nav item is a visibility hint, not the rule.
 */
export function AssistantScreen() {
  const { available, loading } = useAssistantAvailable("assistant");
  const scriptName = salesScriptAssistantName();

  /* Reached only by its address, and "We could not find that page" sent people
     looking for one that was never there (UAT 24 Dec 2026). */
  if (!loading && !available) {
    return (
      <PageBody>
        <EmptyState
          title="The assistant is not on for your company"
          action={
            <ButtonLink href="/dashboard" variant="outline">
              Go to Home
            </ButtonLink>
          }
        />
      </PageBody>
    );
  }

  return (
    <>
      <PageHeader
        title="Assistant"
        action={
          available ? (
            <ButtonLink href="/settings/ai" variant="ghost" size="sm">
              How it works
            </ButtonLink>
          ) : undefined
        }
      />

      <PageBody className="flex flex-col gap-6">
        {loading && (
          <p className="flex items-center gap-2 py-8 text-body-sm text-muted">
            <Spinner size="sm" />
            Opening
          </p>
        )}

        <AssistantChat />

        {available && !loading && (
          <>
            {scriptName && (
              <p className="text-meta text-muted">
                Answering: <span className="text-ink">{scriptName}</span>
              </p>
            )}
          </>
        )}
      </PageBody>
    </>
  );
}
