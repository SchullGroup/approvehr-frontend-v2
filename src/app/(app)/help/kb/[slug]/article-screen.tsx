"use client";

import { BookOpen, Check, ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  Button,
  ButtonLink,
  EmptyState,
  RichText,
  SkeletonText,
} from "@/components/ui";
import { LedgerSection, StatusLine } from "@/components/ui/ledger";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Can } from "@/lib/permissions";
import { useKbArticle } from "@/lib/store/knowledge";

/**
 * One article.
 *
 * ## The vote at the foot is two buttons and nothing else
 *
 * No form, no comment box, no "tell us more". The question a knowledge base
 * cannot answer on its own is "which of these articles is wrong", and one click
 * answers it. Asking for a paragraph as well is how you get no clicks.
 *
 * A second click **changes** your answer rather than adding to it — the API
 * upserts one row per person per article, and the buttons stay live and marked
 * so the interface says the same thing.
 *
 * ## "No" gets a way forward, not an apology
 *
 * Somebody who says an article did not help still has their original problem.
 * The button beside the answer takes them to the help desk, which is the thing
 * that actually resolves it.
 *
 * ## When feedback is switched off
 *
 * The two tables behind it are created by a migration that is not part of the
 * Prisma schema, so a database without it is a real state. The API refuses the
 * vote with a sentence naming what to do; that sentence replaces the buttons.
 * A tally of zero in its place would read as "nobody has voted", which is a
 * different and much more discouraging fact.
 */
export function ArticleScreen({ slug }: { slug: string }) {
  const { article, loading, error, notFound, yourVote, feedbackRefusal, vote } =
    useKbArticle(slug);

  if (loading) {
    return (
      <>
        <PageHeader
          title="Help article"
          breadcrumb={[
            { href: "/help", label: "Help desk" },
            { href: "/help/kb", label: "Help articles" },
          ]}
        />
        <PageBody>
          <div className="max-w-2xl">
            <SkeletonText lines={8} />
          </div>
        </PageBody>
      </>
    );
  }

  if (!article) {
    return (
      <>
        <PageHeader
          title="Help article"
          breadcrumb={[
            { href: "/help", label: "Help desk" },
            { href: "/help/kb", label: "Help articles" },
          ]}
        />
        <PageBody>
          <EmptyState
            plain
            icon={<BookOpen aria-hidden="true" />}
            title={
              notFound ? "That article is not here" : "Could not open that"
            }
            description={
              notFound
                ? "It may have been taken down while somebody rewrites it."
                : (error?.message ??
                  "Something went wrong reading it. Try again.")
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink href="/help/kb" variant="outline" size="sm">
                  All help articles
                </ButtonLink>
                <ButtonLink href="/help" variant="accent" size="sm">
                  Ask the help desk
                </ButtonLink>
              </div>
            }
          />
        </PageBody>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={article.title}
        breadcrumb={[
          { href: "/help", label: "Help desk" },
          { href: "/help/kb", label: "Help articles" },
        ]}
        {...(article.section.length > 0
          ? { subline: article.section.map((entry) => entry.name).join(", ") }
          : {})}
        meta={
          article.status === "draft" && (
            <StatusLine tone="waiting">
              Draft: staff cannot see this yet
            </StatusLine>
          )
        }
        action={
          <Can permission="MANAGE_SETTINGS">
            <ButtonLink href="/settings/knowledge" variant="outline" size="sm">
              Manage articles
            </ButtonLink>
          </Can>
        }
      />

      <PageBody>
        <div className="flex max-w-2xl flex-col gap-10">
          <RichText>{article.body}</RichText>

          <LedgerSection title="Was this helpful?">
            <div className="flex flex-col gap-3 pt-4">
              {feedbackRefusal ? (
                /* The API's own sentence. It names what is missing and what fixes
                 it, which is more than this screen could say. */
                <p className="text-body-sm text-body">{feedbackRefusal}</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <VoteButton
                      chosen={yourVote === "helpful"}
                      onClick={() => void vote(true)}
                      icon={<ThumbsUp aria-hidden="true" className="size-4" />}
                    >
                      Yes
                    </VoteButton>
                    <VoteButton
                      chosen={yourVote === "not-helpful"}
                      onClick={() => void vote(false)}
                      icon={
                        <ThumbsDown aria-hidden="true" className="size-4" />
                      }
                    >
                      No
                    </VoteButton>
                  </div>

                  {yourVote === "not-helpful" && (
                    <div>
                      <ButtonLink href="/help" variant="accent" size="sm">
                        Ask the help desk
                      </ButtonLink>
                    </div>
                  )}
                </>
              )}
            </div>
          </LedgerSection>
        </div>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * One of the two answers.
 *
 * The chosen one is marked three ways — `aria-pressed`, a tick, and a filled
 * button — because a state carried by colour alone is a state half the readers
 * cannot see. Never the `approve` variant: green in this product means somebody
 * approved something with money or employment behind it.
 */
function VoteButton({
  chosen,
  onClick,
  icon,
  children,
}: {
  chosen: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      aria-pressed={chosen}
      onClick={onClick}
      className={cn(chosen && "border-accent-text text-accent-text")}
    >
      {chosen ? <Check aria-hidden="true" className="size-4" /> : icon}
      {children}
    </Button>
  );
}
