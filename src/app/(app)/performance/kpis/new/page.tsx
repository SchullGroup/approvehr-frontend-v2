import type { Metadata } from "next";
import { safeBack } from "@/lib/performance/objective-wizard";
import { AddObjectives } from "./add-objectives";
import { ChangeObjective } from "./change-objective";

export const metadata: Metadata = {
  title: "Add objectives",
  description:
    "Write one objective or several, say whose they are and what they count in, then send them to be agreed.",
};

const one = (value: string | string[] | undefined): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/**
 * Adding objectives, on its own page rather than in a dialog (owner request, 24
 * Nov 2026). `?parent=<id>` starts them under an objective; `?department=` and
 * `?period=` fill in who and when; `?edit=<id>` opens one that was declined, to
 * change and send again; `?back=` is the Objectives address to return to, and is
 * ignored unless it is one.
 */
export default async function NewObjectivePage({
  searchParams,
}: {
  searchParams: Promise<{
    parent?: string | string[];
    edit?: string | string[];
    period?: string | string[];
    back?: string | string[];
    department?: string | string[];
  }>;
}) {
  const { parent, edit, period, back, department } = await searchParams;
  const editing = one(edit);
  const to = safeBack(one(back));
  return editing ? (
    <ChangeObjective key={editing} id={editing} back={to} />
  ) : (
    <AddObjectives
      parent={one(parent)}
      period={one(period)}
      back={to}
      department={one(department)}
    />
  );
}
