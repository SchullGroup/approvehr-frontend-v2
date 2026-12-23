/**
 * Verifies every text colour in the palette against WCAG 2.1 AA on the
 * surfaces it is actually used on, in both light and dark mode. Colour
 * choices drift during a build, so this is checked rather than trusted.
 */

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function luminance([r, g, b]: RGB): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: string, b: string): number {
  const la = luminance(hexToRgb(a));
  const lb = luminance(hexToRgb(b));
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Everything a theme actually renders text on, plus the named pairs and
 * categorical (chart) colours for that theme. Two themes' worth of this,
 * checked by looping once per theme below, rather than two independent
 * scripts — a hand-duplicated copy is exactly what would let one drift
 * silently while the other keeps passing.
 *
 * `checks` deliberately repeats the *fixed* pairs (white on `fill-strong`,
 * white on `accent`, `fill-strong` on `success`, white on `danger-fill`,
 * white on `success-strong`) under both themes with identical hex values —
 * these tokens are declared once in `globals.css` and never redefined under
 * `[data-theme="dark"]`, so both entries should always compute the same
 * ratio. That duplication is what would catch a future edit that
 * accidentally makes one of them theme-dependent; nothing else here asserts
 * "this pair must not change between themes."
 */
type Theme = {
  backgrounds: Record<string, string>;
  textTokens: Record<string, string>;
  categorical: Record<string, string>;
  checks: [string, string, string, number, string][];
};

const THEMES: Record<"light" | "dark", Theme> = {
  light: {
    backgrounds: {
      surface: "#ffffff",
      canvas: "#f7f9fb",
      sunken: "#f1f5f8",
      "accent-soft": "#f0f2f9",
      "success-soft": "#f1f8ef",
      "warning-soft": "#fdf8ec",
      "danger-soft": "#fdf2f1",
      "info-soft": "#eff7fc",
    },
    textTokens: {
      ink: "#0a1f2d",
      "ink-soft": "#16334a",
      body: "#4a5a68",
      muted: "#586675",
      faint: "#616d76",
    },
    categorical: {
      "cat-1": "#2b3990",
      "cat-2": "#12a374",
      "cat-3":
        "#bf8200" /* darkened from --color-warning's #d99400 — see globals.css */,
      "cat-4": "#7c5cd6",
      "cat-5": "#2b87c4",
      "cat-6": "#c0823a",
    },
    checks: [
      [
        "well-ink on well-sticker",
        "#0a1f2d",
        "#f4f1ff",
        4.5,
        "black line art on its fixed sticker",
      ],
      /* Wellness accents (see the well-* tokens in globals.css). Text steps on
         every surface they sit on, and the fixed ink on each bright fill. */
      [
        "well-ink on well-green",
        "#0a1f2d",
        "#6bd48d",
        4.5,
        "rank badge numerals, chips",
      ],
      [
        "well-ink on well-peri",
        "#0a1f2d",
        "#a3acfa",
        4.5,
        "rank badge numerals, chips",
      ],
      [
        "well-ink on well-pink",
        "#0a1f2d",
        "#ff94b6",
        4.5,
        "rank badge numerals, chips",
      ],
      [
        "well-ink on well-sun",
        "#0a1f2d",
        "#ffd35c",
        4.5,
        "winner badge numeral, chips",
      ],
      ["well-ink on check", "#0a1f2d", "#8ac97d", 4.5, "tick on a done step"],
      [
        "well-green-text on surface",
        "#17703a",
        "#ffffff",
        4.5,
        "arc, heat map, run count",
      ],
      [
        "well-green-text on canvas",
        "#17703a",
        "#f7f9fb",
        4.5,
        "arc, heat map, run count",
      ],
      [
        "well-green-text on sunken",
        "#17703a",
        "#f1f5f8",
        4.5,
        "bars on a track",
      ],
      [
        "well-green-text on its wash",
        "#17703a",
        "#e6f7ec",
        4.5,
        "text on a green wash",
      ],
      [
        "well-peri-text on surface",
        "#3a49b8",
        "#ffffff",
        4.5,
        "arc, bars, rank text",
      ],
      [
        "well-peri-text on canvas",
        "#3a49b8",
        "#f7f9fb",
        4.5,
        "arc, bars, rank text",
      ],
      [
        "well-peri-text on sunken",
        "#3a49b8",
        "#f1f5f8",
        4.5,
        "bars on a track",
      ],
      [
        "well-peri-text on its wash",
        "#3a49b8",
        "#eceeff",
        4.5,
        "text on a periwinkle wash",
      ],
      ["well-pink-text on surface", "#b02a5b", "#ffffff", 4.5, "kudos text"],
      ["well-pink-text on canvas", "#b02a5b", "#f7f9fb", 4.5, "kudos text"],
      ["well-pink-text on sunken", "#b02a5b", "#f1f5f8", 4.5, "kudos text"],
      [
        "well-pink-text on its wash",
        "#b02a5b",
        "#ffe9f1",
        4.5,
        "text on a pink wash",
      ],
      [
        "well-sun-text on surface",
        "#7d5200",
        "#ffffff",
        4.5,
        "streak flame label",
      ],
      [
        "well-sun-text on canvas",
        "#7d5200",
        "#f7f9fb",
        4.5,
        "streak flame label",
      ],
      [
        "well-sun-text on sunken",
        "#7d5200",
        "#f1f5f8",
        4.5,
        "streak flame label",
      ],
      [
        "well-sun-text on its wash",
        "#7d5200",
        "#fff4d0",
        4.5,
        "text on a yellow wash",
      ],
      [
        "white on accent (arc hero)",
        "#ffffff",
        "#2b3990",
        4.5,
        "the big arc card's numeral",
      ],
      [
        "well-green on accent (arc hero)",
        "#6bd48d",
        "#2b3990",
        3.0,
        "the arc stroke on the indigo hero card",
      ],
      [
        "ink on surface",
        "#0a1f2d",
        "#ffffff",
        4.5,
        "headings and primary text",
      ],
      [
        "ink on canvas",
        "#0a1f2d",
        "#f7f9fb",
        4.5,
        "headings on page background",
      ],
      ["ink-soft on surface", "#16334a", "#ffffff", 4.5, "secondary headings"],
      ["body on surface", "#4a5a68", "#ffffff", 4.5, "body copy"],
      [
        "body on canvas",
        "#4a5a68",
        "#f7f9fb",
        4.5,
        "body copy on page background",
      ],
      ["muted on surface", "#586675", "#ffffff", 4.5, "secondary text"],
      [
        "muted on sunken",
        "#586675",
        "#f1f5f8",
        4.5,
        "nav badge counts — was 4.34:1",
      ],
      [
        "faint on surface",
        "#616d76",
        "#ffffff",
        4.5,
        "11px section headings — was 3.20:1",
      ],
      [
        "faint on sunken",
        "#616d76",
        "#f1f5f8",
        4.5,
        "tertiary text on a tinted chip",
      ],
      [
        "accent on surface",
        "#2b3990",
        "#ffffff",
        3.0,
        "large text, icons, borders",
      ],
      [
        "accent-text on surface",
        "#2b3990",
        "#ffffff",
        4.5,
        "accent body text and links",
      ],
      [
        "accent-text on canvas",
        "#2b3990",
        "#f7f9fb",
        4.5,
        "accent links on canvas",
      ],
      ["accent-text on accent-soft", "#2b3990", "#f0f2f9", 4.5, "callout text"],
      [
        "control-line on surface",
        "#6b7c89",
        "#ffffff",
        3.0,
        "pickers, choice controls, hover accents",
      ],
      [
        "field-line on surface",
        "#8492a0",
        "#ffffff",
        3.0,
        "resting border, text and select inputs",
      ],
      ["success-text on surface", "#417739", "#ffffff", 4.5, "success copy"],
      [
        "success-text on success-soft",
        "#417739",
        "#f1f8ef",
        4.5,
        "success callout",
      ],
      ["warning-text on surface", "#8a5a00", "#ffffff", 4.5, "warning copy"],
      [
        "warning-text on warning-soft",
        "#8a5a00",
        "#fdf8ec",
        4.5,
        "warning callout",
      ],
      ["danger-text on surface", "#b3261e", "#ffffff", 4.5, "error copy"],
      [
        "danger-text on danger-soft",
        "#b3261e",
        "#fdf2f1",
        4.5,
        "danger callout",
      ],
      ["info-text on surface", "#1a5f8a", "#ffffff", 4.5, "info copy"],
      ["info-text on info-soft", "#1a5f8a", "#eff7fc", 4.5, "info callout"],
      [
        "white on fill-strong",
        "#ffffff",
        "#0a1f2d",
        4.5,
        "fixed fill, both themes — ink fill label, headers, dialogs",
      ],
      [
        "white on accent",
        "#ffffff",
        "#2b3990",
        4.5,
        "fixed fill, both themes — primary/accent/approve button label",
      ],
      [
        "fill-strong on success",
        "#0a1f2d",
        "#8ac97d",
        4.5,
        "fixed fill, both themes — green secondary on hover",
      ],
      [
        "white on danger-fill",
        "#ffffff",
        "#b3261e",
        4.5,
        "fixed fill, both themes — destructive button label",
      ],
      [
        "white on success-strong",
        "#ffffff",
        "#529546",
        3.0,
        "fixed fill, both themes — switch thumb against an on track",
      ],
      [
        "logo-wordmark on surface",
        "#273f90",
        "#ffffff",
        4.5,
        "light-mode logo lockup, header/sidebar",
      ],
      /* The blue hero gradient (HeroBackdrop) carries white text at both ends. */
      [
        "white on hero-from",
        "#ffffff",
        "#1c2872",
        4.5,
        "clock card, wallet card, No connection: the deep end",
      ],
      [
        "white on hero-to",
        "#ffffff",
        "#4059d3",
        4.5,
        "clock card, wallet card, No connection: the bright end",
      ],
    ],
  },
  dark: {
    backgrounds: {
      surface: "#141e2a",
      canvas: "#0b121b",
      sunken: "#070c12",
      "accent-soft": "#1b2242",
      "success-soft": "#142a16",
      "warning-soft": "#2e2308",
      "danger-soft": "#301512",
      "info-soft": "#10222c",
    },
    textTokens: {
      ink: "#edf1f4",
      "ink-soft": "#c7d1da",
      body: "#9ba9b5",
      muted: "#8996a3",
      faint: "#848fa0",
    },
    categorical: {
      "cat-1": "#8c99ee",
      "cat-2": "#3adaa5",
      "cat-3": "#f0b33e",
      "cat-4": "#b39cfb",
      "cat-5": "#7ec1ee",
      "cat-6": "#e2ac71",
    },
    checks: [
      [
        "well-ink on well-sticker",
        "#0a1f2d",
        "#f4f1ff",
        4.5,
        "black line art on its fixed sticker",
      ],
      [
        "well-ink on well-green",
        "#0a1f2d",
        "#6bd48d",
        4.5,
        "fixed fill, both themes",
      ],
      [
        "well-ink on well-peri",
        "#0a1f2d",
        "#a3acfa",
        4.5,
        "fixed fill, both themes",
      ],
      [
        "well-ink on well-pink",
        "#0a1f2d",
        "#ff94b6",
        4.5,
        "fixed fill, both themes",
      ],
      [
        "well-ink on well-sun",
        "#0a1f2d",
        "#ffd35c",
        4.5,
        "fixed fill, both themes",
      ],
      ["well-ink on check", "#0a1f2d", "#8ac97d", 4.5, "tick on a done step"],
      [
        "well-green-text on surface",
        "#7be29c",
        "#141e2a",
        4.5,
        "arc, heat map, run count",
      ],
      [
        "well-green-text on canvas",
        "#7be29c",
        "#0b121b",
        4.5,
        "arc, heat map, run count",
      ],
      [
        "well-green-text on sunken",
        "#7be29c",
        "#070c12",
        4.5,
        "bars on a track",
      ],
      [
        "well-green-text on its wash",
        "#7be29c",
        "#112a1b",
        4.5,
        "text on a green wash",
      ],
      [
        "well-peri-text on surface",
        "#b4bcff",
        "#141e2a",
        4.5,
        "arc, bars, rank text",
      ],
      [
        "well-peri-text on canvas",
        "#b4bcff",
        "#0b121b",
        4.5,
        "arc, bars, rank text",
      ],
      [
        "well-peri-text on sunken",
        "#b4bcff",
        "#070c12",
        4.5,
        "bars on a track",
      ],
      [
        "well-peri-text on its wash",
        "#b4bcff",
        "#1b2145",
        4.5,
        "text on a periwinkle wash",
      ],
      ["well-pink-text on surface", "#ff9fbd", "#141e2a", 4.5, "kudos text"],
      ["well-pink-text on canvas", "#ff9fbd", "#0b121b", 4.5, "kudos text"],
      ["well-pink-text on sunken", "#ff9fbd", "#070c12", 4.5, "kudos text"],
      [
        "well-pink-text on its wash",
        "#ff9fbd",
        "#321725",
        4.5,
        "text on a pink wash",
      ],
      [
        "well-sun-text on surface",
        "#ffd36a",
        "#141e2a",
        4.5,
        "streak flame label",
      ],
      [
        "well-sun-text on canvas",
        "#ffd36a",
        "#0b121b",
        4.5,
        "streak flame label",
      ],
      [
        "well-sun-text on sunken",
        "#ffd36a",
        "#070c12",
        4.5,
        "streak flame label",
      ],
      [
        "well-sun-text on its wash",
        "#ffd36a",
        "#2e2508",
        4.5,
        "text on a yellow wash",
      ],
      [
        "white on accent (arc hero)",
        "#ffffff",
        "#2b3990",
        4.5,
        "the big arc card's numeral",
      ],
      [
        "well-green on accent (arc hero)",
        "#6bd48d",
        "#2b3990",
        3.0,
        "the arc stroke on the indigo hero card",
      ],
      [
        "ink on surface",
        "#edf1f4",
        "#141e2a",
        4.5,
        "headings and primary text",
      ],
      [
        "ink on canvas",
        "#edf1f4",
        "#0b121b",
        4.5,
        "headings on page background",
      ],
      ["ink-soft on surface", "#c7d1da", "#141e2a", 4.5, "secondary headings"],
      ["body on surface", "#9ba9b5", "#141e2a", 4.5, "body copy"],
      [
        "body on canvas",
        "#9ba9b5",
        "#0b121b",
        4.5,
        "body copy on page background",
      ],
      ["muted on surface", "#8996a3", "#141e2a", 4.5, "secondary text"],
      ["muted on sunken", "#8996a3", "#070c12", 4.5, "nav badge counts"],
      ["faint on surface", "#848fa0", "#141e2a", 4.5, "11px section headings"],
      [
        "faint on sunken",
        "#848fa0",
        "#070c12",
        4.5,
        "tertiary text on a tinted chip",
      ],
      [
        "accent-text on surface",
        "#aab8f5",
        "#141e2a",
        4.5,
        "accent body text and links",
      ],
      [
        "accent-text on canvas",
        "#aab8f5",
        "#0b121b",
        4.5,
        "accent links on canvas",
      ],
      ["accent-text on accent-soft", "#aab8f5", "#1b2242", 4.5, "callout text"],
      [
        "control-line on surface",
        "#728599",
        "#141e2a",
        3.0,
        "pickers, choice controls, hover accents",
      ],
      [
        "field-line on surface",
        "#5b6d80",
        "#141e2a",
        3.0,
        "resting border, text and select inputs",
      ],
      ["success-text on surface", "#8fd67f", "#141e2a", 4.5, "success copy"],
      [
        "success-text on success-soft",
        "#8fd67f",
        "#142a16",
        4.5,
        "success callout",
      ],
      ["warning-text on surface", "#f0b33e", "#141e2a", 4.5, "warning copy"],
      [
        "warning-text on warning-soft",
        "#f0b33e",
        "#2e2308",
        4.5,
        "warning callout",
      ],
      ["danger-text on surface", "#f1857b", "#141e2a", 4.5, "error copy"],
      [
        "danger-text on danger-soft",
        "#f1857b",
        "#301512",
        4.5,
        "danger callout",
      ],
      ["info-text on surface", "#7ec1ee", "#141e2a", 4.5, "info copy"],
      ["info-text on info-soft", "#7ec1ee", "#10222c", 4.5, "info callout"],
      [
        "white on fill-strong",
        "#ffffff",
        "#0a1f2d",
        4.5,
        "fixed fill, both themes — ink fill label, headers, dialogs",
      ],
      [
        "white on accent",
        "#ffffff",
        "#2b3990",
        4.5,
        "fixed fill, both themes — primary/accent/approve button label",
      ],
      [
        "fill-strong on success",
        "#0a1f2d",
        "#8ac97d",
        4.5,
        "fixed fill, both themes — green secondary on hover",
      ],
      [
        "white on danger-fill",
        "#ffffff",
        "#b3261e",
        4.5,
        "fixed fill, both themes — destructive button label",
      ],
      [
        "white on success-strong",
        "#ffffff",
        "#529546",
        3.0,
        "fixed fill, both themes — switch thumb against an on track",
      ],
      [
        "logo-wordmark on surface",
        "#ffffff",
        "#141e2a",
        4.5,
        "dark-mode logo lockup, header/sidebar",
      ],
      /* The blue hero gradient, a step deeper in the dark theme. */
      [
        "white on hero-from",
        "#ffffff",
        "#131b4f",
        4.5,
        "clock card, wallet card, No connection: the deep end",
      ],
      [
        "white on hero-to",
        "#ffffff",
        "#2c3d98",
        4.5,
        "clock card, wallet card, No connection: the bright end",
      ],
      /* The dark copies of the line art (scripts/dark-art.ts): the line in
         accent-text, on every ground a figure or a scene is drawn on, and
         against the accent-soft fill inside the figure. A drawing is a
         graphical object, so 3:1 (WCAG 1.4.11). */
      ...(
        [
          "surface",
          "canvas",
          "sunken",
          "accent-soft",
          "well-peri-soft",
        ] as const
      ).map((ground): [string, string, string, number, string] => [
        `dark line art (accent-text) on ${ground}`,
        "#aab8f5",
        {
          surface: "#141e2a",
          canvas: "#0b121b",
          sunken: "#070c12",
          "accent-soft": "#1b2242",
          "well-peri-soft": "#1b2145",
        }[ground],
        3.0,
        "Open Peeps figures and Wellness scenes in the dark theme",
      ]),
      [
        "dark scene pink (well-pink-text) on well-peri-soft",
        "#ff9fbd",
        "#1b2145",
        3.0,
        "the pink in a Wellness scene, on its dark tile",
      ],
    ],
  },
};

const failures: string[] = [];
const rows: string[] = [];
let matrixCount = 0;
let catCount = 0;

for (const [themeName, theme] of Object.entries(THEMES)) {
  /* The matrix, generated rather than hand-listed — a hand-listed set is
     exactly what had the holes, in this theme just as much as the other. */
  for (const [token, fg] of Object.entries(theme.textTokens)) {
    for (const [bgName, bg] of Object.entries(theme.backgrounds)) {
      const ratio = contrast(fg, bg);
      matrixCount++;
      const label = `[${themeName}] ${token} on ${bgName}`;
      if (ratio < 4.5) {
        rows.push(
          `  FAIL  ${ratio.toFixed(2).padStart(6)}:1  needs 4.5  ${label}`,
        );
        failures.push(`${label} is ${ratio.toFixed(2)}:1, needs 4.5:1`);
      }
    }
  }
  rows.push(
    `  pass  [${themeName}] ${Object.keys(theme.textTokens).length * Object.keys(theme.backgrounds).length} text-token/background pairs checked`,
  );

  /* Categorical (chart) colours — never checked before either theme had this
     script, since no cat-* entry existed in the light-mode file at all. */
  for (const [name, fg] of Object.entries(theme.categorical)) {
    for (const bgName of ["surface", "canvas"]) {
      const bg = theme.backgrounds[bgName]!;
      const ratio = contrast(fg, bg);
      catCount++;
      const label = `[${themeName}] ${name} on ${bgName}`;
      if (ratio < 3.0) {
        rows.push(
          `  FAIL  ${ratio.toFixed(2).padStart(6)}:1  needs 3.0  ${label}`,
        );
        failures.push(`${label} is ${ratio.toFixed(2)}:1, needs 3.0:1`);
      }
    }
  }
  rows.push(
    `  pass  [${themeName}] ${Object.keys(theme.categorical).length * 2} categorical pairs checked`,
  );

  for (const [name, fg, bg, min, why] of theme.checks) {
    const ratio = contrast(fg, bg);
    const pass = ratio >= min;
    const label = `[${themeName}] ${name}`;
    rows.push(
      `  ${pass ? "pass" : "FAIL"}  ${ratio.toFixed(2).padStart(6)}:1  needs ${min}  ${label}  (${why})`,
    );
    if (!pass)
      failures.push(`${label} is ${ratio.toFixed(2)}:1, needs ${min}:1`);
  }
}

console.log(rows.join("\n"));

if (failures.length) {
  console.error(
    `\nContrast check failed:\n${failures.map((f) => "  " + f).join("\n")}`,
  );
  process.exit(1);
}

const totalChecks = THEMES.light.checks.length + THEMES.dark.checks.length;
console.log(
  `\nContrast check passed. ${totalChecks} named pairs, ${matrixCount} ` +
    `text-token/background combinations, and ${catCount} categorical pairs ` +
    `meet WCAG 2.1 AA across both themes.`,
);
