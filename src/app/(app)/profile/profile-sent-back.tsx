"use client";

import { StatusLine } from "@/components/ui";
import { useMyProfileTask } from "@/lib/store/my-profile-task";

/**
 * HR's note, when they have sent the profile back. Above the tabs, because it is
 * what the person has to read to act. Nothing at all for everybody else, and it goes
 * the moment they save, because a save is what answers it.
 */
export function ProfileSentBack() {
  const { task } = useMyProfileTask();
  if (!task?.sentBack) return null;
  const note = task.sentBack.note?.trim();
  return (
    <div role="status">
      <StatusLine tone="waiting" className="whitespace-normal">
        HR sent your profile back
      </StatusLine>
      <p className="mt-1 whitespace-pre-line text-body-sm text-body">
        {note || "Look over your details, change what needs it and save."}
      </p>
    </div>
  );
}
