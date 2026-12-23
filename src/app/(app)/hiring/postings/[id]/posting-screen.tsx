"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileQuestion, Lock } from "lucide-react";
import {
  Button,
  ButtonLink,
  EmptyState,
  Skeleton,
  StatusLine,
} from "@/components/ui";
import { useAdvertControls } from "@/components/hiring/advert/advert-controls";
import {
  AdvertPanel,
  type AdvertPart,
} from "@/components/hiring/advert/advert-panel";
import { LedgerPage, PageBody, PageHeader } from "@/components/portal/shell";
import { liveOf, type ApiPosting } from "@/lib/api/careers";
import { usePermissions } from "@/lib/permissions";
import { usePostings } from "@/lib/store/careers";
import { usePosting } from "@/lib/store/careers-form";

/**
 * An advert by its own address.
 *
 * An advert belongs to a job, and the job's page is where it is worked on, so this
 * goes there. An advert somebody wrote without ever tying it to a job has no such
 * page, and is shown here instead.
 */

const HOME = [{ href: "/hiring", label: "Jobs" }];

export function PostingScreen({
  id,
  initialPart,
}: {
  id: string;
  initialPart: AdvertPart | null;
}) {
  const { can, loading } = usePermissions();
  return (
    <LedgerPage>
      {loading ? (
        <Loading />
      ) : can("MANAGE_HIRING") ? (
        <Posting id={id} initialPart={initialPart} />
      ) : (
        <Nothing
          icon={<Lock aria-hidden="true" />}
          title="You cannot open this advert"
          description="Ask whoever runs hiring to add you."
        />
      )}
    </LedgerPage>
  );
}

function Loading() {
  return (
    <>
      <PageHeader breadcrumb={HOME} title="Advert" />
      <PageBody>
        <Skeleton className="h-40 w-full" />
        <span className="sr-only-focusable">Loading this advert</span>
      </PageBody>
    </>
  );
}

function Nothing({
  icon,
  title,
  description,
  onRetry,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <>
      <PageHeader breadcrumb={HOME} title="Advert" />
      <PageBody>
        <EmptyState
          plain
          icon={icon}
          title={title}
          description={description}
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Try again
              </Button>
            ) : (
              <ButtonLink href="/hiring" variant="secondary" size="sm">
                Back to jobs
              </ButtonLink>
            )
          }
        />
      </PageBody>
    </>
  );
}

function Posting({
  id,
  initialPart,
}: {
  id: string;
  initialPart: AdvertPart | null;
}) {
  const router = useRouter();
  const { posting: read, loading, error, reload } = usePosting(id);
  /* Held while it is read again after a change. This page holds the share box that
     opens once the advert is published, and a skeleton in its place would lose it. */
  const [known, setKnown] = useState(read);
  if (read && read !== known) setKnown(read);
  const posting = read ?? (loading && known?.id === id ? known : null);
  const job = posting?.requisitionId ?? null;

  useEffect(() => {
    if (job === null) return;
    router.replace(
      `/hiring/requisitions/${job}?tab=advert${initialPart ? `&part=${initialPart}` : ""}`,
    );
  }, [job, initialPart, router]);

  if ((loading && !posting) || job !== null) return <Loading />;
  if (posting)
    return (
      <Loose posting={posting} initialPart={initialPart} onChanged={reload} />
    );
  return error && error.status !== 404 ? (
    <Nothing
      icon={<FileQuestion aria-hidden="true" />}
      title="This advert did not load"
      description={error.message}
      onRetry={reload}
    />
  ) : (
    <Nothing
      icon={<FileQuestion aria-hidden="true" />}
      title="That advert is not here"
      description="It may have been deleted, or the link is an old one."
    />
  );
}

/** An advert with no job behind it. */
function Loose({
  posting,
  initialPart,
  onChanged,
}: {
  posting: ApiPosting;
  initialPart: AdvertPart | null;
  onChanged: () => void;
}) {
  const store = usePostings();
  const [part, setPart] = useState(initialPart);
  const controls = useAdvertControls({ posting, store, onChanged });
  const { state, label } = liveOf(posting);

  return (
    <>
      <PageHeader
        breadcrumb={HOME}
        title={posting.title}
        subline={
          <StatusLine
            tone={
              state === "LIVE"
                ? "good"
                : state === "DRAFT"
                  ? "waiting"
                  : "quiet"
            }
          >
            {label}
          </StatusLine>
        }
        action={
          state === "LIVE" ? (
            <Button variant="accent" onClick={controls.share}>
              Share advert
            </Button>
          ) : state === "DRAFT" ? (
            <Button variant="accent" onClick={controls.publish}>
              Publish advert
            </Button>
          ) : posting.status === "CLOSED" ? (
            /* Taken down. Past its last day, a new date on Edit is all it needs. */
            <Button variant="accent" onClick={controls.publish}>
              Advertise again
            </Button>
          ) : undefined
        }
      />
      <PageBody>
        <AdvertPanel
          posting={posting}
          controls={controls}
          editable
          part={part}
          onPart={setPart}
        />
      </PageBody>
      {controls.dialogs}
    </>
  );
}
