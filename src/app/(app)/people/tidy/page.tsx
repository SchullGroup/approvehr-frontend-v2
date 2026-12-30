import type { Metadata } from "next";
import { RequirePermission } from "@/components/portal/require-permission";
import { TidyRecordsScreen } from "./tidy-records-screen";

export const metadata: Metadata = {
  title: "Tidy records",
  description: "Old mistakes in staff records, each with a correction.",
};

export default function TidyRecordsPage() {
  return (
    <RequirePermission
      permission="EDIT_RECORDS"
      title="You cannot tidy records"
      what="Correcting staff records"
    >
      <TidyRecordsScreen />
    </RequirePermission>
  );
}
