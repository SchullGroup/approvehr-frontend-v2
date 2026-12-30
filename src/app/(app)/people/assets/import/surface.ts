import { EQUIPMENT } from "@/lib/imports/equipment";
import type { ImportSurface } from "@/lib/imports/surface";

/**
 * What the import screen says when the thing being imported is equipment.
 *
 * The only equipment-specific file in this route. The dictionary
 * (`lib/imports/equipment.ts`) is the data contract; this is the copy — the page
 * title, where the items are once they are in, and what the two things a row can
 * refer to mean when they are missing.
 *
 * `prerequisites` is keyed by the `missing` keys the API returns. Both of this
 * entity's keys are unusual in the same way and it is worth saying why: an
 * employee import's missing departments have to be *created* before the rows
 * work, and neither of these does. A new equipment kind is created by the file
 * itself — what is missing is the **answer** to whether a leaver hands one back,
 * which lives in a column. And a holder we cannot find does not stop the item
 * importing at all; it stops the item reaching anybody's exit checklist. So each
 * says what follows rather than only where to go.
 */
export const EQUIPMENT_IMPORT_SURFACE: ImportSurface = {
  dictionary: EQUIPMENT,
  title: "Import your equipment register",
  breadcrumb: [
    { href: "/people", label: "Employees" },
    { href: "/people/assets", label: "Equipment" },
  ],
  home: { href: "/people/assets", label: "See your equipment" },
  prerequisites: {
    equipmentKinds: {
      one: "kind of equipment is new",
      many: "kinds of equipment are new",
      otherwise:
        "Say on each of their rows whether a leaver hands it back, and the kind is added with that rule.",
      answeredIn: "mustReturn",
    },
    people: {
      one: "person is not on your staff list",
      many: "people are not on your staff list",
      otherwise:
        "What they hold is added with nobody holding it, so it is on no exit checklist until it is handed over.",
      action: { href: "/people", label: "Open Employees" },
    },
  },
  sameForMany: ["mustReturn", "kind", "condition", "status", "name"],
  refusalWithoutApi: DEMO_ENABLED
    ? "This is demo mode. The file has been read and checked as far as a browser can, and that is where it stops: an equipment register in one laptop is the opposite of the point, because the whole reason to keep one is that somebody's exit checklist can read it."
    : "",
  linkedStats: [
    { key: "handedOver", one: "handover recorded", many: "handovers recorded" },
    { key: "kindsAdded", one: "new kind added", many: "new kinds added" },
  ],
};
