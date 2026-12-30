"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Callout,
  Field,
  FieldRow,
  Input,
  Modal,
  Money,
  SearchPicker,
  Select,
  SentScene,
  SuccessDialog,
  formatMoney,
  type PickerOption,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { policyBreach } from "@/lib/api/reimbursements";
import { groupAmount } from "@/lib/loans/amount-text";
import { useEmployeeSearch } from "@/lib/store/employees-api";
import {
  today,
  type Claim,
  type EditClaimInput,
  type ExpenseType,
  type SubmitClaimInput,
} from "@/lib/store/reimbursements";
import { useOrgTimezone } from "@/lib/store/session";
import { claimSentCopy } from "./expense-moments-copy";

/**
 * One short form for a claim, new or changed.
 *
 * A kind of expense can have a most it pays and can need a receipt. Both are
 * said here as soon as the kind is chosen, on the field they are about, so
 * nobody finds out by being refused. The API checks both again.
 *
 * The receipt is a reference in words: a file name, or the number printed on it.
 * This app does not send files for expenses yet.
 */

/** Naira from what somebody typed, or null. Refuses more precision than kobo. */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/,/g, "").replace(/\s/g, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : null;
}

const money = (amount: number) =>
  formatMoney(amount, "NGN", { decimals: true });

type Sent = { amount: number; title: string; line: string };

