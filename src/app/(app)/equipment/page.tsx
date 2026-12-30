import type { Metadata } from "next";
import { MyEquipmentScreen } from "@/app/(app)/people/assets";

export const metadata: Metadata = {
  title: "My equipment",
  description:
    "The laptop, phone and SIM the company has issued you, and how to report a fault on any of them.",
};

/**
 * The employee's own door into equipment. The register's entry in the sidebar is
 * for HR, and this is where somebody reports a fault on the thing they are holding.
 */
export default function MyEquipmentPage() {
  return <MyEquipmentScreen />;
}
