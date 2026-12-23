"use client";

import Link from "next/link";
import { ArrowRight, Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  ButtonLink,
  Field,
  IconButton,
  Input,
  TextLink,
} from "@/components/ui";
import { LoadFailure } from "@/components/portal/load-failure";
import { useKbSearch } from "@/lib/store/knowledge";

/**
 * The knowledge base search box, wherever it is needed.
 *
 * Self-contained on purpose: it holds its own query, does its own debouncing and
 * renders its own results, so a screen can drop it in with no props and no
 * state. It is used by the reader at `/help/kb` and by the help desk.
 *
 * ## Two behaviours worth keeping
 *
 * **Results appear while you type.** The API prefix-matches, so "pens" finds the
 * pension article. Debounced at 250ms in the store, because a search that finds
 * nothing is written down and a keystroke is not a question.
 *
 * **Nothing found is an offer, not an apology.** A search with no answer is the
 * moment somebody needs a person, so the button beside it opens the help desk.
 * The term is also on its way to the editor's backlog, which is what eventually
 * makes the article exist — but the reader does not need telling that; they need
 * the button.
 */
export function KbSearch({
  className,
  label = "Search help articles",
  placeholder = "Search help articles, e.g. “payslip”",
  limit = 6,
  browse = false,
}: {
  className?: string;
  /** Visible label. Keep it a question the reader would ask. */
  label?: string;
  placeholder?: string;
  /** How many hits to show. The API is paged; this is the first page. */
  limit?: number;
  /** Offer the whole shelf beside the box, for a page that does not show it. */
  browse?: boolean;
} = {}) {
  const search = useKbSearch({ pageSize: limit });

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <Field label={label}>
        <div className="relative">
          <Input
            type="search"
            value={search.query}
            onChange={(event) => search.setQuery(event.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            icon={<Search aria-hidden="true" />}
            className={search.query ? "pr-11" : undefined}
          />
          {search.query.length > 0 && (
            <span className="absolute right-1 top-1/2 -translate-y-1/2">
              <IconButton
                label="Clear the search"
                size="sm"
                onClick={search.clear}
              >
                <X aria-hidden="true" className="size-4" />
              </IconButton>
            </span>
          )}
        </div>
      </Field>

      {browse && search.query.length === 0 && (
        <p className="text-body-sm">
          <TextLink href="/help/kb">See all help articles</TextLink>
        </p>
      )}

      {/* One live region for every outcome, so a screen reader hears each
          answer once rather than the list rebuilt per keystroke. The spinner is
          a bare icon rather than `Spinner`, which carries its own `role=status`
          — a live region inside a live region announces twice. */}
      <div aria-live="polite" className="flex flex-col gap-2">
        {search.searching && (
          <p className="flex items-center gap-2 text-body-sm text-muted">
            <Loader2
              aria-hidden="true"
              className="size-4 animate-spin text-accent-text motion-reduce:animate-none"
            />
            Searching…
          </p>
        )}

        <LoadFailure subject="the search results" error={search.error} />

        {search.answered && search.hits.length > 0 && (
          <>
            <ul className="divide-y divide-line border-y border-line">
              {search.hits.map((hit) => (
                <li key={hit.id}>
                  <Link
                    href={`/help/kb/${hit.slug}`}
                    className={cn(
                      "group flex items-start gap-3 py-3",
                      "focus-visible:outline-2 focus-visible:outline-accent-text",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink underline-offset-4 group-hover:underline">
                        {hit.title}
                      </span>
                      <span className="mt-0.5 block text-body-sm leading-relaxed text-muted">
                        {hit.snippet}
                      </span>
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className="mt-1 size-4 shrink-0 text-faint transition-colors group-hover:text-accent-text"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {search.answered && search.hits.length === 0 && !search.error && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-body-sm text-body">
              No article answers{" "}
              <span className="font-medium text-ink">
                &ldquo;{search.term}&rdquo;
              </span>{" "}
              yet.
            </p>
            {!browse && (
              <ButtonLink href="/help" variant="outline" size="sm">
                Ask the help desk
              </ButtonLink>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
