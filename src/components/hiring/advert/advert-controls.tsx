"use client";

import { useState } from "react";
import { ConfirmDialog, Modal, useToast } from "@/components/ui";
import { PublishAdvertDialog } from "@/components/hiring/publish-advert-dialog";
import { ShareLinks } from "@/components/hiring/share-links";
import type { ApiPosting } from "@/lib/api/careers";
import type { usePostings } from "@/lib/store/careers";
import { useShareLinks } from "@/lib/store/careers-form";
import { actionMessage } from "@/lib/use-action";
import {
  PostingEditor,
  type AdvertSeed,
} from "@/app/(app)/hiring/postings/posting-editor";

/**
 * Everything that is done to one advert, in one place: write it, publish it, share
 * it, take it down. The job page's own button and the Advert tab both open these,
 * so there is one publish dialog and one set of words.
 */
export type AdvertControls = {
  write: () => void;
  publish: () => void;
  share: () => void;
  takeDown: () => void;
  /** Rendered once by whoever holds the controls. */
  dialogs: React.ReactNode;
};

type Open = "write" | "publish" | "share" | "takeDown" | null;

export function useAdvertControls({
  posting,
  store,
  seed,
  onChanged,
}: {
  posting: ApiPosting | null;
  store: ReturnType<typeof usePostings>;
  /** What a first advert starts from: the job's own title, place and pay. */
  seed?: AdvertSeed;
  onChanged?: () => void;
}): AdvertControls {
  const toast = useToast();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const close = () => setOpen(null);

  async function act(work: () => Promise<unknown>, failed: string) {
    setBusy(true);
    try {
      await work();
      close();
      onChanged?.();
      return true;
    } catch (error) {
      toast.push({
        title: failed,
        tone: "danger",
        detail: actionMessage(error),
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    write: () => setOpen("write"),
    publish: () => setOpen("publish"),
    share: () => setOpen("share"),
    takeDown: () => setOpen("takeDown"),
    dialogs: (
      <>
        <PostingEditor
          open={open === "write"}
          {...(posting ? { posting } : {})}
          {...(seed ? { seed } : {})}
          onClose={close}
          onCreate={(body) => act(() => store.create(body), "Not saved")}
          onUpdate={(id, body) =>
            act(() => store.update(id, body), "Not saved")
          }
        />

        <PublishAdvertDialog
          posting={posting}
          open={open === "publish"}
          busy={busy}
          onClose={close}
          onPublish={() => {
            if (!posting) return;
            void act(() => store.publish(posting.id), "Not published").then(
              /* What anybody does next with a live advert is tell people. */
              (done) => done && setOpen("share"),
            );
          }}
        />

        <ShareDialog
          posting={posting}
          open={open === "share"}
          onClose={close}
        />

        <ConfirmDialog
          open={open === "takeDown"}
          onClose={close}
          title="Take this advert down?"
          confirmLabel="Take it down"
          tone="danger"
          body="Nobody new can apply. Everyone who already did stays here."
          onConfirm={() => {
            if (!posting) return;
            void act(() => store.close(posting.id), "It is still up");
          }}
        />
      </>
    ),
  };
}

function ShareDialog({
  posting,
  open,
  onClose,
}: {
  posting: ApiPosting | null;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Share this job" size="md">
      {posting && <Links posting={posting} />}
    </Modal>
  );
}

function Links({ posting }: { posting: ApiPosting }) {
  const share = useShareLinks(posting);
  return (
    <ShareLinks
      links={share.links}
      loading={share.loading}
      error={share.error}
      onAdd={share.addChannel}
      title={posting.title}
    />
  );
}
