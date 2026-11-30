"use client";

import { Button, Modal } from "@/components/ui";
import { FrameworkEditor } from "./framework-editor";

export { CountsTowards } from "./framework-editor";

/**
 * **Edit competencies**, on Competency ratings: the appraisal framework in a dialog.
 *
 * The editor itself is `FrameworkEditor`, which is also the Sections tab in Settings. This is only
 * the dialog around it, so that one editor sits behind two doors and the two cannot drift. It always
 * shows the competencies, whatever the company's *Use subsections* setting says: Competency ratings is
 * about the competencies, and a company with the switch off must still be able to edit what it rates.
 *
 * The editor is not mounted while the dialog is closed (`Modal` unmounts what is inside it), so each
 * opening starts with nothing half-typed.
 */
export function SectionsDialog({
  open,
  onClose,
}: {
  /* The open/closed signal, rather than a mount guard, so `Modal` can see it
     go false and play its exit animation. Same contract as `QuestionsDialog`. */
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Competencies"
      size="lg"
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <FrameworkEditor showSubsections />
    </Modal>
  );
}
