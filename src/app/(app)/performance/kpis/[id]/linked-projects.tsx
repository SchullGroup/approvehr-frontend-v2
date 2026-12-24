"use client";

import { useState } from "react";
import {
  Button,
  Input,
  Modal,
  ProgressMeter,
  Radio,
  RowActions,
  TextLink,
} from "@/components/ui";
import type { ApiGoal } from "@/lib/api/performance";
import { projectsApi } from "@/lib/api/projects";
import { actionMessage } from "@/lib/use-action";
import type { LinkedProject } from "./board-tasks";

/** How many projects before the dialog needs a search box. */
const SEARCH_FROM = 8;

/** The projects linked whole: how much of each is done, and the way to let one go. */
export function LinkedProjects({
  projects,
  onChanged,
}: {
  projects: readonly LinkedProject[];
  onChanged: () => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  if (projects.length === 0) return null;
  const unlink = async (id: string) => {
    setRefused(null);
    try {
      await projectsApi.update(id, { goalId: null });
      onChanged();
    } catch (caught) {
      setRefused(actionMessage(caught, "the link"));
    }
  };
  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {projects.map((project) => (
          <li key={project.id} className="flex items-center gap-4 py-3">
            <div className="min-w-0 flex-1">
              <TextLink
                href={`/projects/${project.id}`}
                className="font-medium"
              >
                {project.name}
              </TextLink>
              {project.of !== null && project.done !== null && (
                <p className="tabular mt-0.5 text-meta text-muted">
                  {project.of === 0
                    ? "No tasks yet"
                    : `${String(project.done)} of ${String(project.of)} tasks done`}
                </p>
              )}
            </div>
            {project.of !== null && project.of > 0 && project.done !== null && (
              <span aria-hidden="true" className="hidden w-32 sm:block">
                <ProgressMeter
                  size="sm"
                  value={project.done}
                  max={project.of}
                />
              </span>
            )}
            {project.mayLink && (
              <RowActions
                label={`More for ${project.name}`}
                items={[
                  {
                    label: "Remove the link",
                    onSelect: () => void unlink(project.id),
                  },
                ]}
              />
            )}
          </li>
        ))}
      </ul>
      {refused && (
        <p role="alert" className="mt-3 text-body-sm text-ink">
          {refused}
        </p>
      )}
    </>
  );
}

/** Pick the project whose work counts towards this objective. */
export function LinkProjectDialog(props: {
  open: boolean;
  goal: ApiGoal;
  projects: readonly LinkedProject[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [seen, setSeen] = useState({ open: props.open, session: 0 });
  if (props.open !== seen.open) {
    setSeen({
      open: props.open,
      session: props.open ? seen.session + 1 : seen.session,
    });
  }
  return <LinkForm key={seen.session} {...props} />;
}

function LinkForm({
  open,
  goal,
  projects,
  onClose,
  onDone,
}: React.ComponentProps<typeof LinkProjectDialog>) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const wanted = query.trim().toLowerCase();
  const found = projects.filter((one) =>
    one.name.toLowerCase().includes(wanted),
  );
  const submit = async () => {
    if (chosen === null) return;
    setBusy(true);
    setRefused(null);
    try {
      await projectsApi.update(chosen, { goalId: goal.id });
      onDone();
      onClose();
    } catch (caught) {
      setRefused(actionMessage(caught, "the link"));
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Link a project"
      description={goal.title}
      size="md"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="accent"
            loading={busy}
            disabled={chosen === null}
            onClick={() => void submit()}
          >
            Link project
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {projects.length >= SEARCH_FROM && (
          <Input
            type="search"
            aria-label="Find a project"
            placeholder="Find a project"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
        {found.length === 0 ? (
          <p className="text-body-sm text-muted">No project matches that.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-line overflow-y-auto border-y border-line">
            {found.map((project) => (
              <li key={project.id} className="py-2.5">
                <Radio
                  name="project"
                  checked={chosen === project.id}
                  onChange={() => setChosen(project.id)}
                  label={project.name}
                  {...(project.goalId
                    ? { description: "On another objective now" }
                    : {})}
                />
              </li>
            ))}
          </ul>
        )}
        {refused && (
          <p role="alert" className="text-body-sm text-ink">
            {refused}
          </p>
        )}
      </div>
    </Modal>
  );
}
