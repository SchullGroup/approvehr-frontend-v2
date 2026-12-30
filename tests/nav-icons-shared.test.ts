import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAGE_ICONS } from "@/components/portal/nav-icons";

const read = (p: string) => readFileSync(p, "utf8");
const nav = read("src/components/portal/nav.tsx");

/** A page with a sidebar row has one icon, from one map. */

describe("sidebar rows read one map of icons", () => {
  for (const href of Object.keys(PAGE_ICONS)) {
    it(`${href} comes from PAGE_ICONS in the sidebar`, () => {
      expect(nav).toContain(`PAGE_ICONS["${href}"]`);
    });
  }
});
