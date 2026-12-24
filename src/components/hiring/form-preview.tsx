"use client";

import { useMemo } from "react";
import { ApplyForm } from "@/components/marketing/apply/apply-form";
import { previewClient } from "@/lib/marketing/apply-client";
import type { FormDefinition } from "@/lib/marketing/apply-form";

/**
 * The form as an applicant sees it, drawn by the applicant's own component.
 *
 * Not a lookalike. It is `ApplyForm`, given the form being edited and a client
 * that sends nothing, so whatever the builder changes (a kind of question, a word
 * limit, a required flag, a message) changes here for the same reason it changes on
 * the public page: there is one piece of code.
 *
 * It sits on white whatever the app's theme, because the applicant's page is always
 * light and its own colours are chosen for that.
 */
export function FormPreview({
  definition,
  company,
  roleTitle,
  filesAvailable,
}: {
  definition: FormDefinition;
  company: string;
  roleTitle: string;
  /** Whether the public form can take a file at all. */
  filesAvailable: boolean;
}) {
  const client = useMemo(
    () => previewClient("preview", { company, postingTitle: roleTitle }),
    [company, roleTitle],
  );
  return (
    <div
      data-testid="form-preview"
      className="rounded-lg border border-line bg-white p-5 text-slate-soft sm:p-7"
    >
      <ApplyForm
        embedded
        client={client}
        form={definition}
        roleTitle={roleTitle || "This role"}
        company={company}
        uploadsEnabled={filesAvailable}
      />
    </div>
  );
}
