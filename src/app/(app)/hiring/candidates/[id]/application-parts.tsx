"use client";

import {
  LedgerSection,
  LinkedText,
  StatusLine,
  TextLink,
} from "@/components/ui";
import { ApplicationAnswers } from "@/components/hiring/application-answers";
import { OpenCv, useCanOpenCv } from "@/components/hiring/open-cv";
import { careersApi } from "@/lib/api/careers";
import type { ApplicantRecord } from "@/lib/api/hiring";
import { hasExtras } from "@/lib/hiring/answers-view";
import { useSession } from "@/lib/store/session";

/** How to reach them, in the line under their name. */
export function ContactLine({
  email,
  phone,
}: {
  email: string | null | undefined;
  phone: string | null | undefined;
}) {
  return (
    <>
      {email && (
        <TextLink href={`mailto:${email}`} className="break-all">
          {email}
        </TextLink>
      )}
      {phone && (
        <TextLink href={`tel:${phone}`} className="tabular">
          {phone}
        </TextLink>
      )}
    </>
  );
}

/** What they sent: their note, their answers, their CV, and anything else they went for. */
export function TheirApplication({ record }: { record: ApplicantRecord }) {
  const { isConnected } = useSession();
  const canOpen = useCanOpenCv() && isConnected;
  const nothing =
    !record.coverNote &&
    !hasExtras(record.extras) &&
    record.otherApplications.length === 0;

  return (
    <LedgerSection
      title="Their application"
      action={
        record.hasCv && !record.cvFlagged && canOpen ? (
          <OpenCv open={() => careersApi.openCv(record.applicationId)} />
        ) : (
          <span className="text-body-sm text-muted">
            {record.hasCv ? null : "No CV"}
          </span>
        )
      }
    >
      <div className="flex flex-col gap-5">
        {record.cvFlagged && (
          <p>
            <StatusLine tone="waiting" className="whitespace-normal">
              Their CV failed the virus check. Ask them for another copy.
            </StatusLine>
          </p>
        )}
        {record.coverNote && (
          <div className="border-t border-line pt-4">
            <p className="max-w-[42rem] text-body-sm leading-relaxed whitespace-pre-line text-body">
              <LinkedText>{record.coverNote}</LinkedText>
            </p>
          </div>
        )}
        {hasExtras(record.extras) && (
          <ApplicationAnswers
            extras={record.extras}
            openFile={
              canOpen
                ? (answerId) =>
                    careersApi.openAnswerFile(record.applicationId, answerId)
                : undefined
            }
          />
        )}
        {record.otherApplications.length > 0 && (
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-body-sm text-muted">
            Also applied for
            {record.otherApplications.map((other) => (
              <TextLink key={other.id} href={`/hiring/candidates/${other.id}`}>
                {other.postingTitle}
              </TextLink>
            ))}
          </p>
        )}
        {nothing && (
          <p className="border-t border-line pt-4 text-body-sm text-muted">
            They sent no note.
          </p>
        )}
      </div>
    </LedgerSection>
  );
}
