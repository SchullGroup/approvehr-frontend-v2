import { AttentionMark } from "@/components/ui/attention-mark";
import { InfoTooltip } from "@/components/ui/field";

/**
 * One titled part of a tab on the query page. A tab holds a few of these, so they are a heading
 * and its content, not a card each: the tab is the box.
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
  description?: string;
  info?: string;
  /** Something about the whole section worth a look, behind an ochre mark beside the title. */
  mark?: string | null;
  action?: React.ReactNode;
  /** A name for an address to land on. It goes on the section itself, never on a wrapper: the rule
      between two parts of a tab is drawn from one `section` to the next. */
  id?: string;
  ref?: React.Ref<HTMLElement>;
  children?: React.ReactNode;
}) {
  return (
    <section id={id} ref={ref} className="flex scroll-mt-20 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-body-sm font-semibold text-ink">
            {title}
            <AttentionMark text={mark} />
            {info && <InfoTooltip text={info} label={`More about ${title}`} />}
          </h3>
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
