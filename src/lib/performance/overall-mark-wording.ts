/**
 * What this side knows about the Manager appraisal part, for the overall rating switch.
 *
 * The switch decides what a form **offers**. A manager's form in a period that weights the
 * Manager appraisal part asks for a mark and needs one **whatever the switch says**, so the
 * switch names the part where the server has it.
 *
 * "No row" is two different facts, so there are three states:
 *
 * - **`has`**: the server sent a row for it, under the company's own name.
 * - **`none`**: the weights are in and carry no such row: a server that predates the part.
 * - **`unknown`**: the weights are not in yet, or could not be read. Nothing is known, so
 *   nothing is said about whether a form asks for a mark.
 */
export type ManagerAppraisalPart =
  { state: "has"; label: string } | { state: "none" } | { state: "unknown" };
