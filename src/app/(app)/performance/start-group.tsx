"use client";

import { Checkbox } from "@/components/ui";
import {
  GROUP_COMBINES,
  MANAGERS_ONLY_HELP,
  toggled,
} from "@/lib/performance/period-group";
import { useJobRoles } from "@/lib/store/job-roles";
import { useTeams } from "@/lib/store/teams";

/**
 * The rest of "who is this period for", under the departments in the Start dialog: only the people
 * who lead others, chosen job roles, chosen teams.
 *
 * A component of its own, mounted only while somebody is choosing, because it reads the job role
 * catalogue and the teams: the dialog is on every page that has the button and must not ask for
 * either until the person gets to this step.
 *
 * A list with nothing in it (a company with no job roles, or no teams) draws nothing, rather than a
 * heading over an empty box.
 */
export function StartGroupChoices({
  managersOnly,
  jobRoleIds,
  teamIds,
  onManagersOnly,
  onJobRoles,
  onTeams,
}: {
  managersOnly: boolean;
  jobRoleIds: readonly string[];
  teamIds: readonly string[];
  onManagersOnly: (next: boolean) => void;
  onJobRoles: (next: string[]) => void;
  onTeams: (next: string[]) => void;
}) {
  const roles = useJobRoles();
  const teams = useTeams();
  const liveRoles = roles.roles.filter((one) => !one.archived);
  const liveTeams = teams.teams.filter((one) => !one.archived);
  return (
    <div className="flex flex-col gap-4">
      <Checkbox
        label="Only people who lead others"
        description={MANAGERS_ONLY_HELP}
        checked={managersOnly}
        onChange={(event) => onManagersOnly(event.target.checked)}
      />
      {liveRoles.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body-sm font-medium text-ink">
            Only these job roles
          </legend>
          {liveRoles.map((one) => (
            <Checkbox
              key={one.id}
              label={one.title}
              checked={jobRoleIds.includes(one.id)}
              onChange={(event) =>
                onJobRoles(toggled(jobRoleIds, one.id, event.target.checked))
              }
            />
          ))}
        </fieldset>
      )}
      {liveTeams.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body-sm font-medium text-ink">
            Only these teams
          </legend>
          {liveTeams.map((one) => (
            <Checkbox
              key={one.id}
              label={one.name}
              checked={teamIds.includes(one.id)}
              onChange={(event) =>
                onTeams(toggled(teamIds, one.id, event.target.checked))
              }
            />
          ))}
        </fieldset>
      )}
      <p className="text-body-sm text-muted">{GROUP_COMBINES}</p>
    </div>
  );
}
