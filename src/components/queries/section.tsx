import { AttentionMark } from "@/components/ui/attention-mark";
import { InfoTooltip } from "@/components/ui/field";

/**
 * One titled part of the query page: a heading and its content between hairlines, never a box.
 *
 * `info` is the sentence that is worth having and not worth reading on every visit; it sits behind
 * a small icon beside the title. `action` is a quiet button that belongs to this section only.
 */
export function QuerySection({
  title,
  description,
  info,
  mark,
  action,
  id,
  ref,
  children,
}: {
  title: string;
  /** One line. */
  description?: string | undefined;
  info?: string;
  /** Something about the whole section worth a look, behind an ochre mark beside the title. */
  mark?: string | null;
  action?: React.ReactNode;
  /** A name for an address to land on. */
  id?: string;
  ref?: React.Ref<HTMLElement>;
  children?: React.ReactNode;
}) {
  return (
    <section
      id={id}
      ref={ref}
      className="flex min-w-0 scroll-mt-20 flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-body-md font-semibold text-ink">
            {title}
            <AttentionMark text={mark} />
            {info && <InfoTooltip text={info} label={`More about ${title}`} />}
          </h2>
          {description && (
            <p className="mt-0.5 text-body-sm text-muted">{description}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}
