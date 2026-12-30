"use client";

import { useState } from "react";
import { Avatar, Button, Modal, Select } from "@/components/ui";
import { ApiError } from "@/lib/api/client";

type Person = { id: string; name: string; jobTitle: string };

/**
 * The people in no department, one line each, with the department beside them.
 * Choosing one saves it and the person leaves the list, so the way out of the
 * problem is the thing that shows it.
 */
export function UnassignedDialog({
  open,
  onClose,
  people,
  departments,
  onAssign,
}: {
  open: boolean;
  onClose: () => void;
  people: readonly Person[];
  departments: readonly { id: string; name: string; depth: number }[];
  onAssign: (person: Person, departmentId: string) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(
    null,
  );
  /* What was chosen here, so somebody does not vanish under the pointer. */
  const [placed, setPlaced] = useState<
    Record<string, { person: Person; name: string }>
  >({});
  const waiting = people.filter((person) => !placed[person.id]);
  const rows = [
    ...waiting.map((person) => ({ person, name: null })),
    ...Object.values(placed),
  ].sort((a, b) => a.person.name.localeCompare(b.person.name));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        waiting.length === 0
          ? "Everybody has a department"
          : waiting.length === 1
            ? "1 person has no department"
            : `${waiting.length} people have no department`
      }
      footer={
        <div className="flex justify-end">
          <Button
            variant={waiting.length === 0 ? "accent" : "secondary"}
            onClick={onClose}
          >
            Done
          </Button>
        </div>
      }
    >
      <ul className="flex flex-col divide-y divide-line">
        {rows.map(({ person, name }) => (
          <li key={person.id} className="flex flex-col gap-2 py-3 first:pt-0">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={person.name} employeeId={person.id} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-medium text-ink">
                  {person.name}
                </span>
                <span className="block text-meta text-muted">
                  {person.jobTitle}
                </span>
              </span>
              {name ? (
                <span className="text-body-sm text-muted">{name}</span>
              ) : (
                <Select
                  className="w-full sm:w-52"
                  aria-label={`Department for ${person.name}`}
                  value=""
                  disabled={busy === person.id}
                  onChange={(event) => {
                    const unit = departments.find(
                      (one) => one.id === event.target.value,
                    );
                    if (!unit) return;
                    setBusy(person.id);
                    setRefused(null);
                    onAssign(person, unit.id)
                      .then(() =>
                        setPlaced((now) => ({
                          ...now,
                          [person.id]: { person, name: unit.name },
                        })),
                      )
                      .catch((error: unknown) =>
                        setRefused({
                          id: person.id,
                          text:
                            error instanceof ApiError
                              ? error.message
                              : "That did not save. Try again.",
                        }),
                      )
                      .finally(() => setBusy(null));
                  }}
                >
                  <option value="">Choose a department</option>
                  {departments.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {"  ".repeat(unit.depth)}
                      {unit.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>
            {refused?.id === person.id && (
              <p role="alert" className="text-body-sm text-ink">
                {refused.text}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
