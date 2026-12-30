"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ImportSurface } from "@/lib/imports/surface";
import { EarlierImports } from "./earlier-imports";

const list = (names: readonly string[]): string =>
  names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}`;

/**
 * The start: a template, and a place for the file.
 *
 * Two lines in the order they are done. What each row must have is one sentence, read off the
 * dictionary; the template says the rest, on its own guide sheet, where it is being filled in.
 *
 * `FileField` from the design system is not used here: it hands over an encoded attachment, and this
 * needs the file. The whole page takes a dropped one, because a target that has to be hit is worse than
 * a button.
 */
export function ChooseFile({
  surface,
  control,
  templateReady,
  onTemplate,
  onFile,
  onResume,
  reading,
  returned = false,
  error,
}: {
  surface: ImportSurface;
  /** What the file cannot say, such as the year of a list of holidays. */
  control?: React.ReactNode;
  /** False while the company's own lists for the template are still arriving. */
  templateReady: boolean;
  onTemplate: () => void;
  onFile: (file: File) => void;
  /** Picks an earlier import up again. False when its rows are gone. */
  onResume: (batchId: string) => Promise<boolean>;
  reading: boolean;
  /** Came back here from a later step, whose button is gone, so focus is put on this one's. */
  returned?: boolean;
  error: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (returned) button.current?.focus();
  }, [returned]);
  const [dragging, setDragging] = useState(false);
  const { dictionary } = surface;
  const required = dictionary.columns
    .filter((spec) => spec.required)
    .map((spec) => spec.column);
  const choose = () => input.current?.click();

  return (
    <div className="flex flex-col gap-12">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          /* Fires on the way into every child as well. */
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const dropped = event.dataTransfer.files?.[0];
          if (dropped) onFile(dropped);
        }}
        className={cn(
          "max-w-[44rem] rounded-lg outline-2 outline-offset-8 transition-colors",
          dragging
            ? "bg-accent-soft outline-dashed outline-accent"
            : "outline-transparent",
        )}
      >
        {control && <div className="mb-8">{control}</div>}

        <ol className="border-t border-line">
          <StartLine
            n={1}
            title="Fill in the template"
            line="Or use the file you already keep, whatever its headings."
          >
            <Button
              variant="secondary"
              loading={!templateReady}
              onClick={onTemplate}
            >
              <Download aria-hidden="true" className="size-4" />
              Download the template
            </Button>
          </StartLine>
          <StartLine
            n={2}
            title="Bring it back"
            line="Excel or CSV. You see what it will do before anything is saved."
          >
            <Button
              ref={button}
              variant="accent"
              loading={reading}
              onClick={choose}
            >
              Choose a file
            </Button>
          </StartLine>
        </ol>
        <input
          ref={input}
          type="file"
          aria-label="Choose a file"
          tabIndex={-1}
          accept=".csv,.xlsx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0];
            /* Cleared so choosing the same file again still fires. */
            event.currentTarget.value = "";
            if (chosen) onFile(chosen);
          }}
        />
        {error ? (
          <p role="alert" className="mt-4 text-body-sm text-ink">
            {error}
          </p>
        ) : (
          required.length > 0 && (
            <p className="mt-4 text-body-sm text-muted">
              Every row needs {list(required)}. The rest can wait.
            </p>
          )
        )}
      </div>

      <EarlierImports
        kind={dictionary.kind}
        onResume={onResume}
        onChooseFile={choose}
      />
    </div>
  );
}

function StartLine({
  n,
  title,
  line,
  children,
}: {
  n: number;
  title: string;
  line: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-x-6 gap-y-3 border-b border-line py-5 sm:flex-row sm:items-center">
      <span
        aria-hidden="true"
        className="hidden w-4 shrink-0 text-body-md font-semibold tabular-nums text-faint sm:block"
      >
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-body-md font-semibold text-ink">{title}</h2>
        <p className="text-body-sm text-muted">{line}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </li>
  );
}
