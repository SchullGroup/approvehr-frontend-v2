"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui";
import { useHiredSettings } from "@/lib/hiring/hired/use-hired";
import { durationWords } from "@/lib/hiring/interviews/reminders";
import { useInterviewsGateway } from "@/lib/hiring/interviews/use-interviews";
import {
  useEmailReadiness,
  useRetention,
} from "@/lib/hiring/pipeline/use-comms";
import {
  useRejectionReasons,
  useTags,
  useTemplates,
} from "@/lib/hiring/pipeline/use-pipeline";
import { useCareersSettings } from "@/lib/store/careers-form";
import { useLoaded } from "@/lib/use-loaded";
import { HiringSettingsShell } from "./settings-shell";

/**
 * Every hiring setting on one page, each with what it is set to in a few words.
 *
 * A setting that cannot be read right now says nothing here: its own page says what went
 * wrong, with a way to try again.
 */
export function SettingsScreen() {
  return (
    <HiringSettingsShell>
      <SettingsList />
    </HiringSettingsShell>
  );
}

const count = (n: number, one: string, many: string): string =>
  n === 0 ? "None yet" : `${n.toLocaleString("en-NG")} ${n === 1 ? one : many}`;

type Value = { loading: boolean; text: string | null };

function SettingsList() {
  const careers = useCareersSettings();
  const templates = useTemplates();
  const reasons = useRejectionReasons();
  const tags = useTags();
  const offers = useHiredSettings();
  const mail = useEmailReadiness();
  const retention = useRetention();
  const interviews = useInterviewsGateway();
  const reminders = useLoaded(
    `reminder-settings-row:${interviews.mode}`,
    true,
    (signal) => interviews.reminderSettings(signal),
  );

  const usual = templates.items.find((template) => template.isDefault);
  const candidate = reminders.data?.values.candidate;
  const before = candidate
    ? [candidate.early, candidate.late]
        .filter((slot) => slot.enabled)
        .map((slot) => durationWords(slot.minutesBefore))
    : [];
  const months = retention.data?.months ?? null;

  const rows: { href: string; label: string; value: Value }[] = [
    {
      href: "/hiring/postings/settings",
      label: "Careers page",
      value: {
        loading: !careers.settings && !careers.error,
        text: careers.settings
          ? `Shown as ${careers.settings.branding.displayName ?? careers.settings.branding.companyName}`
          : null,
      },
    },
    {
      href: "/hiring/settings/pipelines",
      label: "Hiring stages",
      value: {
        loading: templates.loading,
        text: templates.error
          ? null
          : usual
            ? `${usual.name}, ${count(usual.stages.length, "stage", "stages")}`
            : count(templates.items.length, "set", "sets"),
      },
    },
    {
      href: "/hiring/settings/rejection-reasons",
      label: "Rejection reasons",
      value: {
        loading: reasons.loading,
        text: reasons.error
          ? null
          : count(
              reasons.items.filter((reason) => reason.active).length,
              "reason",
              "reasons",
            ),
      },
    },
    {
      href: "/hiring/settings/tags",
      label: "Tags",
      value: {
        loading: tags.loading,
        text: tags.error ? null : count(tags.items.length, "tag", "tags"),
      },
    },
    {
      href: "/hiring/settings/accepted-offers",
      label: "When an offer is accepted",
      value: {
        loading: offers.loading,
        text: offers.settings
          ? offers.settings.effective === "CREATE_EMPLOYEE"
            ? "Employee record made at once"
            : "Added to Hired"
          : null,
      },
    },
    {
      href: "/hiring/settings/emails",
      label: "Emails to candidates",
      value: {
        loading: mail.loading,
        text: mail.data ? (mail.data.enabled ? "On" : "Off") : null,
      },
    },
    {
      href: "/hiring/settings/interviews",
      label: "Interview reminders",
      value: {
        loading: reminders.loading,
        text: !candidate
          ? null
          : before.length === 0
            ? "Off for candidates"
            : `${before.join(" and ")} before`,
      },
    },
    {
      href: "/hiring/settings/retention",
      label: "How long candidates are kept",
      value: {
        loading: retention.loading,
        text: !retention.data
          ? null
          : months === null
            ? "Nobody is deleted"
            : `Rejected candidates are deleted after ${count(months, "month", "months")}`,
      },
    },
  ];

  return (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map((row) => (
        <li key={row.href}>
          <Link
            href={row.href}
            className="group flex min-h-14 items-center gap-4 py-3 text-body-sm"
          >
            <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-6">
              <span className="block shrink-0 font-medium text-ink underline-offset-2 group-hover:underline sm:w-64">
                {row.label}
              </span>
              {row.value.loading ? (
                <Skeleton className="mt-1 h-4 w-32 sm:mt-0" />
              ) : (
                <span className="block min-w-0 text-muted">
                  {row.value.text}
                </span>
              )}
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-faint"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
