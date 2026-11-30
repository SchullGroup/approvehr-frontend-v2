"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  DescriptionList,
  Drawer,
  DrawerSection,
  EmptyState,
  LoadState,
  Money,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
  rowClick,
  useToast,
} from "@/components/ui";
import { ApiError } from "@/lib/api/client";
import { downloadCsv } from "@/lib/csv";
import type { ApiRemittance } from "@/lib/api/lending";
import {
  useLendingMutations,
  useRemittance,
  useRemittances,
} from "@/lib/store/lending";
import { dayOf, monthOf } from "../borrow/borrow-copy";
import { remittanceCopy } from "./lending-copy";

/**
 * What each payroll owes each lender.
 *
 * The page for the person who has to send the money. Deductions are taken in
 * the payroll run; sending them on is a separate act, and until it is done the
 * lender has not been paid even though the staff member's payslip says it was
 * deducted. This is the list of those acts and when each is due.
 *
 * It shows amounts, names on the payslip and the lender's account. Never an
 * application, an offer, or a reason a lender gave.
 */

const ONE_NAIRA = 100;

export function RemittancesTab() {
  const read = useRemittances(true);
  const [open, setOpen] = useState<string | null>(null);

  if (read.error || read.loading || !read.data) {
    return (
      <LoadState
        loading={read.loading}
        error={read.error}
        subject="the remittances"
        onRetry={read.reload}
        skeleton="list"
      >
        {null}
      </LoadState>
    );
  }
  if (read.data.length === 0) {
    return (
      <EmptyState
        title="Nothing to send yet"
        description="When a payroll is approved with a lender loan in it, what to send the lender appears here."
      />
    );
  }

  const late = read.data.filter(
    (r) => r.late && (r.status === "EXPECTED" || r.status === "PART_RECEIVED"),
  );

  return (
    <div className="flex flex-col gap-4">
      {late.length > 0 && (
        <Callout
          tone="danger"
          title={
            late.length === 1
              ? "One remittance is late"
              : `${String(late.length)} remittances are late`
          }
        >
          The lender has not been paid what was taken from staff. Send it as
          soon as you can: the instalments stay unpaid on their side until you
          do.
        </Callout>
      )}
      <Card>
        <CardHeader
          level={2}
          title="Remittances"
          description="One for each payroll and lender. Open one for the amount, the account and the reference to use."
        />
        <CardBody>
          <TableWrap caption="What each payroll owes each lender">
            <THead>
              <TH>Payroll</TH>
              <TH>Lender</TH>
              <TH>Send by</TH>
              <TH align="right">To send</TH>
              <TH align="right">Sent</TH>
              <TH>Status</TH>
            </THead>
            <TBody>
              {read.data.map((r) => (
                <Row key={r.id} r={r} onOpen={() => setOpen(r.id)} />
              ))}
            </TBody>
          </TableWrap>
        </CardBody>
      </Card>
      <Detail id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function Row({ r, onOpen }: { r: ApiRemittance; onOpen: () => void }) {
  const state = remittanceCopy(r);
  return (
    <TR interactive onClick={rowClick(onOpen)}>
      <TD className="font-medium">
        <button type="button" className="text-left" onClick={onOpen}>
          {monthOf(r.period)}
        </button>
      </TD>
      <TD>{r.lender}</TD>
      <TD>{dayOf(r.dueDate)}</TD>
      <TD align="right">
        <Money amount={r.expectedKobo / ONE_NAIRA} decimals />
      </TD>
      <TD align="right">
        <Money amount={r.receivedKobo / ONE_NAIRA} decimals />
      </TD>
      <TD>
        <Badge tone={state.tone}>{state.label}</Badge>
      </TD>
    </TR>
  );
}

function Detail({ id, onClose }: { id: string | null; onClose: () => void }) {
  const read = useRemittance(id);
  const mutations = useLendingMutations();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const d = read.data;

  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      title={d ? `${d.lender}, ${monthOf(d.period)}` : "Remittance"}
      description="What to send, where, and who it covers."
      size="lg"
    >
      {read.error || read.loading || !d ? (
        <LoadState
          loading={read.loading}
          error={read.error}
          subject="this remittance"
          onRetry={read.reload}
          skeleton="detail"
        >
          {null}
        </LoadState>
      ) : (
        <div className="flex flex-col gap-6">
          <DrawerSection title="Send this">
            <DescriptionList
              layout="rows"
              columns={1}
              items={[
                {
                  term: "Amount",
                  value: (
                    <strong>
                      <Money
                        amount={(d.expectedKobo - d.receivedKobo) / ONE_NAIRA}
                        decimals
                      />
                    </strong>
                  ),
                },
                { term: "Send by", value: dayOf(d.dueDate) },
                {
                  term: "Reference",
                  value: (
                    <code className="font-mono text-body-sm">
                      {d.reference}
                    </code>
                  ),
                },
                { term: "Bank", value: d.payTo.bank ?? "Not set yet" },
                {
                  term: "Account name",
                  value: d.payTo.accountName ?? "Not set yet",
                },
                {
                  term: "Account number",
                  value: d.payTo.accountNumber ?? "Not set yet",
                },
              ]}
            />
            <p className="mt-2 text-meta text-faint">
              Put the reference in the transfer, so the lender knows what it
              pays for.
            </p>
            {d.note && (
              <Callout tone="info" title="Note">
                {d.note}
              </Callout>
            )}
          </DrawerSection>

          <DrawerSection
            title="Who it covers"
            action={
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    try {
                      const file = await mutations.adviceCsv(d.id);
                      downloadCsv(file.filename, file.body);
                    } catch (error) {
                      toast.push({
                        tone: "danger",
                        title:
                          error instanceof ApiError
                            ? error.message
                            : "The file could not be made.",
                      });
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                <Download aria-hidden="true" className="size-4" />
                Download the list
              </Button>
            }
          >
            <TableWrap caption="Each instalment this remittance covers">
              <THead>
                <TH>Name</TH>
                <TH>Instalment</TH>
                <TH align="right">Amount</TH>
              </THead>
              <TBody>
                {d.lines.map((line) => (
                  <TR key={`${line.lenderLoanRef}-${line.instalment}`}>
                    <TD className="font-medium">
                      {line.employee}{" "}
                      <span className="text-faint">({line.employeeNo})</span>
                    </TD>
                    <TD>{line.instalment}</TD>
                    <TD align="right">
                      <Money amount={line.expectedKobo / ONE_NAIRA} decimals />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          </DrawerSection>
        </div>
      )}
    </Drawer>
  );
}
