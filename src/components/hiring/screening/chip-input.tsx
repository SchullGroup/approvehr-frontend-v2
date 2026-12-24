"use client";

import { useId, useState } from "react";
import { Button, Field, Input, Modal, Select } from "@/components/ui";
import { Tag, TagField } from "@/components/hiring/screening/tag-field";
import {
  LIMITS,
  aliasesFromText,
  chipsFromText,
  sameWord,
  tidy,
} from "@/lib/hiring/screening/criteria";
import type { Keyword } from "@/lib/hiring/screening/model";

/**
 * Skills as chips, each with the other ways a CV might write it.
 *
 * "Node.js", "NodeJS" and "Node" are one skill. Pressing a chip opens its name, its
 * other spellings and how much it counts: the score looks for any of the spellings,
 * and the reasons say which one it found. A word already in the list is left out, so
 * pasting a list twice adds it once.
 */
export function ChipInput({
  label,
  help,
  error,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  help?: string;
  error?: string | undefined;
  placeholder?: string;
  value: Keyword[];
  onChange: (next: Keyword[]) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const open = value.find((chip) => chip.id === editing) ?? null;

  return (
    <>
      <TagField
        label={label}
        help={help}
        error={error}
        placeholder={placeholder}
        onCommit={(text) => {
          const fresh = chipsFromText(text, value);
          if (fresh.length > 0)
            onChange([...value, ...fresh].slice(0, LIMITS.keywords + 5));
        }}
      >
        {value.map((chip) => (
          <Tag
            key={chip.id}
            name={chip.label}
            detail={chip.weight > 1 ? `×${String(chip.weight)}` : null}
            onOpen={() => setEditing(chip.id)}
            onRemove={() =>
              onChange(value.filter((other) => other.id !== chip.id))
            }
          />
        ))}
      </TagField>

      {open && (
        <SkillDialog
          key={open.id}
          chip={open}
          taken={value.filter((other) => other.id !== open.id)}
          onDone={(next) => {
            onChange(value.map((chip) => (chip.id === open.id ? next : chip)));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

const TIMES = ["Normal", "2 times", "3 times", "4 times", "5 times"];

function SkillDialog({
  chip,
  taken,
  onDone,
  onClose,
}: {
  chip: Keyword;
  taken: Keyword[];
  onDone: (next: Keyword) => void;
  onClose: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(chip.label);
  const [aliases, setAliases] = useState(chip.aliases.join(", "));
  const [weight, setWeight] = useState(chip.weight);
  const [pressed, setPressed] = useState(false);

  const label = tidy(name).slice(0, LIMITS.label);
  const problem =
    label === ""
      ? "A skill needs a name."
      : taken.some((other) => sameWord(other.label, label))
        ? `"${label}" is already in this list.`
        : undefined;

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Edit skill"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" type="submit" form={formId}>
            Done
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          setPressed(true);
          if (problem) return;
          onDone({
            ...chip,
            label,
            aliases: aliasesFromText(aliases, label),
            weight,
          });
        }}
      >
        <Field
          label="Skill"
          required
          {...(pressed && problem ? { error: problem } : {})}
        >
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field
          label="Other ways it is written"
          help="Separate them with commas. Any of them counts as this skill."
        >
          <Input
            value={aliases}
            placeholder="NodeJS, Node"
            onChange={(event) => setAliases(event.target.value)}
          />
        </Field>
        <Field
          label="How much it counts"
          help="Against the others in its list."
        >
          <Select
            value={String(weight)}
            onChange={(event) => setWeight(Number(event.target.value))}
          >
            {TIMES.map((words, index) => (
              <option key={words} value={index + 1}>
                {words}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </Modal>
  );
}
