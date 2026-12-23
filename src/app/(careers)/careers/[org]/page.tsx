import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { CareersBrand } from "@/components/marketing/careers-brand";
import { CareersNotice } from "@/components/marketing/careers-notice";
import {
  payRange,
  readableDate,
  workTypeLabel,
  type PublicRole,
} from "@/lib/marketing/careers";
import { listRoles } from "@/lib/marketing/careers-read";

/**
 * The company's name in the tab, once the page has read it.
 *
 * A list read costs one request against the visitor's allowance and
 * `generateMetadata` would make a second, so the title is the generic one. The
 * company's name is on the page itself, in the brand header.
 */
export const metadata: Metadata = {
  title: "Open roles",
  description: "Every job this company is hiring for, and how to apply.",
};

/**
 * Never prerendered, never cached.
 *
 * `no-store` on the fetch already forces this, but saying it here also stops the
 * build from trying to reach an API that is not running while it compiles.
 */
export const dynamic = "force-dynamic";

/**
 * A company's careers page.
 *
 * ## Rendered fresh on every visit
 *
 * An advert can be published, edited or closed at any moment. A cached careers
 * page is how somebody spends an evening applying for a role that closed last
 * week, so this is dynamic and the fetch is `no-store`.
 *
 * ## The company is named only when the API says its name
 *
 * The list response carries the company's name and branding in `meta`, and when
 * it does the page opens with the same brand header an advert has. When it does
 * not — an API that predates it — the heading says what is true and nothing more:
 * the URL slug is not reliably the company's name ("acme-ltd" is not "Acme
 * Ltd"), and inventing an employer's name on their own careers page is not a
 * small mistake.
 */
export default async function CareersListingPage({
  params,
}: {
  params: Promise<{ org: string }>;
}) {
  const { org } = await params;
  const result = await listRoles(org);

  /* A company that does not exist, is archived, or has never published anything
     is one 404. The API answers all three identically so that this page cannot
     be used to find out which companies are customers. */
  if (!result.ok && result.reason === "missing") notFound();

  return (
    <section className="relative px-4 pb-28 pt-16 sm:pt-24">
      <div className="container-page">
        {result.ok && result.value.company && (
          <CareersBrand
            company={result.value.company}
            branding={result.value.branding ?? undefined}
          />
        )}
        <h1 className="text-h1 text-slate">Open roles</h1>

        {!result.ok ? (
          <div className="mt-10">
            <CareersNotice
              reason={result.reason}
              retryAfterSeconds={result.retryAfterSeconds}
              message={result.message}
              subject="roles"
              backHref="/"
              backLabel="Back to the homepage"
            />
          </div>
        ) : result.value.roles.length === 0 ? (
          <p className="mt-10 border-t border-sand-line pt-8">
            Nothing is open right now. New roles appear here.
          </p>
        ) : (
          <ul className="mt-10 list-none divide-y divide-sand-line border-y border-sand-line">
            {result.value.roles.map((role) => (
              <li key={role.slug}>
                <RoleRow org={org} role={role} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */

/** One role. The title is the link, and it covers the row. */
function RoleRow({ org, role }: { org: string; role: PublicRole }) {
  const pay = payRange(role);
  const facts = [
    { term: "Where", value: role.location },
    { term: "Type of work", value: workTypeLabel(role.employmentType) },
    {
      term: "Last day to apply",
      value: role.closesOn ? `Apply by ${readableDate(role.closesOn)}` : null,
    },
  ].filter((fact) => fact.value);

  return (
    <article className="group relative flex flex-wrap items-baseline justify-between gap-x-10 gap-y-2 py-6">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="text-h4 text-slate">
          <Link
            href={`/careers/${org}/${role.slug}`}
            className="underline-offset-4 outline-none group-hover:underline after:absolute after:inset-0 after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-slate"
          >
            {role.title}
          </Link>
        </h2>
        <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-body-sm text-slate-muted">
          {facts.map((fact) => (
            <div key={fact.term}>
              <dt className="sr-only-focusable">{fact.term}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {pay && <p className="tabular font-medium text-slate">{pay}</p>}
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 self-center text-slate-muted max-sm:hidden"
      />
    </article>
  );
}
