"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  Field,
  Input,
  LedgerSection,
  LoadState,
  Modal,
  Select,
} from "@/components/ui";
import { useOpened } from "@/components/payroll/use-opened";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type { ApiKbCategory, ApiKbCategoryFlat } from "@/lib/api/knowledge";
import type { useKbCategories } from "@/lib/store/knowledge";
import { RowMenu } from "../../people/attendance/page-menu";
import { indent } from "./article-form";

/**
 * The sections of the help centre. One can sit inside another, and nothing here
 * encourages it.
 *
 * Deleting is refused by the API while anything is filed inside, and the refusal
 * names the articles. It is shown as it came, in the dialog.
 */
export function SectionsPanel({
  sections,
}: {
  sections: ReturnType<typeof useKbCategories>;
}) {
  const form = useOpened<ApiKbCategoryFlat | "new">();
  const deleting = useOpened<ApiKbCategoryFlat>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const rows = flatten(sections.tree);

  async function remove() {
    if (!deleting.about) return;
    setBusy(true);
    setRefused(null);
    try {
      await sections.remove(deleting.about.id);
      deleting.close();
    } catch (caught) {
      setRefused(reasonOf(caught, "That did not work. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <LedgerSection
      title="Sections"
      action={
        sections.editable ? (
          <Button variant="outline" size="sm" onClick={() => form.show("new")}>
            Add a section
          </Button>
        ) : undefined
      }
    >
      <LoadState
        loading={sections.loading}
        error={sections.error}
        subject="the sections"
        onRetry={sections.reload}
        hasData={rows.length > 0}
        skeleton="list"
      >
        {rows.length === 0 ? (
          <p className="border-t border-line py-4 text-body-sm text-muted">
            None yet
          </p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {rows.map((section) => (
              <li
                key={section.id}
                className="flex min-h-12 items-center gap-4 py-2 text-body-sm"
                style={
                  section.depth > 0
                    ? { paddingLeft: section.depth * 20 }
                    : undefined
                }
              >
                <span className="min-w-0 flex-1 font-medium break-words text-ink">
                  {section.name}
                </span>
                <span className="tabular shrink-0 text-muted">
                  {section.articles === 0
                    ? "Empty"
                    : section.articles === 1
                      ? "1 article"
                      : `${String(section.articles)} articles`}
                </span>
                {sections.editable && (
                  <RowMenu
                    label={`More for ${section.name}`}
                    items={[
                      {
                        label: "Rename or move",
                        onSelect: () => form.show(section),
                      },
                      {
                        label: "Delete",
                        tone: "danger",
                        onSelect: () => {
                          setRefused(null);
                          deleting.show(section);
                        },
                      },
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </LoadState>

      {form.about && (
        <SectionForm
          key={form.key}
          open={form.open}
          section={form.about === "new" ? null : form.about}
          options={sections.flat}
          onClose={form.close}
          onSubmit={async (name, parentId) => {
            if (form.about === "new")
              await sections.create({
                name,
                ...(parentId ? { parentId } : {}),
              });
            else if (form.about)
              await sections.update(form.about.id, {
                name,
                parentId: parentId === "" ? null : parentId,
              });
            form.close();
          }}
        />
      )}

      <ConfirmDialog
        open={deleting.open}
        onClose={deleting.close}
        title={`Delete the section ${deleting.about?.name ?? ""}?`}
        confirmLabel="Delete section"
        tone="danger"
        loading={busy}
        notice={refused}
        body="It has to be empty first, so move its articles somewhere else. The articles themselves are never deleted."
        onConfirm={() => void remove()}
      />
    </LedgerSection>
  );
}

/** Depth-first, so the rendered order matches the indent. */
function flatten(nodes: ApiKbCategory[]): ApiKbCategoryFlat[] {
  const out: ApiKbCategoryFlat[] = [];
  const walk = (list: ApiKbCategory[]) => {
    for (const node of list) {
      const { children, ...rest } = node;
      out.push(rest);
      walk(children);
    }
  };
  walk(nodes);
  return out;
}

/** Add a section, or rename and move one. A new `key` each time it opens. */
function SectionForm({
  section,
  options,
  open,
  onClose,
  onSubmit,
}: {
  section: ApiKbCategoryFlat | null;
  options: ApiKbCategoryFlat[];
  open: boolean;
  onClose: () => void;
  /** Rejects with the reason it was refused. */
  onSubmit: (name: string, parentId: string) => Promise<void>;
}) {
  const [name, setName] = useState(section?.name ?? "");
  const [parentId, setParentId] = useState(section?.parentId ?? "");
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const others = options.filter((option) => option.id !== section?.id);

  async function submit() {
    setSaving(true);
    setRefused(null);
    try {
      await onSubmit(name.trim(), parentId);
    } catch (caught) {
      setRefused(reasonOf(caught));
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={section ? section.name : "Add a section"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={saving}
            disabled={name.trim().length < 2}
            onClick={() => void submit()}
          >
            {section ? "Save" : "Add section"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Name">
          <Input
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            placeholder="Getting paid"
            maxLength={80}
          />
        </Field>
        {others.length > 0 && (
          <Field optional label="Inside">
            <Select
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
            >
              <option value="">No other section</option>
              {others.map((option) => (
                <option key={option.id} value={option.id}>
                  {indent(option.depth)}
                  {option.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Refusal>{refused}</Refusal>
      </div>
    </Modal>
  );
}
