import type { Metadata } from "next";
import { RequirePermission } from "@/components/portal/require-permission";
import { IncompleteRecordsScreen } from "./incomplete-records-screen";

export const metadata: Metadata = {
  title: "Incomplete records",
  description: "Everybody whose record is missing something payroll needs.",
};

export default function IncompleteRecordsPage() {
  return (
    <RequirePermission
      permission="EDIT_RECORDS"
      title="You cannot see incomplete records"
      what="Seeing whose records are missing details"
    >
      <IncompleteRecordsScreen />
    </RequirePermission>
  );
}
