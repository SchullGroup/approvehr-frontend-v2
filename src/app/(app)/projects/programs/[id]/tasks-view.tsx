"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SegmentedControl } from "@/components/ui";
import { useProgram } from "@/components/projects/program-context";
import { WorkTasks } from "@/components/projects/work-list";
import { WorkBoardView } from "./board-view";

type Layout = "list" | "board";

/**
 * A program's tasks, across all of its projects, as a list or as a board. The
 * same list the Master view's All tasks is, scoped to this program (or to the
 * projects in none, for the Unassigned bucket). The filters are in the address,
 * so they carry across when the layout changes.
 */
export function TasksView() {
  const { program, unassigned } = useProgram();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  /* `?view=board` is what the Board tab used to link to. */
  const layout: Layout =
    params.get("layout") === "board" || params.get("view") === "board"
      ? "board"
      : "list";

  function choose(next: Layout) {
    const qs = new URLSearchParams(params.toString());
    qs.delete("layout");
    if (qs.get("view") === "board") qs.set("view", "tasks");
    if (next === "board") qs.set("layout", "board");
    const text = qs.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  }

  return (
    <div className="space-y-4">
      <SegmentedControl<Layout>
        label="Show tasks as"
        value={layout}
        onChange={choose}
        options={[
          { value: "list", label: "List" },
          { value: "board", label: "Board" },
        ]}
      />
      {layout === "board" ? (
        <WorkBoardView />
      ) : (
        <WorkTasks
          scope={unassigned ? { unassigned: true } : { programId: program.id }}
          showProgram={false}
        />
      )}
    </div>
  );
}
