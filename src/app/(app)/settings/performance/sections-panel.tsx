"use client";

import { Card } from "@/components/ui";
import { FrameworkEditor } from "@/app/(app)/performance/framework-editor";
import { showsSubsections } from "@/lib/performance/subsections-wording";
import { useFeatureSettings } from "@/lib/store/features";
import { UseSubsectionsCard } from "./use-subsections-card";
import { WeightSubsectionsCard } from "./weight-subsections-card";

/**
 * The Sections tab: the company's appraisal framework on a page.
 *
 * The switch for whether sections can hold subsections sits at the top, because it decides what
 * the editor under it lists, and then the editor itself, the same one the **Edit competencies**
 * button on Competency ratings opens in a dialog. One editor behind two doors, so the two cannot
 * come to offer different things.
 *
 * What it lists follows the switch: sections alone while it is off, and the subsections under
 * each while it is on. A server that has not said is read as on (`showsSubsections`). Nothing
 * is deleted by the switch, so a subsection that is not listed is hidden and not gone.
 *
 * The reason the page is read only, where it is, is said once by the editor, so the card leaves
 * that to it.
 */
export function SectionsPanel({
  connected,
  onChanged,
}: {
  connected: boolean;
  /** Called after a switch here is saved: the structure on the other tab depends on both. */
  onChanged?: () => void;
}) {
  const features = useFeatureSettings();
  return (
    <Card className="divide-y divide-line">
      <UseSubsectionsCard
        connected={connected}
        readOnlyNote={false}
        {...(onChanged ? { onChanged } : {})}
      />
      {/* Beside it, because it only means anything while that one is on. Drawn only where the
          server has the setting, so an older server shows exactly what it showed. */}
      <WeightSubsectionsCard
        connected={connected}
        {...(onChanged ? { onChanged } : {})}
      />
      <div className="px-5 py-4">
        <FrameworkEditor
          showSubsections={showsSubsections(features.useSubsections)}
        />
      </div>
    </Card>
  );
}
