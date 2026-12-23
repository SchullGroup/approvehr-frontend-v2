"use client";

import { useState } from "react";
import {
  Button,
  Callout,
  DescriptionList,
  Disclosure,
  Field,
  FieldRow,
  Input,
  LEDGER_TABLE,
  Modal,
  Money,
  SegmentedControl,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
  TableWrap,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import {
  kobo,
  naira,
  type ApiGrade,
  type ApiIncreaseResult,
} from "@/lib/api/grades";
import { amountFrom, amountText } from "@/lib/payroll/line-types";
import { useGradeIncrease, type IncreaseDraft } from "@/lib/store/grades";

type GradeBody = {
  code: string;
  name: string;
  level: number;
  minGrossKobo: number;
  midGrossKobo: number;
  maxGrossKobo: number;
};

const people = (count: number) =>
  `${String(count)} ${count === 1 ? "person" : "people"}`;

const failure = (caught: unknown, otherwise: string) =>
  caught instanceof ApiError ? caught.message : otherwise;

/** `""` and a non-number both mean "not given yet", never zero. */
function parseAmount(text: string): number | null {
  const plain = text.replace(/,/g, "").trim();
  if (plain === "") return null;
  const value = Number(plain);
  return Number.isFinite(value) ? value : null;
}

/**
 * Add or edit a grade: a code, a name, the bottom of the band and the top.
 *
 * Level goes in at the next free rung and the mid-point sits halfway. Both are
 * said on one line, which opens for a company that has its own.
 */
export function GradeDialog({
  open,
  grade,
  nextLevel,
  onClose,
  onSubmit,
}: {
  open: boolean;
  /** Null to add one. */
  grade: ApiGrade | null;
  nextLevel: number;
  onClose: () => void;
  onSubmit: (body: GradeBody) => Promise<void>;
}) {
  const [code, setCode] = useState(grade?.code ?? "");
  const [name, setName] = useState(grade?.name ?? "");
  const [min, setMin] = useState(grade ? amountFrom(grade.minGrossKobo) : "");
  const [max, setMax] = useState(grade ? amountFrom(grade.maxGrossKobo) : "");
  /* Empty means "halfway", so clearing it goes back to that and not to zero. */
  const [mid, setMid] = useState(grade ? amountFrom(grade.midGrossKobo) : "");
  const [level, setLevel] = useState(String(grade?.level ?? nextLevel));
  const [more, setMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const minValue = parseAmount(min);
  const maxValue = parseAmount(max);
  const midValue =
    parseAmount(mid) ??
    (minValue !== null && maxValue !== null
      ? Math.round((minValue + maxValue) / 2)
      : null);
  const levelValue = Number.parseInt(level, 10);

  const known = minValue !== null && maxValue !== null && midValue !== null;
  const swapped = known && minValue > maxValue;
  const middleOut =
    known && !swapped && (minValue > midValue || midValue > maxValue);

  const ready =
    code.trim().length > 0 &&
    name.trim().length >= 2 &&
    known &&
    minValue > 0 &&
    maxValue > 0 &&
    Number.isInteger(levelValue) &&
    levelValue >= 1 &&
    !swapped &&
    !middleOut;

  async function submit() {
    if (!ready || minValue === null || maxValue === null || midValue === null)
      return;
    setBusy(true);
    setRefused(null);
    try {
      await onSubmit({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        level: levelValue,
        minGrossKobo: kobo(minValue),
        midGrossKobo: kobo(midValue),
        maxGrossKobo: kobo(maxValue),
      });
    } catch (caught) {
      setRefused(failure(caught, "Something went wrong. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const moreOpen = more ?? middleOut;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={grade ? `Edit ${grade.code}` : "Add a grade"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void submit()}
          >
            {grade ? "Save" : "Add grade"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        <FieldRow phone="pair">
          <Field label="Code" required>
            <Input
              value={code}
              placeholder="G3"
              onChange={(event) => setCode(event.target.value.toUpperCase())}
            />
          </Field>
          <Field label="Name" required>
            <Input
              value={name}
              placeholder="Lead"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
        </FieldRow>
        <FieldRow phone="pair">
          <Field label="Bottom, a month" required>
            <Input
              inputMode="decimal"
              autoComplete="off"
              className="tabular"
              value={min}
              placeholder="1,300,000"
              onChange={(event) => setMin(amountText(event.target.value))}
            />
          </Field>
          <Field
            label="Top, a month"
            required
            {...(swapped ? { error: "The top has to be the higher one." } : {})}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              className="tabular"
              value={max}
              placeholder="1,900,000"
              onChange={(event) => setMax(amountText(event.target.value))}
            />
          </Field>
        </FieldRow>

        <Disclosure
          title="Level and mid-point"
          meta={
            <span className="tabular text-body-sm text-muted">
              {Number.isInteger(levelValue)
                ? `Level ${String(levelValue)}`
                : "No level"}
              {midValue !== null && (
                <>
                  , <Money amount={midValue} decimals />
                </>
              )}
            </span>
          }
          open={moreOpen}
          onToggle={() => setMore(!moreOpen)}
          keepMounted
          region={false}
          className="rounded-none border-x-0"
          buttonClassName="rounded-none px-0"
          panelClassName="border-t-0 px-0 pt-1 pb-5"
        >
          <FieldRow phone="pair">
            <Field label="Level" required>
              <Input
                inputMode="numeric"
                value={level}
                onChange={(event) =>
                  setLevel(event.target.value.replace(/\D/g, ""))
                }
              />
            </Field>
            <Field
              label="Mid-point, a month"
              {...(middleOut
                ? { error: "It has to be between the bottom and the top." }
                : {})}
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                className="tabular"
                value={mid}
                placeholder="Halfway"
                onChange={(event) => setMid(amountText(event.target.value))}
              />
            </Field>
          </FieldRow>
        </Disclosure>
      </div>
    </Modal>
  );
}

/**
 * A rise for everybody on a grade, in two steps.
 *
 * First how much. Then what it costs, and every person's before and after; only
 * that step has a button that changes anybody's pay, and it is never the button
 * that got you there. The preview writes nothing.
 *
 * The second request sends the amount again, not the figures on screen, so a
 * preview left open while somebody else granted an individual rise cannot
 * silently undo it: the server re-reads current pay and redoes the sums.
 */
export function RaiseDialog({
  open,
  grade,
  onClose,
  onApplied,
}: {
  open: boolean;
  grade: ApiGrade;
  onClose: () => void;
  onApplied: () => void;
}) {
  const increase = useGradeIncrease();
  const toast = useToast();
  const [basis, setBasis] = useState<IncreaseDraft["basis"]>("PERCENT");
  const [percentText, setPercentText] = useState("5");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<ApiIncreaseResult | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const percentValue = parseAmount(percentText);
  const amountValue = parseAmount(amount);
  const ready =
    basis === "PERCENT"
      ? percentValue !== null && percentValue > 0 && percentValue <= 100
      : amountValue !== null && amountValue > 0;
  const draft: IncreaseDraft = {
    basis,
    percent: percentValue ?? 0,
    amountKobo: amountValue === null ? 0 : kobo(amountValue),
    note,
  };

  const showCost = () => {
    setRefused(null);
    void increase
      .preview(grade, draft)
      .then(setPreview)
      .catch((caught: unknown) =>
        setRefused(failure(caught, "Something went wrong. Try again.")),
      );
  };

  const apply = () => {
    setRefused(null);
    void increase
      .apply(grade, draft)
      .then((result) => {
        toast.push({
          title: `${people(result.appliedCount)} on ${grade.code} got a rise`,
          tone: "success",
          detail: result.note,
        });
        onApplied();
      })
      .catch((caught: unknown) =>
        setRefused(failure(caught, "The rise was not given. Try again.")),
      );
  };

  /* Only a *connected* account can lack the permission. In demo mode the
     refusal arrives from the button itself, with its own reason. */
  const mayNot = increase.connected && !increase.canApply;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={preview ? "lg" : "sm"}
      title={`A rise for everyone on ${grade.code}`}
      footer={
        preview ? (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setRefused(null);
                setPreview(null);
              }}
            >
              Back
            </Button>
            <Button
              variant="accent"
              loading={increase.busy === "apply"}
              disabled={increase.busy !== null || !increase.canApply}
              onClick={apply}
            >
              Give {people(preview.employees)} this rise
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="accent"
              loading={increase.busy === "preview"}
              disabled={!ready || increase.busy !== null}
              onClick={showCost}
            >
              See what it costs
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        {refused && <Callout tone="danger">{refused}</Callout>}
        {preview ? (
          <Cost preview={preview} grade={grade} mayNot={mayNot} />
        ) : (
          <>
            <SegmentedControl
              label="How the rise is given"
              className="self-start"
              value={basis}
              onChange={setBasis}
              options={[
                { value: "PERCENT", label: "A percentage" },
                { value: "AMOUNT", label: "The same amount each" },
              ]}
            />
            {basis === "PERCENT" ? (
              <Field
                label="Percentage of what they earn now"
                {...(percentValue !== null && percentValue > 100
                  ? { error: "100% is the most." }
                  : {})}
              >
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  suffix="%"
                  value={percentText}
                  onChange={(event) =>
                    setPercentText(event.target.value.replace(/[^\d.]/g, ""))
                  }
                />
              </Field>
            ) : (
              <Field label="Amount each, a month">
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular"
                  value={amount}
                  placeholder="25,000"
                  onChange={(event) =>
                    setAmount(amountText(event.target.value))
                  }
                />
              </Field>
            )}
            <Field label="Note">
              <Input
                value={note}
                placeholder="2026 annual review"
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

function Cost({
  preview,
  grade,
  mayNot,
}: {
  preview: ApiIncreaseResult;
  grade: ApiGrade;
  mayNot: boolean;
}) {
  const { totals } = preview;
  return (
    <>
      <div>
        <p className="text-body-sm text-muted">Extra every month</p>
        <Money
          amount={naira(totals.monthlyIncreaseKobo)}
          decimals
          quietKobo
          size="xl"
          className="mt-1 flex"
        />
        {preview.leavingBand > 0 && (
          <StatusLine tone="waiting" className="mt-2 whitespace-normal">
            {people(preview.leavingBand)} will earn more than the top of{" "}
            {grade.code}
          </StatusLine>
        )}
        {mayNot && (
          <p className="mt-2 text-body-sm text-ink">
            Giving it needs somebody who may change what people are paid.
          </p>
        )}
      </div>
      <DescriptionList
        layout="rows"
        className="border-y border-line py-2.5"
        items={[
          {
            term: "Payroll now",
            value: <Money amount={naira(totals.currentMonthlyKobo)} decimals />,
          },
          {
            term: "Payroll after",
            value: <Money amount={naira(totals.newMonthlyKobo)} decimals />,
          },
          {
            term: "Extra over twelve months",
            value: <Money amount={naira(totals.annualIncreaseKobo)} decimals />,
          },
        ]}
      />
      <TableWrap
        caption="Who gets the rise, and what each goes from and to"
        className={LEDGER_TABLE}
      >
        <THead>
          <TH>Person</TH>
          <TH align="right" className="max-sm:hidden">
            Now
          </TH>
          <TH align="right">After</TH>
          <TH align="right">Rise</TH>
        </THead>
        <TBody>
          {preview.lines.map((line) => (
            <TR key={line.id}>
              <TDPrimary
                title={line.name}
                {...(line.leavesBandAbove
                  ? { subtitle: "Goes above the top of the band" }
                  : {})}
              />
              <TD align="right" className="tabular max-sm:hidden">
                <Money amount={naira(line.currentGrossKobo)} decimals />
              </TD>
              <TD align="right" className="tabular">
                <Money amount={naira(line.newGrossKobo)} decimals />
              </TD>
              <TD align="right" className="tabular">
                <Money amount={naira(line.increaseKobo)} decimals signed />
              </TD>
            </TR>
          ))}
        </TBody>
      </TableWrap>
    </>
  );
}
