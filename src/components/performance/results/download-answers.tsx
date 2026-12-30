"use client";

import { Download } from "lucide-react";
import { useDownload } from "@/components/portal/export-button";
import { Button } from "@/components/ui";
import { appraisalAnswers } from "@/lib/api/exports";
import { useCan } from "@/lib/permissions";

/**
 * Every answer in the period as an Excel file, for somebody doing their own analysis.
 * Absent, rather than refused, for a reader who may not take people's data out.
 */
export function DownloadAnswers({
  cycleId,
  departmentId,
}: {
  cycleId: string;
  departmentId?: string;
}) {
  const canExport = useCan("EXPORT_DATA");
  const { busy, run } = useDownload();
  if (!canExport) return null;
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={() => void run(() => appraisalAnswers(cycleId, departmentId))}
    >
      <Download aria-hidden="true" className="size-4" />
      {busy ? "Preparing…" : "Download answers"}
    </Button>
  );
}
