import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";

const pageSize = 20;

export function useListPagination<T>(
  items: readonly T[] | null | undefined,
  filters: readonly (string | number | boolean | Date | null | undefined)[] = [],
) {
  const filterKey = JSON.stringify(filters);
  const [position, setPosition] = useState({ filterKey, page: 1 });
  const total = items?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = position.filterKey === filterKey ? Math.min(position.page, pageCount) : 1;
  if (position.filterKey !== filterKey || position.page !== page) {
    setPosition({ filterKey, page });
  }

  const start = (page - 1) * pageSize;
  return {
    rows: items?.slice(start, start + pageSize) ?? [],
    controls: {
      page,
      pageCount,
      start,
      total,
      onPageChange: (nextPage: number) => setPosition({ filterKey, page: nextPage }),
    },
  };
}

interface ListPaginationProps {
  page: number;
  pageCount: number;
  start: number;
  total: number;
  onPageChange: (page: number) => void;
}

export function ListPagination({ page, pageCount, start, total, onPageChange }: ListPaginationProps) {
  if (pageCount < 2) return null;

  return (
    <Pagination className="flex flex-wrap justify-between gap-2 border-t px-3 py-3 text-sm">
      <span className="text-muted-foreground" aria-live="polite">
        Showing {start + 1}–{Math.min(start + pageSize, total)} of {total}
      </span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" aria-label="Previous page"
          disabled={page === 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span>Page {page} of {pageCount}</span>
        <Button type="button" variant="outline" size="icon" aria-label="Next page"
          disabled={page === pageCount} onClick={() => onPageChange(page + 1)}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </Pagination>
  );
}
