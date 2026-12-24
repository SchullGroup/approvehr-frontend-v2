"use client";

import { Tag, TagField } from "@/components/hiring/screening/tag-field";
import { placesFromText } from "@/lib/hiring/screening/criteria";

/**
 * The places that count: cities, states or countries, a chip each. Typed like the
 * skills, but plain: a place has no other spellings to manage.
 */
export function PlaceInput({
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
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <TagField
      label={label}
      help={help}
      error={error}
      placeholder={placeholder}
      onCommit={(text) => {
        const next = placesFromText(text, value);
        if (next.length !== value.length) onChange(next);
      }}
    >
      {value.map((place) => (
        <Tag
          key={place}
          name={place}
          onRemove={() => onChange(value.filter((other) => other !== place))}
        />
      ))}
    </TagField>
  );
}
