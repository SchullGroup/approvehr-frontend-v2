"use client";

import { useState } from "react";
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { Refusal, reasonOf } from "@/components/settings/setting-rows";
import type {
  ApiKbArticleDetail,
  ApiKbCategoryFlat,
} from "@/lib/api/knowledge";
import { useKbArticle } from "@/lib/store/knowledge";

type NewArticle = {
  title: string;
  body: string;
  categoryId?: string;
  publish: boolean;
};
type ArticleChange = {
  title: string;
  body: string;
  slug?: string;
  categoryId: string | null;
};
type OnSave = (id: string, body: ArticleChange) => Promise<void>;

/**
 * Edit one article.
 *
 * A list row carries an excerpt, and an editor filled with an excerpt would cut
 * the article short on the next save. So the whole article is read first, and
 * the form is not there until it has arrived.
 */
export function EditArticle({
  id,
  sections,
  open,
  onClose,
  onSave,
}: {
  id: string;
  sections: ApiKbCategoryFlat[];
  open: boolean;
  onClose: () => void;
  onSave: OnSave;
}) {
  const { article, error } = useKbArticle(id);
  return (
    <ArticleForm
      open={open}
      article={article}
      unread={error && reasonOf(error, "This article did not load. Try again.")}
      sections={sections}
      onClose={onClose}
      onSave={onSave}
    />
  );
}

/**
 * Write an article, or fix one.
 *
 * A new one can be kept as a draft or published, because both are real
 * intentions. An edit saves; publishing a draft is on its row, where its state
 * is.
 *
 * A new article gets its link from its title. The link can be changed on an
 * existing one, with the warning that it is already in somebody's bookmarks.
 * Changing the title never touches it.
 */
export function ArticleForm({
  open,
  article,
  unread = null,
  sections,
  suggestedTitle = "",
  onClose,
  onCreate,
  onSave,
}: {
  open: boolean;
  /** Null to write a new one, and while the one being edited is read. */
  article: ApiKbArticleDetail | null;
  /** Why the one being edited could not be read. */
  unread?: string | null;
  sections: ApiKbCategoryFlat[];
  /** A search that found nothing becomes the title of the article that answers it. */
  suggestedTitle?: string;
  onClose: () => void;
  onCreate?: (body: NewArticle) => Promise<void>;
  onSave?: OnSave;
}) {
  const editing = onSave !== undefined;
  const [title, setTitle] = useState(suggestedTitle);
  const [body, setBody] = useState("");
  const [slug, setSlug] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [saving, setSaving] = useState<"draft" | "save" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  /* Filled once, when the article arrives. It is read again whenever somebody
     comes back to the window, and that must not undo what they have typed. */
  const [filled, setFilled] = useState(false);
  if (article && !filled) {
    setFilled(true);
    setTitle(article.title);
    setBody(article.body);
    setSlug(article.slug);
    setCategoryId(article.categoryId ?? "");
  }
  const ready = !editing || filled;

  const valid = title.trim().length >= 3 && body.trim().length > 0;

  const run = async (which: "draft" | "save", action: () => Promise<void>) => {
    setRefused(null);
    setSaving(which);
    try {
      await action();
    } catch (caught) {
      setRefused(
        reasonOf(
          caught,
          caught instanceof Error
            ? caught.message
            : "That did not save. Try again.",
        ),
      );
      setSaving(null);
    }
  };

  const create = (publish: boolean) =>
    void run(publish ? "save" : "draft", async () => {
      await onCreate?.({
        title: title.trim(),
        body: body.trim(),
        ...(categoryId ? { categoryId } : {}),
        publish,
      });
    });

  const update = () =>
    void run("save", async () => {
      if (!article) return;
      await onSave?.(article.id, {
        title: title.trim(),
        body: body.trim(),
        ...(slug.trim() && slug.trim() !== article.slug
          ? { slug: slug.trim() }
          : {}),
        categoryId: categoryId === "" ? null : categoryId,
      });
    });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? "Edit article" : "Write an article"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {!editing && (
            <Button
              variant="outline"
              loading={saving === "draft"}
              disabled={!valid || saving !== null}
              onClick={() => create(false)}
            >
              Save as draft
            </Button>
          )}
          <Button
            variant="accent"
            loading={saving === "save"}
            disabled={!valid || saving !== null}
            onClick={() => (editing ? update() : create(true))}
          >
            {editing ? "Save" : "Publish now"}
          </Button>
        </>
      }
    >
      {!ready ? (
        unread ? (
          <Refusal>{unread}</Refusal>
        ) : (
          <Skeleton className="h-96 w-full" />
        )
      ) : (
        <div className="flex flex-col gap-5">
          <Field
            label="Title"
            help="What somebody would type into the search box."
          >
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="How to read your payslip"
              maxLength={160}
            />
          </Field>
          <Field
            label="The answer"
            help="Text only. A file cannot be attached, so write the steps out."
          >
            <Textarea
              rows={10}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </Field>
          <Field optional label="Section">
            <Select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">No section</option>
              {sections.map((section) => (
                <option key={section.id} value={section.id}>
                  {indent(section.depth)}
                  {section.name}
                </option>
              ))}
            </Select>
          </Field>
          {article && (
            <Field
              label="Link"
              help="People may already have shared this link. Changing it breaks theirs."
            >
              <Input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                placeholder={article.slug}
              />
            </Field>
          )}
          <Refusal>{refused}</Refusal>
        </div>
      )}
    </Modal>
  );
}

/** A section inside another, in a list that cannot be indented any other way. */
export const indent = (depth: number): string => "\u2003".repeat(depth);
