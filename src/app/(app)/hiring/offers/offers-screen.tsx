"use client";

import { OffersFrame } from "@/components/hiring/offers/offers-frame";
import { OffersList } from "@/components/hiring/offers/offers-list";

export function OffersScreen() {
  return (
    <OffersFrame open="offers">
      <OffersList />
    </OffersFrame>
  );
}
