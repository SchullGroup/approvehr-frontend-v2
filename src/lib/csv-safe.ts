/**
 * Text that is about to go into a spreadsheet cell, made safe to open.
 *
 * A cell that starts with `=`, `+`, `-` or `@` is a formula to Excel and Sheets,
 * and so is one that starts with a tab or a carriage return. A name or a job title
 * is typed by a person, so `=HYPERLINK("https://elsewhere.example", "Click")` is a
 * perfectly possible employee and would run when somebody opens the export. A
 * leading apostrophe makes the cell text and is not shown by a spreadsheet.
 *
 * Only for **text**. A figure written as `3.1` or an empty cell never starts with
 * one of these, so exporting numbers through here changes nothing, and the other
 * three copies of this rule in the repo (payments and the two hiring exports) are
 * the same one-line test.
 *
 * Not in `csvCell`: that one also serves the importers' own files, and changing a
 * value on the way out of a file that is read back in would corrupt it.
 */
export function neutraliseCell(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}
