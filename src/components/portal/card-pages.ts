/**
 * Pages drawn as white cards on the grey ground, as the owner designed them:
 * Home, the parts of Performance somebody picks a card from, and Pay setup.
 * Every other page is one white sheet (`LedgerPage`).
 */
const CARD_PAGES = [
  /^\/dashboard$/,
  /^\/payroll\/pay-setup$/,
  /^\/performance$/,
  /^\/performance\/kpis$/,
  /^\/performance\/periods\/(?!new$)[^/]+$/,
  /^\/performance\/history\/[^/]+$/,
];

export const isCardPage = (pathname: string): boolean =>
  CARD_PAGES.some((page) => page.test(pathname));
