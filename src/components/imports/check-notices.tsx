import type { ImportCheckNotice } from "@/lib/imports/surface";
import { LineButton } from "./parts";

/**
 * What a surface wants said about the whole file, as lines of the summary.
 *
 * Written out in full and never a gate: nothing here changes whether the button below it works. A surface
 * with nothing to say passes nothing and this renders nothing.
 */
export function CheckNotices({
  notices,
  onOpen,
}: {
  notices: readonly ImportCheckNotice[];
  /** Opens the rows a notice is about. Null when there are none to open. */
  onOpen?: (notice: ImportCheckNotice) => (() => void) | null;
}) {
  return (
    <>
      {notices.map((notice) => {
        const open = onOpen?.(notice) ?? null;
        return (
          <li
            key={notice.title}
            className="flex items-start justify-between gap-6 border-b border-line py-3 text-body-sm"
          >
            <div className="min-w-0">
              <p className="text-ink">{notice.title}</p>
              <p className="text-muted">{notice.body}</p>
            </div>
            {open && <LineButton onClick={open}>Fix</LineButton>}
          </li>
        );
      })}
    </>
  );
}
