import { CareersBrand } from "@/components/marketing/careers-brand";
import { CareersLink } from "@/components/marketing/careers-button";
import { Reveal } from "@/components/marketing/motion";
import { RichText } from "@/components/marketing/rich-text";
import { accentFor } from "@/lib/marketing/accent";
import {
  payRange,
  readableDate,
  workTypeLabel,
  type PublicRoleDetail,
} from "@/lib/marketing/careers";

/**
 * One advert as a stranger reads it, with the form (or the notice that it has
 * closed) beside it.
 *
 * Shared by the live careers page and by the signed-in preview, so that "what an
 * applicant sees" is one piece of markup and not a copy that drifts. The form is
 * handed in as `aside`: the live page gives it the real client, the preview a
 * client that sends nothing, and this component does not know the difference.
 *
 * The description is drawn from the API's cleaned HTML through `RichText`, never
 * as markup; an API that predates rich text sends only the plain words, which keep
 * their line breaks exactly as typed. The company's accent colour re-tints the
 * primary button inside `aside` and nothing else, and only after `accentFor` has
 * made it carry white text.
 */
export function RoleView({
  role,
  aside,
  motion = true,
  titleAs = "h1",
}: {
  role: PublicRoleDetail;
  aside: React.ReactNode;
  /** The scroll-reveal. Off inside the app, where a preview should simply be there. */
  motion?: boolean;
  /** `h2` where the page around it already has its one `h1`. */
  titleAs?: "h1" | "h2";
}) {
  const Title = titleAs;
  const pay = payRange(role);
  const accent = accentFor(role.branding?.accentColor);
  const Wrap = motion ? Reveal : Still;

  return (
    <section className="relative px-4 pb-28 pt-16 sm:pt-24">
      <div className="container-page">
        <CareersBrand company={role.company} branding={role.branding} />
      </div>
      <div className="container-page grid grid-cols-1 gap-14 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
        <Wrap>
          <div>
            <Title className="text-h1 text-slate">{role.title}</Title>
            <p className="mt-5 text-slate-muted">{role.summary}</p>

            <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-5 border-y border-sand-line py-5">
              {role.location && <Fact label="Where" value={role.location} />}
              <Fact
                label="Type of work"
                value={workTypeLabel(role.employmentType)}
              />
              {pay && <Fact label="Pay" value={pay} />}
              {role.closesOn && (
                <Fact
                  label="Last day to apply"
                  value={readableDate(role.closesOn)}
                />
              )}
              {role.postedOn && (
                <Fact label="Posted" value={readableDate(role.postedOn)} />
              )}
            </dl>

            <div className="mt-10">
              {role.descriptionHtml ? (
                <RichText html={role.descriptionHtml} />
              ) : (
                <div className="whitespace-pre-line leading-relaxed">
                  {role.description}
                </div>
              )}
            </div>
          </div>
        </Wrap>

        <Wrap delay={100}>
          <div
            data-testid="role-aside"
            className="lg:sticky lg:top-28"
            {...(accent
              ? {
                  style: {
                    "--color-accent": accent.button,
                    "--color-accent-hover": accent.buttonHover,
                  } as React.CSSProperties,
                }
              : {})}
          >
            {aside}
          </div>
        </Wrap>
      </div>
    </section>
  );
}

/** Stands where `Reveal` does when there is to be no motion. */
function Still({ children }: { children: React.ReactNode; delay?: number }) {
  return <div>{children}</div>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-body-sm text-slate-muted">{label}</dt>
      <dd className="tabular mt-0.5 font-medium text-slate">{value}</dd>
    </div>
  );
}

/** Where the form was, once an advert has closed. */
export function Closed({
  org,
  closedOn,
}: {
  org: string;
  closedOn: string | null;
}) {
  return (
    <div className="lg:border-l lg:border-sand-line lg:pl-14">
      <h2 className="text-h3 text-slate">Applications have closed</h2>
      <p className="mt-3">
        {closedOn
          ? `The last day to apply was ${closedOn}.`
          : "This role is no longer taking applications."}
      </p>
      <CareersLink
        href={`/careers/${org}`}
        look="solid"
        className="mt-6 self-start"
      >
        See what else is open
      </CareersLink>
    </div>
  );
}
