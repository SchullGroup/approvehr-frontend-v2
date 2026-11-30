import type { Metadata } from "next";
import { BorrowScreen } from "./borrow-screen";

export const metadata: Metadata = {
  title: "Borrow",
  description:
    "Borrow from a licensed lender and repay it from your payslip, one instalment a month.",
};

export default function BorrowPage() {
  return <BorrowScreen />;
}
