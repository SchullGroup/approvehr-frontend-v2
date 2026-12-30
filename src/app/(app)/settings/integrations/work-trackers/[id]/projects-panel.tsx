"use client";

import { useState } from "react";
import { Button, Checkbox, LoadState } from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import {
  workTrackersApi,
  type ApiWorkTrackerConnectionDetail,
} from "@/lib/api/work-trackers";
import { useRemoteProjects } from "@/lib/store/work-trackers";
import { TERMS } from "./terms";

/** What is read. The list is asked of the tool itself, so it needs a live connection. */
export function ProjectsPanel({
  connection,
  onSaved,
}: {
  connection: ApiWorkTrackerConnectionDetail;
  onSaved: () => void;
}) {
  const remote = useRemoteProjects(
    connection.id,
    connection.status === "ACTIVE",
  );
  const [chosen, setChosen] = useState<string[]>(connection.selectedProjects);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const { units } = TERMS[connection.provider];

  const dirty =
    chosen.length !== connection.selectedProjects.length ||
    chosen.some((key) => !connection.selectedProjects.includes(key));

  async function save() {
    setBusy(true);
    setRefused(null);
    try {
      await workTrackersApi.setProjects(connection.id, chosen);
      onSaved();
    } catch (caught) {
      setRefused(reasonOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {connection.status === "ACTIVE" && (
        <p className="text-body-sm text-muted">
          Only the {units.toLowerCase()} you tick are read. A new one brings in
          its last 90 days.
        </p>
      )}
      <LoadState
        loading={remote.loading}
        error={remote.error}
        subject={`the tool's ${units.toLowerCase()}`}
        onRetry={remote.reload}
        hasData={remote.projects.length > 0}
        skeleton="list"
      >
        {remote.projects.length === 0 && !remote.error ? (
          <p className="text-body-sm text-muted">
            {connection.status === "ACTIVE"
              ? `The account that connected it cannot see any ${units.toLowerCase()}.`
              : `The ${units.toLowerCase()} cannot be listed until it is connected again.`}
          </p>
        ) : (
          <div className="grid gap-x-8 border-t border-line sm:grid-cols-2">
            {remote.projects.map((project) => (
              <div key={project.key} className="border-b border-line py-3">
                <Checkbox
                  label={project.name}
                  description={project.key}
                  checked={chosen.includes(project.key)}
                  onChange={(event) => {
                    const on = event.target.checked;
                    setChosen((was) =>
                      on
                        ? [...was, project.key]
                        : was.filter((key) => key !== project.key),
                    );
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </LoadState>
      {dirty && (
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="accent" loading={busy} onClick={() => void save()}>
            Save
          </Button>
          <Button
            variant="ghost"
            onClick={() => setChosen(connection.selectedProjects)}
          >
            Undo
          </Button>
          <Refusal>{refused}</Refusal>
        </div>
      )}
    </div>
  );
}