export function ClaimForm({
  open,
  onClose,
  types,
  claim,
  canFileForOthers = false,
  onSubmit,
  onEdit,
}: {
  open: boolean;
  onClose: () => void;
  types: ExpenseType[];
  /** The claim being changed. Only one that is still waiting can be. */
  claim?: Claim | undefined;
  /** `EDIT_RECORDS`: HR may file one for somebody else. */
  canFileForOthers?: boolean;
  onSubmit: (input: SubmitClaimInput) => Promise<void>;
  onEdit?: (id: string, input: EditClaimInput) => Promise<void>;
}) {
  const timeZone = useOrgTimezone();

  const [typeId, setTypeId] = useState(claim?.typeId ?? "");
  const [amountText, setAmountText] = useState(
    claim ? groupAmount(claim.amount.toFixed(2)) : "",
  );
  const [incurredOn, setIncurredOn] = useState(
    claim?.incurredOn ?? today(timeZone),
  );
  const [description, setDescription] = useState(claim?.description ?? "");
  const [receiptKey, setReceiptKey] = useState(claim?.receiptKey ?? "");
  const [forOther, setForOther] = useState(false);
  const [person, setPerson] = useState<PickerOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{
    field: "amount" | "receipt";
    message: string;
  } | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);

  /* A claim being changed keeps its own kind in the list even once that kind is
     switched off, so opening it never changes it. */
  const options = useMemo(() => {
    const claimable = types.filter((type) => type.claimable);
    const current = types.find((type) => type.id === claim?.typeId);
    return current && !current.claimable ? [current, ...claimable] : claimable;
  }, [types, claim?.typeId]);

  const type = options.find((option) => option.id === typeId);
  const cap = type?.cap ?? null;
  const amount = parseAmount(amountText);
  const overCap = cap !== null && amount !== null && amount > cap;
  const futureDated = incurredOn > today(timeZone);
  const reference = receiptKey.trim();
  const needsReceipt = type?.requiresReceipt === true;

  const ready =
    type !== undefined &&
    amount !== null &&
    !overCap &&
    description.trim().length >= 3 &&
    incurredOn !== "" &&
    !futureDated &&
    (!needsReceipt || reference !== "") &&
    (!forOther || person !== null);

  async function send() {
    if (!ready || !type || amount === null) return;
    setBusy(true);
    setFailure(null);
    setFieldError(null);
    const answers = {
      typeId: type.id,
      amount,
      incurredOn,
      description: description.trim(),
    };

    try {
      if (claim && onEdit) {
        /* `null`, not left out: left out means "leave it alone", so emptying the
           box would quietly keep the old reference. */
        await onEdit(claim.id, {
          ...answers,
          receiptKey: reference === "" ? null : reference,
        });
        onClose();
        return;
      }
      await onSubmit({
        ...answers,
        ...(reference ? { receiptKey: reference } : {}),
        ...(forOther && person ? { employeeId: person.value } : {}),
      });
      setSent({
        amount,
        ...claimSentCopy({
          type: type.name,
          incurredOn,
          forName: forOther ? (person?.label ?? null) : null,
        }),
      });
    } catch (error) {
      const said =
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Try again.";
      const breach = policyBreach(error);
      if (breach?.limit === "capAmount") {
        setFieldError({ field: "amount", message: said });
      } else if (breach?.limit === "requiresReceipt") {
        setFieldError({ field: "receipt", message: said });
      } else {
        setFailure(said);
      }
    } finally {
      setBusy(false);
    }
  }

  /* A clean form for the next one. Who it is for stays: a second claim for the
     same person is the likely one. */
  function addAnother() {
    setSent(null);
    setTypeId("");
    setAmountText("");
    setIncurredOn(today(timeZone));
    setDescription("");
    setReceiptKey("");
  }

  if (sent) {
    return (
      <SuccessDialog
        open={open}
        onClose={onClose}
        scene={<SentScene />}
        title={sent.title}
        figure={<Money amount={sent.amount} decimals size="hero" />}
        line={sent.line}
        actions={
          <>
            <Button variant="accent" onClick={onClose}>
              Done
            </Button>
            <Button variant="ghost" onClick={addAnother}>
              Add another
            </Button>
          </>
        }
      />
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={claim ? "Change your claim" : "Claim an expense"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            loading={busy}
            disabled={!ready}
            onClick={() => void send()}
          >
            {claim ? "Save" : "Send for approval"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {failure && <Callout tone="danger">{failure}</Callout>}
        {forOther && <WhoFor person={person} onPick={setPerson} />}

        <FieldRow>
          <Field
            label="Amount"
            required
            {...(fieldError?.field === "amount"
              ? { error: fieldError.message }
              : overCap && type && cap !== null
                ? { error: `${type.name} is up to ${money(cap)} a claim` }
                : {})}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amountText}
              onChange={(event) => {
                setAmountText(event.target.value);
                setFieldError(null);
              }}
              onBlur={() => setAmountText(groupAmount)}
            />
          </Field>
          <Field
            label="Kind of expense"
            required
            {...(type?.description ? { help: type.description } : {})}
          >
            <Select
              value={typeId}
              placeholder="Choose one"
              onChange={(event) => {
                setTypeId(event.target.value);
                setFieldError(null);
              }}
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          </Field>
        </FieldRow>
        {type && cap !== null && !overCap && fieldError?.field !== "amount" && (
          <p className="-mt-3 text-body-sm text-muted">
            Up to {money(cap)} a claim
          </p>
        )}

        <Field label="What was it for?" required>
          <Input
            value={description}
            maxLength={300}
            placeholder="Diesel for the office generator"
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>

        <FieldRow>
          <Field
            label="Day you paid"
            required
            {...(futureDated ? { error: "That day has not come yet" } : {})}
          >
            <Input
              type="date"
              max={today(timeZone)}
              value={incurredOn}
              onChange={(event) => setIncurredOn(event.target.value)}
            />
          </Field>
          <Field
            label="Receipt"
            required={needsReceipt}
            {...(fieldError?.field === "receipt"
              ? { error: fieldError.message }
              : {})}
          >
            <Input
              value={receiptKey}
              maxLength={512}
              autoComplete="off"
              placeholder="Its number or file name"
              onChange={(event) => {
                setReceiptKey(event.target.value);
                setFieldError(null);
              }}
            />
          </Field>
        </FieldRow>

        {!claim && canFileForOthers && !forOther && (
          <button
            type="button"
            onClick={() => setForOther(true)}
            className="inline-flex min-h-11 items-center self-start text-body-sm font-medium text-accent-text underline-offset-4 hover:underline sm:min-h-0"
          >
            Claim for somebody else
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Mounted only once it is asked for, so nobody else's claim reads the staff list. */
function WhoFor({
  person,
  onPick,
}: {
  person: PickerOption | null;
  onPick: (person: PickerOption) => void;
}) {
  const people = useEmployeeSearch();
  return (
    <Field label="Who is it for?" required>
      <SearchPicker
        selected={person}
        onSelect={onPick}
        onQueryChange={people.search}
        options={people.options}
        pending={people.pending}
        failed={people.failed}
        onRetry={people.retry}
        more={people.more}
        placeholder="Search for somebody"
        aria-label="Who is it for?"
      />
    </Field>
  );
}
