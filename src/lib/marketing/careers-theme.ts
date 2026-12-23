/**
 * The careers pages wear the product's own ground, ink and hairlines.
 *
 * They are drawn with the marketing palette's names, which are warm sand. This
 * points those names at the app's tokens for everything inside one wrapper, so
 * a company's jobs page and the app it came from read as one product. The
 * company's own accent colour still decides the button.
 */
export const CAREERS_THEME = [
  "[--color-sand:var(--color-surface)]",
  "[--color-sand-line:var(--color-line)]",
  "[--color-slate:var(--color-ink)]",
  "[--color-slate-soft:var(--color-body)]",
  "[--color-slate-muted:var(--color-muted)]",
].join(" ");
