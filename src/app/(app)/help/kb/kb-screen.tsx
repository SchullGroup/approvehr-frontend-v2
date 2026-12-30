"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { ButtonLink, EmptyState, SkeletonText } from "@/components/ui";
import { LedgerSection } from "@/components/ui/ledger";
import { plainText } from "@/lib/inline-markdown";
import { LoadFailure } from "@/components/portal/load-failure";
import { PageBody, PageHeader } from "@/components/portal/shell";
import { Can } from "@/lib/permissions";
import { useKbArticles, useKbCategories } from "@/lib/store/knowledge";
import type { ApiKbCategory } from "@/lib/api/knowledge";
import { KbSearch } from "./kb-search";

/**
 * The help centre, as staff read it.
 *
 * ## One route per concept
 *
 * There is no separate "browse" and "manage" reader. This screen is what
 * everybody sees; the only thing role changes is the one link to the editor,
 * which appears for whoever can actually use it. An article has its own route
 * so that the URL somebody pastes into a group chat opens the article.
 *
 * ## Drafts are absent, not greyed out
 *
 * The API decides that, not this screen: a reader's list simply does not contain
 * them, and a reader who guesses a draft slug gets "not here". Nothing here
 * filters on `status`, so there is no chance of a screen leaking the existence
 * of a half-written policy.
 */
export function KbScreen() {
  const sections = useKbCategories();
  const [selected, setSelected] = useState<string | null>(null);

  /* `status: "published"` is sent even though the API forces it for a reader:
     an editor opening this screen should see what staff see, not their drafts. */
  const articles = useKbArticles({
    status: "published",
    sort: "views",
    order: "desc",
    pageSize: 100,
    ...(selected ? { categoryId: selected } : {}),
  });

  const selectedName = selected
    ? (sections.flat.find((s) => s.id === selected)?.name ?? null)
    : null;

  return (
    <>
      <PageHeader
        title="Help articles"
        breadcrumb={[{ href: "/help", label: "Help desk" }]}
        action={
          <Can permission="MANAGE_SETTINGS">
            <ButtonLink href="/settings/knowledge" variant="outline" size="sm">
              Manage articles
            </ButtonLink>
          </Can>
        }
      />

      <PageBody className="flex flex-col gap-10">
        <KbSearch className="max-w-2xl" />

        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[200px_1fr]">
          <nav
            aria-label="Sections"
            className="flex flex-wrap gap-x-5 gap-y-1 lg:flex-col"
          >
            <SectionButton
              label="All articles"
              active={selected === null}
              onClick={() => setSelected(null)}
            />
            {sections.tree.map((node) => (
              <SectionBranch
                key={node.id}
                node={node}
                selected={selected}
                onSelect={setSelected}
              />
            ))}
            {sections.loading && (
              <div className="p-2">
                <SkeletonText lines={3} />
              </div>
            )}
          </nav>

          <LedgerSection title={selectedName ?? "All articles"}>
            <LoadFailure
              subject="these articles"
              error={articles.error}
              onRetry={articles.reload}
            />

            {articles.loading ? (
              <div className="pt-4">
                <SkeletonText lines={6} />
              </div>
            ) : articles.error ? null : articles.articles.length === 0 ? (
              <EmptyState
                plain
                mood="nothing"
                icon={<BookOpen aria-hidden="true" />}
                title="Nothing here yet"
                action={
                  <ButtonLink href="/help" variant="outline" size="sm">
                    Ask the help desk
                  </ButtonLink>
                }
              />
            ) : (
              <ul className="divide-y divide-line">
                {articles.articles.map((article) => (
                  <li key={article.id}>
                    <Link
                      href={`/help/kb/${article.slug}`}
                      className="group block py-3.5 focus-visible:outline-2 focus-visible:outline-accent-text"
                    >
                      <span className="block font-medium text-ink underline-offset-4 group-hover:underline">
                        {article.title}
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-body-sm leading-relaxed text-muted">
                        {plainText(article.excerpt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </LedgerSection>
        </div>
      </PageBody>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** A section and everything under it, indented by depth. */
function SectionBranch({
  node,
  selected,
  onSelect,
}: {
  node: ApiKbCategory;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      <SectionButton
        label={node.name}
        depth={node.depth}
        active={selected === node.id}
        onClick={() => onSelect(node.id)}
      />
      {node.children.map((child) => (
        <SectionBranch
          key={child.id}
          node={child}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
    </>
  );
}

function SectionButton({
  label,
  active,
  depth = 0,
  onClick,
}: {
  label: string;
  active: boolean;
  depth?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      style={depth > 0 ? { marginLeft: depth * 14 } : undefined}
      className={cn(
        "py-1.5 text-left text-body-sm focus-visible:outline-2 focus-visible:outline-accent-text",
        active ? "font-semibold text-ink" : "text-muted hover:text-ink",
      )}
    >
      {label}
    </button>
  );
}
