import { describe as group, expect, it } from "vitest";
import { describe as sentence, nounOf } from "@/lib/audit/language";

/**
 * The audit log is read by the person who owns the company, so every line has to
 * be a sentence. The server cannot name every record and nobody has written words
 * for every act, and both of those used to come out as machine language: "Grace
 * Effiong · shift assignment removed · Shift assignment".
 */
const line = (
  action: string,
  noun: string,
  label = noun,
  changedFields: string[] = [],
) =>
  sentence({
    action,
    actionLabel: action.replace(/[._]/g, " "),
    actor: { name: "Grace Effiong", isSystem: false },
    entity: { type: "things", noun, label },
    changedFields,
  } as unknown as Parameters<typeof sentence>[0]).text;

group("a record the server could not name", () => {
  it("is a thing of that kind, not a title", () => {
    expect(line("shift_assignment.removed", "shift assignment")).toBe(
      "Grace Effiong removed a shift assignment",
    );
    expect(line("overtime.approved", "overtime record")).toBe(
      "Grace Effiong approved an overtime record",
    );
    expect(line("role.members_added", "role", "Role")).toBe(
      "Grace Effiong put people into a role",
    );
    expect(line("role.members_added", "role", "Finance")).toBe(
      "Grace Effiong gave people the Finance role",
    );
  });

  it("has its kind spelled properly", () => {
    expect(nounOf("payment batche")).toBe("payment batch");
    expect(nounOf("policie")).toBe("policy");
    expect(nounOf("webhook deliverie")).toBe("webhook delivery");
    expect(nounOf("exit processe")).toBe("exit process");
    expect(nounOf("device punche")).toBe("device clock-in");
    for (const right of ["shift", "expense", "lease", "review cycle", "role"]) {
      expect(nounOf(right)).toBe(right);
    }
  });
});

group("an act nobody has written words for", () => {
  it("is built from its own past tense", () => {
    expect(line("key_result.progress_recorded", "key result")).toBe(
      "Grace Effiong recorded the progress on a key result",
    );
    expect(line("contract.terms_sent", "contract", "Lagos lease")).toBe(
      "Grace Effiong sent the terms on Lagos lease",
    );
  });

  it("falls back to the server's own label when there is none", () => {
    expect(line("export.ledger", "export")).toBe(
      "Grace Effiong: export ledger, an export",
    );
  });
});

group("a feature switched on or off", () => {
  it("is named", () => {
    expect(
      line("setup.features_updated", "company setup", "Company setup", [
        "Grades",
      ]),
    ).toBe("Grace Effiong switched grades on or off in Features");
  });
});
