import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { demoPipeline } from "@/lib/hiring/pipeline/demo-store";
import { demoScreening } from "@/lib/hiring/screening/demo-store";

/**
 * What the screening screens are allowed to say.
 *
 * Three rules, held by reading what is written and what is drawn:
 *
 * 1. **No AI.** The score is a count of matches against criteria somebody wrote,
 *    and nothing here may describe it as anything cleverer or send a CV anywhere.
 * 2. **No verdicts.** A person is "below the pass mark" or "needs a look", never
 *    "failed" or "eliminated", and nothing is said to have been done to them.
 * 3. **Turning somebody down is a person's act.** Every sentence that says it is either
 *    the person's own action or says nobody is. A new one has to be added on purpose.
 *
 * And one for the whole of Recruitment: it has one word for it, "turn down". A screen
 * with a "Reject" and a "Turn down" on it reads as two different things.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/hiring/postings/demo-advert-req-01",
}));
vi.mock("@/lib/permissions", () => ({
  usePermissions: () => ({ can: () => true, loading: false }),
  useCan: () => true,
}));
vi.mock("@/lib/store/session", () => ({
  useOrgTimezone: () => "Africa/Lagos",
  useSession: () => ({ isConnected: false, isLoading: false, user: null }),
}));

const SRC = path.resolve(import.meta.dirname, "../src");

const FILES = [
  "lib/hiring/screening",
  "components/hiring/screening",
  "app/(app)/hiring/postings/[id]/below-pass-mark",
  "app/(app)/hiring/postings/[id]/assessment-scores",
  "app/(app)/hiring/candidates",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(full) ? [full] : [];
  });
}

/** Every piece of text a person could read: JSX text and string literals with words in them. */
function copyIn(file: string): { text: string; line: number }[] {
  const source = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const out: { text: string; line: number }[] = [];
  const add = (node: ts.Node, text: string) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean.length < 4 || !/[A-Za-z]{3}/.test(clean) || !/\s/.test(clean))
      return;
    /* Class lists and module paths are not copy. */
    if (
      /^[\w:[\]./%()#-]+( [\w:[\]./%()#-]+)*$/.test(clean) &&
      /[:\[\]/-]/.test(clean) &&
      !/[.,]$/.test(clean)
    )
      return;
    out.push({
      text: clean,
      line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
    });
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isJsxText(node)) add(node, node.text);
    else if (ts.isStringLiteralLike(node)) add(node, node.text);
    else if (
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      add(node, node.text);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

const BANNED_ANYWHERE =
  /\bAI\b|artificial intelligence|machine learning|\bLLM\b|\bGPT\b|chatbot|algorithm|neural|predict|sentiment/i;
/* A file can fail a virus check. A person never "failed". */
const VERDICTS =
  /\bfailed\b(?! the virus check)|eliminat|disqualif|not good enough|unsuitable|auto-?reject|automatically reject|screened out/i;

/** Every screening sentence allowed to say it: a person's own act, or that nobody is. */
const MAY_SAY_TURN_DOWN: RegExp[] = [
  /nobody (is|was) turned down/i,
  /turns nobody down/i,
  /^turn(ed)? down$/i,
];

/**
 * Where Recruitment still says "reject": the end of the board, which is a stage with
 * that name, and the two settings pages named after the people in it.
 */
const MAY_SAY_REJECT: RegExp[] = [
  /\bRejected stage\b/,
  /^Rejection reasons$/,
  /rejected (and withdrawn )?candidates/i,
];

describe("what is written", () => {
  const files = FILES.flatMap((dir) => sourceFiles(path.join(SRC, dir)));

  it("reads the screening files", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("never describes the score as AI, a model or a prediction", () => {
    const found = files.flatMap((file) =>
      copyIn(file)
        .filter((entry) => BANNED_ANYWHERE.test(entry.text))
        .map(
          (entry) =>
            `${path.relative(SRC, file)}:${String(entry.line)} ${entry.text}`,
        ),
    );
    expect(found).toEqual([]);
  });

  it("never reads as a verdict on a person", () => {
    const found = files.flatMap((file) =>
      copyIn(file)
        .filter((entry) => VERDICTS.test(entry.text))
        .map(
          (entry) =>
            `${path.relative(SRC, file)}:${String(entry.line)} ${entry.text}`,
        ),
    );
    expect(found).toEqual([]);
  });

  it("says 'turned down' only as a person's own act, or to say nobody is", () => {
    const found = files.flatMap((file) =>
      copyIn(file)
        .filter(
          (entry) =>
            /turn(ed|s|ing)? (\w+ )?down/i.test(entry.text) &&
            !MAY_SAY_TURN_DOWN.some((allowed) => allowed.test(entry.text)),
        )
        .map(
          (entry) =>
            `${path.relative(SRC, file)}:${String(entry.line)} ${entry.text}`,
        ),
    );
    expect(found).toEqual([]);
  });

  it("has one word for it across Recruitment", () => {
    const found = [
      "app/(app)/hiring",
      "components/hiring",
      "lib/hiring",
    ].flatMap((dir) =>
      sourceFiles(path.join(SRC, dir)).flatMap((file) =>
        copyIn(file)
          .filter(
            (entry) =>
              /\breject/i.test(entry.text) &&
              !MAY_SAY_REJECT.some((allowed) => allowed.test(entry.text)),
          )
          .map(
            (entry) =>
              `${path.relative(SRC, file)}:${String(entry.line)} ${entry.text}`,
          ),
      ),
    );
    expect(found).toEqual([]);
  });

  it("has no exclamation marks in anything a person reads", () => {
    const found = files.flatMap((file) =>
      copyIn(file)
        .filter(
          (entry) =>
            /[A-Za-z]!( |$)/.test(entry.text) && !/!==|!\w+\(/.test(entry.text),
        )
        .map(
          (entry) =>
            `${path.relative(SRC, file)}:${String(entry.line)} ${entry.text}`,
        ),
    );
    expect(found).toEqual([]);
  });
});

/* ------------------------------------------------------------- what is drawn */

const { ScreeningWorkbench } =
  await import("@/components/hiring/screening/screening-workbench");
const { BelowScreen } =
  await import("@/app/(app)/hiring/postings/[id]/below-pass-mark/below-screen");
const { CandidatesScreen } =
  await import("@/app/(app)/hiring/candidates/candidates-screen");

beforeEach(() => {
  window.localStorage?.clear?.();
  demoPipeline.reset();
  demoScreening.reset();
});

const text = () => document.body.textContent ?? "";

describe("what is drawn", () => {
  it("the screening tab never says AI, a verdict, or that anybody was rejected", async () => {
    render(
      <ToastProvider>
        <ScreeningWorkbench postingId="demo-advert-req-01" />
      </ToastProvider>,
    );
    await screen.findByTestId("criteria-version");
    await screen.findByTestId("pass-mark-count");
    expect(text()).not.toMatch(BANNED_ANYWHERE);
    expect(text()).not.toMatch(VERDICTS);
    expect(text()).toMatch(/Nobody is turned down until a person does it/);
    expect(text()).toMatch(/It flags\. It turns nobody down\./);
  });

  it("the list below the pass mark says nobody is turned down until you do it", async () => {
    render(
      <ToastProvider>
        <BelowScreen id="demo-advert-req-01" />
      </ToastProvider>,
    );
    await screen.findByText(/Nobody is turned down until you do it\./);
    await screen.findAllByRole("button", { name: /^Keep/ });
    expect(text()).not.toMatch(BANNED_ANYWHERE);
    expect(text()).not.toMatch(VERDICTS);
    /* Before anybody acts, that sentence is the only one saying it. */
    const before = text().replace(
      /Nobody is turned down until you do it\./,
      "",
    );
    expect(before).not.toMatch(/rejected|turned down/i);
  });

  it("a new applicant, with how the score was worked out open, says what it says and no more", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <CandidatesScreen posting="demo-advert-req-01" status="" />
      </ToastProvider>,
    );
    await user.click(
      await screen.findByRole("button", { name: "How this was worked out" }),
    );
    expect(
      screen.getByText(/Advice only: a person decides\./),
    ).toBeInTheDocument();
    expect(text()).not.toMatch(BANNED_ANYWHERE);
    expect(text()).not.toMatch(VERDICTS);
    expect(text()).not.toMatch(/rejected|turned down/i);
  });

  it("nor does the list of everybody", async () => {
    render(
      <ToastProvider>
        <CandidatesScreen posting="demo-advert-req-01" status="ALL" />
      </ToastProvider>,
    );
    await screen.findByRole("table", { name: "Candidates" });
    expect(text()).not.toMatch(BANNED_ANYWHERE);
    expect(text()).not.toMatch(VERDICTS);
    expect(text()).not.toMatch(/rejected/i);
  });
});
