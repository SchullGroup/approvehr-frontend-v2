"use client";

import { Laptop } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  EmptyState,
  LoadState,
  Pagination,
  SortableTH,
  StatusLine,
  TBody,
  TD,
  TDPrimary,
  THead,
  TR,
  TableWrap,
  TextLink,
  rowClick,
  type StatusTone,
} from "@/components/ui";
import type { SortOrder } from "@/lib/use-list-query";
import { STATUS_LABEL, dayLabel, type EquipmentItem } from "@/lib/store/assets";

const STATUS_TONE: Record<EquipmentItem["status"], StatusTone> = {
  AVAILABLE: "good",
  ASSIGNED: "quiet",
  IN_REPAIR: "moving",
  RETIRED: "quiet",
  LOST: "waiting",
};

/** Where one thing is, in the same words everywhere it is shown. */
export function ItemStatus({
  item,
  strong,
}: {
  item: Pick<EquipmentItem, "status" | "archived">;
  strong?: boolean;
}) {
  return (
    <StatusLine
      tone={item.archived ? "quiet" : STATUS_TONE[item.status]}
      {...(strong ? { strong: true } : {})}
    >
      {item.archived ? "Archived" : STATUS_LABEL[item.status]}
    </StatusLine>
  );
}

/** The person who has it, or the place it is in when nobody does. */
function Whereabouts({ item }: { item: EquipmentItem }) {
  if (!item.holder) return <ItemStatus item={item} />;
  return (
    <>
      <span className="block [&_a]:text-ink">
        <TextLink href={`/people/${item.holder.employeeId}`}>
          {item.holder.name}
        </TextLink>
      </span>
      {item.status === "ASSIGNED" && !item.archived ? (
        <span className="block text-meta text-muted">
          Since {dayLabel(item.holder.assignedOn)}
        </span>
      ) : (
        <ItemStatus item={item} />
      )}
    </>
  );
}

/**
 * The register: what it is and where it is. A name and a link, not a tick:
 * nobody chases "assigned", they chase Musa. Everything that can be done to an item is in its panel, which the
 * row opens. The team's read-only view uses the same table.
 */
export function RegisterTable({
  caption,
  items,
  loading,
  error,
  onRetry,
  filters,
  paging,
  onOpen,
  empty,
}: {
  caption: string;
  items: EquipmentItem[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  filters?: React.ReactNode;
  /**
   * Sorting and paging, from the caller's `useListQuery`: the query belongs to
   * the screen. `total` is the server's count under the filter, and `undefined`
   * while it is unknown.
   */
  paging: {
    sort: string | undefined;
    order: SortOrder;
    onSort: (column: string, startDescending?: boolean) => void;
    page: number;
    pageSize: number;
    total: number | undefined;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
  };
  onOpen: (item: EquipmentItem) => void;
  empty: { title: string; action?: React.ReactNode };
}) {
  const column = (key: string, text: string, className?: string) => (
    <SortableTH
      column={key}
      active={paging.sort}
      order={paging.order}
      onSort={paging.onSort}
      {...(className ? { className } : {})}
    >
      {text}
    </SortableTH>
  );

  return (
    <div className="flex flex-col gap-4">
      {filters}

      <LoadState
        loading={loading}
        error={error}
        subject="the equipment register"
        onRetry={onRetry}
        skeleton="table"
        hasData={items.length > 0}
      >
        {items.length === 0 ? (
          <EmptyState
            icon={<Laptop aria-hidden="true" />}
            title={empty.title}
            {...(empty.action ? { action: empty.action } : {})}
          />
        ) : (
          <TableWrap caption={caption}>
            <THead>
              {column("name", "What it is")}
              {column("tag", "Tag", "hidden sm:table-cell")}
              {column("status", "Where it is")}
            </THead>
            <TBody>
              {items.map((item) => (
                <TR
                  key={item.id}
                  interactive
                  onClick={rowClick(() => onOpen(item))}
                  className={cn(item.archived && "opacity-60")}
                >
                  <TDPrimary
                    title={
                      <button
                        type="button"
                        onClick={() => onOpen(item)}
                        className="text-left font-medium underline-offset-4 hover:underline"
                      >
                        {item.name}
                      </button>
                    }
                    subtitle={
                      <>
                        <span className="tabular sm:hidden">{item.tag}</span>
                        <span className="hidden sm:inline">
                          {[
                            item.kind,
                            [item.make, item.model].filter(Boolean).join(" "),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </>
                    }
                  />
                  <TD className="tabular hidden whitespace-nowrap sm:table-cell">
                    {item.tag}
                  </TD>
                  <TD className="w-1/2 sm:w-1/3">
                    <Whereabouts item={item} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </TableWrap>
        )}
      </LoadState>

      {(paging.total ?? 0) > 25 && (
        <Pagination
          page={paging.page}
          pageSize={paging.pageSize}
          total={paging.total}
          onPageChange={paging.onPageChange}
          onPageSizeChange={paging.onPageSizeChange}
          noun={["thing", "things"]}
          loading={loading}
        />
      )}
    </div>
  );
}
