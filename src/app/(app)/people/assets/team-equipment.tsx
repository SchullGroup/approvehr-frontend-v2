"use client";

import { useMemo, useState } from "react";
import { FilterBar, Tabs } from "@/components/ui";
import { PageBody, PageHeader } from "@/components/portal/shell";
import {
  useEquipment,
  useRepairRequests,
  type AssetListParams,
} from "@/lib/store/assets";
import { useListQuery } from "@/lib/use-list-query";
import { isOpenFault } from "./fault-queue";
import { ItemPanel } from "./item-panel";
import { RegisterTable } from "./register-table";
import { RepairsTab } from "./repairs-panel";

/**
 * What a department lead sees: their team's equipment and its repairs, to read.
 *
 * It asks for nothing narrower and the API answers with their department only. The
 * company's totals are not on it, because `useEquipmentSummary` is never narrowed
 * and would state somebody else's figures as theirs.
 */
export function TeamEquipment() {
  const [tab, setTab] = useState<"register" | "repairs">("register");
  const [panelId, setPanelId] = useState<string | null>(null);
  const list = useListQuery<Record<string, never>>({
    filters: {},
    sort: "tag",
    pageSize: 25,
  });

  const params = useMemo<AssetListParams>(
    () => ({
      page: list.page,
      pageSize: list.pageSize,
      ...(list.params.q ? { q: list.params.q } : {}),
      ...(list.sort ? { sort: list.sort as AssetListParams["sort"] } : {}),
      order: list.order,
    }),
    [list.page, list.pageSize, list.params.q, list.sort, list.order],
  );

  const register = useEquipment(params);
  const faults = useRepairRequests();
  const open = faults.requests.filter(isOpenFault);
  const searching = Boolean(list.params.q);

  return (
    <>
      <PageHeader
        title="Team equipment"
        {...(register.total && !searching
          ? {
              subline: (
                <span>
                  {register.total === 1
                    ? "1 thing"
                    : `${register.total} things`}
                </span>
              ),
            }
          : {})}
      />
      <PageBody className="flex flex-col gap-6">
        <Tabs
          items={[
            { id: "register", label: "Everything" },
            {
              id: "repairs",
              label: "Repairs",
              ...(open.length > 0 ? { count: open.length } : {}),
            },
          ]}
          value={tab}
          onChange={(next) => setTab(next as typeof tab)}
        />
        {tab === "register" ? (
          <RegisterTable
            caption="Your team's equipment, who has it and where it is"
            items={register.items}
            loading={register.loading}
            error={register.error}
            onRetry={register.reload}
            onOpen={(item) => setPanelId(item.id)}
            empty={{
              title: searching
                ? "Nothing matches that"
                : "Your team has no equipment",
            }}
            paging={{
              sort: list.sort,
              order: list.order,
              onSort: list.toggleSort,
              page: list.page,
              pageSize: list.pageSize,
              total: register.total,
              onPageChange: list.setPage,
              onPageSizeChange: list.setPageSize,
            }}
            filters={
              (Boolean(register.total) || searching) && (
                <FilterBar
                  search={list.search}
                  onSearchChange={list.setSearch}
                  searchPlaceholder="Name, tag or serial"
                  searchLabel="Search by tag, name, serial number, make or model"
                />
              )
            }
          />
        ) : (
          <RepairsTab faults={faults} />
        )}
      </PageBody>

      <ItemPanel
        itemId={panelId}
        open={panelId !== null}
        faults={open}
        onClose={() => setPanelId(null)}
      />
    </>
  );
}
