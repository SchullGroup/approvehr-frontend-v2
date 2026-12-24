/** Where each page of Appraisal scoring is. */
export const SCORING_HREF = "/settings/performance";
export const PARTS_HREF = `${SCORING_HREF}/parts`;
export const SECTIONS_HREF = `${SCORING_HREF}/sections`;
export const COMPETENCIES_HREF = `${SCORING_HREF}/competencies`;
export const DEPARTMENTS_HREF = `${SCORING_HREF}/departments`;

/** Where one section's competencies are on their page. */
export const sectionAnchor = (id: string): string => `section-${id}`;
export const competenciesOf = (id: string): string =>
  `${COMPETENCIES_HREF}#${sectionAnchor(id)}`;

/** One department's own page. */
export const departmentHref = (id: string): string =>
  `${DEPARTMENTS_HREF}/${encodeURIComponent(id)}`;

/** The way back from any of them. */
export const SCORING_CRUMBS = [
  { href: "/settings", label: "Settings" },
  { href: SCORING_HREF, label: "Appraisal scoring" },
];

/**
 * What `?tab=` may ask for. Appraisal scoring was six tabs on one address, and other
 * screens and saved links still point at them: three are pages now, and the rest are
 * places on the first one.
 */
export const SCORING_TABS = [
  "weights",
  "sections",
  "departments",
  "appraisers",
  "marks",
  "records",
] as const;

export type ScoringTabId = (typeof SCORING_TABS)[number];

export const PAGE_OF_TAB: Partial<Record<ScoringTabId, string>> = {
  weights: PARTS_HREF,
  sections: SECTIONS_HREF,
  departments: DEPARTMENTS_HREF,
};
