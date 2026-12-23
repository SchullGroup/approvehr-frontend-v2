"use client";

import { HiredList } from "@/components/hiring/hired/hired-list";
import { OffersFrame } from "@/components/hiring/offers/offers-frame";

export function HiredScreen({ initialJob = "" }: { initialJob?: string }) {
  return (
    <OffersFrame open="hired">
      <HiredList initialJob={initialJob} />
    </OffersFrame>
  );
}
