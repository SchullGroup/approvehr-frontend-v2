import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lines the product owner asked to be taken out, and kept out.
 *
 * Three kinds, each a sentence that says nothing a reader does not already see:
 *
 * - a stat card hint that only restates a zero or an all-clear ("queue is
 *   clear", "nobody has looked yet", "Everyone can be paid"): the number is
 *   the answer, and a nil figure needs no sentence to say so;
 * - a line that reassures about money before it moves ("Nothing leaves the
 *   account until somebody approves it", "Its figures are frozen.");
 * - a settings page description that repeats its own title.
 *
 * This reads the source with comments stripped and fails when one of the
 * sentences is back inside a string. A comment may still quote one to say why
 * it is gone. Consent, terms and errors are not in this list on purpose.
 */

const GONE = [
  "queue is clear",
  "nobody has looked yet",
  "Nobody has looked",
  "in a pipeline somewhere",
  "no rate until somebody is screened",
  "Everyone can be paid",
  "Every terminal has delivered at least once",
  "Nothing leaves the account until somebody approves",
  "Its figures are frozen",
  "Nothing else needed settling",
  "Payroll withholds nothing",
  "Saving a change works the whole payroll out again",
  "Approving one moves the company's money before payday",
  "Running payroll works out everybody's pay",
  "Placed against the grade ladder",
  "Roles copy it when they are created",
  "Nothing here sends anything",
  "Nothing is changed by looking",
  "What a request can be about",
  "Untick anyone who should not be on this payroll",
  "No salary grades yet",
  "Tell us when the bank has paid",
  "record it here so the run is closed",
  "deliberately left off it",
  "It is approved, so its figures are frozen",
  "record that here so the run is closed",
  "Nothing is paid until you approve it",
  "Nothing has been paid or approved",
  "so there is nothing to undo",
  "Prepare it again whenever you",
  "Every claim has been decided",
  "Nothing in this browser computes PAYE",
  "refuse exactly what the real thing refuses",
  "do not travel with the link",
  "Payslips are created when you run payroll for a month",
  "The day you spent it, not today",
  "Shown on the claim form, so somebody picks the right one",
  "The day the transfer left, so it matches your bank statement",
  "The count above says the same",
  "They are listed under Every run",
  "A schedule is a statement about a real payroll",
  "which every employer contributes to",
  "Claim a bus fare, fuel or a hotel night",
  "A payslip appears here once a payroll you are on has been run",
  "Nothing about the approved run changes",
  "so its figures are frozen",
  "Preparing again replaces the payslips and settles nothing",
  "The payroll has been worked out again",
  "None of this stops Calculate",
  "Nothing in the file was applied",
  "Everything that needed a look is on the Check step",
  "Every other figure on the payroll is left alone",
  "Most employers pay a few days before month end",
  "Useful when a month has more than one",
  "whatever stopped them is still there",
  "Approving payroll is a separate permission",
  "One amount per person, ready to send to your bank",
  "It shows on the payroll as one figure",
  "the clocked records are kept, not deleted",
  "next month starts from the full month again",
  "Search to find somebody directly",
  "it is a record of what was paid",
  "It is in history now",
  "Nothing is deducted and you can apply again whenever you like",
  "They see this, so write it as you would say it to them",
  "Kept with the loan, for whoever asks later",
  "How it came in, if it matters later",
  "Nothing is deducted for it until it is recorded again",
  "Write it for whoever reads it in two years",
  "You will see what it costs you a month before you send it",
  "Most staff loans here are interest-free",
  "The payslip keeps showing the original amount",
  "Nothing is deducted until somebody approves this",
  "Nothing is deducted from now on",
  "Written off, so nothing more is owed on it",
  "An advance taken here appears with what is still to come off a payslip",
  "nothing is paid early",
  "A grade is a band around a monthly gross",
  "An allowance is anything paid on top of salary",
  "A deduction is anything taken off pay",
  "Add anything that is not the base salary",
  "Nothing is added to or taken off this salary",
  "Staff on it see this next to their member ID",
  "What payslips and offer letters quote",
  "Goes in the audit trail with the rise",
  "It does not change anybody else",
  "Why this person has it",
  "Spouse and children on the cover",
  "Deducted on their payslip",
  "Who the HMO is with",
  "which is what a 13th month is",
  "ApproveHR sets up for a new company",
  "there is one implementation of that",
  "Approving a payroll does not take anything out of the wallet",
  "so it is on your bank statement",
  "Payslips point at it by name",
  "The code and the kind stay as they are",
  "We work out the code",
  "so there is no band to compare against",
  "then a rise here moves all of them together",
  "salary plus the employer pension on it",
  "no day it is given to them",
  "Or import it from a spreadsheet",
  "The payroll run will show a Bonus column again",
  "so it lands on every payroll by itself",
  "Bank details as they were when this batch was built",
  "Nothing has left the account",
  "Nothing has been sent to a bank from here",
  "Payment history has what each person was sent and what came back",
  "Nothing was sent. This only records what your bank did",
  "Nothing changed. These payments had been recorded before",
  "This moves no money",
  "Nothing goes out",
  "No money moves",
  "Checked just now, against the payroll run",
  "so the check is a read from here on",
  "Uploaded this file to your bank and watched it go through",
  "Every record has what payroll needs, and the figures add up",
  "These are exact checks with no tolerance",
  "The arithmetic behind the figure above",
  "The rates and the bands behind the four numbers above",
  "A number invented here would send money to the wrong place",
  "an empty table here would read as a wallet that has never moved",
  "Nothing has to remember to put them there",
  "not a payslip for nothing",
  "Everybody else gets paid. This person does not",
  "Saved to their record, then this payroll is calculated again",
  "this browser only has the one run",
  "Paid from your bank account, not the wallet",
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("lines that were taken out", () => {
  const files = sources("src").map((path) => ({
    path,
    code: withoutComments(readFileSync(path, "utf8")),
  }));

  for (const phrase of GONE) {
    it(`"${phrase}" is not on any screen`, () => {
      const where = files
        .filter((file) => file.code.includes(phrase))
        .map((file) => file.path);
      expect(where).toEqual([]);
    });
  }
});
