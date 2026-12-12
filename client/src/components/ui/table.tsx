import * as React from "react";

import { cn } from "@/lib/utils";

type TableProps = React.HTMLAttributes<HTMLTableElement> & {
  containerClassName?: string;
  "data-mobile-cards"?: "false";
};

const Table = React.forwardRef<
  HTMLTableElement,
  TableProps
>(({ className, containerClassName, ...props }, forwardedRef) => {
  const tableRef = React.useRef<HTMLTableElement | null>(null);

  React.useEffect(() => {
    const table = tableRef.current;
    if (!table) return;

    const applyLabels = () => {
      const headerRow = table.tHead?.rows[0];
      const headers = Array.from(headerRow?.cells ?? []).flatMap((header) =>
        Array<string>(header.colSpan).fill(
          (header.textContent || "").replace(/\s+/g, " ").trim(),
        ),
      );
      const sections = [...Array.from(table.tBodies), ...(table.tFoot ? [table.tFoot] : [])];
      const rows = sections.flatMap((section) => Array.from(section.rows));
      const canShowCards =
        props["data-mobile-cards"] !== "false" &&
        table.tHead?.rows.length === 1 &&
        headers.some(Boolean) &&
        rows.every((row) => Array.from(row.cells).every((cell) => cell.rowSpan === 1));
      table.dataset.mobileCards = String(canShowCards);
      if (!canShowCards) return;

      for (const row of rows) {
        let column = 0;
        for (const cell of Array.from(row.cells)) {
          cell.dataset.mobileFull = String(cell.colSpan > 1 && cell.colSpan >= headers.length);
          cell.dataset.label = cell.colSpan === 1 ? headers[column] ?? "" : "";
          column += cell.colSpan;
        }
      }
    };

    applyLabels();
    const observer = new MutationObserver(applyLabels);
    observer.observe(table, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [props.children, props["data-mobile-cards"]]);
  return (
    <div className={cn("responsive-table-shell relative w-full min-w-0 overflow-x-auto", containerClassName)}>
      <table
        ref={(node) => {
          tableRef.current = node;
          if (typeof forwardedRef === "function") {
            forwardedRef(node);
          } else if (forwardedRef) {
            forwardedRef.current = node;
          }
        }}
        className={cn("responsive-table w-full caption-bottom ", className)}
        {...props}
      />
    </div>
  );
});
Table.displayName = "Table";

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead
    ref={ref}
    className={cn(
      "[&_tr]:border-b [&_tr]:border-[var(--platform-outline,#E5E7EB)] [&_tr]:bg-[var(--workspace-table-heading,var(--platform-canvas,#F8FAFC))]",
      className,
    )}
    {...props}
  />
));
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
));
TableBody.displayName = "TableBody";

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
      className,
    )}
    {...props}
  />
));
TableFooter.displayName = "TableFooter";

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "border-b border-[#F1F5F9] transition-colors hover:bg-[#F8FAFC] data-[state=selected]:bg-[#EFF6FF]",
      className,
    )}
    {...props}
  />
));
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-11 px-4 text-left align-middle  font-semibold uppercase tracking-wide text-[#64748B] [&:has([role=checkbox])]:pr-0",
      className,
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "px-4 py-3 align-middle  font-medium text-[#334155] [&:has([role=checkbox])]:pr-0",
      className,
    )}
    {...props}
  />
));
TableCell.displayName = "TableCell";

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4  text-muted-foreground", className)}
    {...props}
  />
));
TableCaption.displayName = "TableCaption";

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
