"use client";

import Link from "next/link";
import { NOTICE_LINK, NoticeLine } from "@/components/portal/notice-line";
import { FEATURE_COPY, useFeatures } from "@/lib/store/features";
import type { FeatureKey } from "@/lib/api/setup";
import { useCan } from "@/lib/permissions";

/**
 * Whether the company has switched this module off. False until its switches have
 * been read: a read that failed leaves the defaults, where nearly everything is
 * off, and a dropped connection is not a company that offers no loans.
 */
function useIsOff(feature: FeatureKey): boolean {
  const features = useFeatures();
  return (
    !features.loading &&
    features.source !== "loading" &&
    /* `=== false` and not `!features[feature]`: undefined is "not answered". */
    features[feature] === false
  );
}

/**
 * Whether this is a module the company has switched off, read by somebody who
 * cannot switch it on: the page says it is not on offer, and leaves out whatever
 * asks for it.
 */
export function useNotOffered(feature: FeatureKey): boolean {
  const off = useIsOff(feature);
  const canSwitch = useCan("MANAGE_SETTINGS");
  return off && !canSwitch;
}

/**
 * One line, on a screen whose module is switched off.
 *
 * ## The gap this closes
 *
 * Fourteen sidebar entries are gated on a feature flag, and `nav.tsx` hides
 * the entry when the flag is false. Nothing else changes: the route still
 * works, the API still answers, and somebody who arrives by bookmark, by a
 * link a colleague sent, or from the assistant uses a module their colleagues
 * cannot find — with no way to know that is what is happening.
 *
 * The original complaint was about exactly this, on loans: *"I couldn't find
 * the loans module."* It was complete in both repos and switched off by one
 * flag. Settings → Features is linked now, which fixes finding the switch. This
 * fixes the other half — knowing there is a switch to find.
 *
 * ## Two readers, two lines
 *
 * Somebody who can change settings is told it is switched off, with the way to
 * the switch, and everything on the page keeps working for them: turning a
 * discoverability problem into a locked door would remove capability to explain
 * a setting.
 *
 * Everybody else is told it is not on offer, with no link, because a switch they
 * may not touch is a door that only says no. An ordinary employee who opened
 * Staff loans by address used to be handed both "Switch it on" and "Ask for a
 * loan". The page leaves out its own way to ask (`useNotOffered`), and for loans
 * the API refuses it too.
 *
 * ## Why a line and not a block
 *
 * It is a line, not a card. This is reference-shaped detail about a
 * setting somebody else chose — the reader's next five seconds are the work
 * they came to do, not this. A tinted panel with a heading and a paragraph is
 * exactly the clutter the layout complaint was about.
 *
 * Renders **nothing** while the flags are still loading, and nothing when the
 * module is on — so the common case costs no space and no flicker.
 */
export function FeatureOffLine({ feature }: { feature: FeatureKey }) {
  const off = useIsOff(feature);
  const notOffered = useNotOffered(feature);

  if (!off) return null;

  if (notOffered) {
    const { label, notOffered: said } = FEATURE_COPY[feature];
    return (
      <NoticeLine tone="muted">
        {said ?? `${label} is switched off for your company.`}
      </NoticeLine>
    );
  }

  return (
    <NoticeLine tone="muted">
      {FEATURE_COPY[feature].label} is switched off for your company, so it is
      hidden from the sidebar. Everything here still works.
      <Link className={NOTICE_LINK} href="/settings/features">
        Switch it on
      </Link>
    </NoticeLine>
  );
}
