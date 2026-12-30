import {
  LedgerSection,
  TableWrap,
  TBody,
  TD,
  TDPrimary,
  TH,
  THead,
  TR,
} from "@/components/ui";
import type { ApiAreaAverage } from "@/lib/api/performance-insights";
import { averageWords } from "@/lib/performance/results";

/** Everything managers rated, highest first, beside what people gave themselves. */
export function AreasTable({
  areas,
  company,
}: {
  areas: readonly ApiAreaAverage[];
  /** The whole company's, for a department's table. */
  company?: readonly ApiAreaAverage[];
}) {
  if (areas.length === 0) return null;
  const self = areas.some((area) => area.selfBp !== null);
  const overall = new Map(company?.map((area) => [area.key, area.managerBp]));
  return (
    <LedgerSection title="By area">
      <TableWrap caption="Average rating of each area">
        <THead>
          <TH>Area</TH>
          <TH align="right">Managers</TH>
          {self && <TH align="right">Self</TH>}
          {company && (
            <TH align="right" className="hidden sm:table-cell">
              Company
            </TH>
          )}
        </THead>
        <TBody>
          {areas.map((area) => (
            <TR key={area.key}>
              <TDPrimary title={area.name} />
              <TD align="right" className="tabular font-semibold text-ink">
                {averageWords(area.managerBp)}
              </TD>
              {self && (
                <TD align="right" className="tabular">
                  {averageWords(area.selfBp) ?? (
                    <span className="sr-only">Not asked</span>
                  )}
                </TD>
              )}
              {company && (
                <TD align="right" className="tabular hidden sm:table-cell">
                  {averageWords(overall.get(area.key) ?? null) ?? (
                    <span className="sr-only">None</span>
                  )}
                </TD>
              )}
            </TR>
          ))}
        </TBody>
      </TableWrap>
    </LedgerSection>
  );
}
