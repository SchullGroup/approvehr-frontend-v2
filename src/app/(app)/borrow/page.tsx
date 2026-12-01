import type { Metadata } from "next";
import { BorrowScreen } from "./borrow-screen";

export const metadata: Metadata = {
  title: "Borrow",
  description:
    "Borrow from a lender and repay in instalments taken from your payslip.",
};

export default function BorrowPage() {
  return <BorrowScreen />;
}
