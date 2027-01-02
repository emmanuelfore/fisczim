import type { Dispatch, SetStateAction } from "react";
import { cn } from "@/lib/utils";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectContent,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Calendar as CalendarIcon,
  Download,
  Plus,
  FileText,
  type LucideIcon,
} from "lucide-react";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
type StatCardProps = {
  label: string;
  value: string;
  trend: string;
  trendTone?: "green" | "red";
  icon?: LucideIcon;
  iconTone?: string;
};

export function StatCard({
  label,
  value,
  trend,
  trendTone = "green",
  icon: Icon = FileText,
  iconTone = "bg-blue-50 text-blue-700",
}: StatCardProps) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-[var(--platform-outline,#E5E7EB)] bg-white px-5 py-4 shadow-sm">
      <span
        className={cn(
          "grid h-12 w-12 shrink-0 place-items-center rounded-xl",
          iconTone,
        )}
        aria-hidden="true"
      >
        <Icon className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--platform-navy,#0F172A)]">
          {label}
        </p>
        <p className="mt-2 text-3xl font-extrabold leading-none tracking-tight text-[var(--platform-navy,#0F172A)]">
          {value}
        </p>
        <p
          className={cn(
            "mt-1 truncate text-xs font-semibold",
            trendTone === "red" ? "text-[#991B1B]" : "text-[#64748B]",
          )}
        >
          {trend}
        </p>
      </div>
    </div>
  );
}

export function BillingPageActions({
  onExport,
  quotation = false,
}: {
  onExport: () => void;
  quotation?: boolean;
}) {
  return (
    <div className="flex w-full flex-col justify-end gap-2 sm:flex-row sm:flex-wrap">
      <Button
        variant="outline"
        className="h-10 w-full rounded-[10px] border-[var(--platform-outline,#E5E7EB)] bg-white px-4  font-semibold text-[var(--platform-navy,#0F172A)] shadow-none hover:bg-[var(--platform-tint,#F8FAFC)] sm:w-auto"
        onClick={onExport}
      >
        <Download className="h-4 w-4 text-[#64748B]" /> Export
      </Button>
      <Link href={quotation ? "/quotations/new" : "/invoices/new"}>
        <Button className="h-11 w-full rounded-xl bg-[var(--platform-cobalt,#2563EB)] px-5 font-bold text-white shadow-sm hover:bg-[var(--platform-hover,#1D4ED8)] sm:w-auto">
          <Plus className="h-4 w-4" />{" "}
          {quotation ? "Create Quotation" : "Create Invoice"}
        </Button>
      </Link>
    </div>
  );
}

export function QuickChip({
  label,
  active,
  tone = "default",
  onClick,
}: {
  label: string;
  active?: boolean;
  tone?: "default" | "green" | "amber" | "red";
  onClick: () => void;
}) {
  const toneClasses: Record<typeof tone, { active: string; idle: string }> = {
    default: {
      active: "border-[#CBD5E1] bg-[var(--platform-navy,#0F172A)] text-white",
      idle: "border-[var(--platform-outline,#E5E7EB)] bg-[var(--platform-canvas,#F8FAFC)] text-[#475569]",
    },
    green: {
      active: "border-[#86EFAC] bg-[#F0FDF4] text-[#166534]",
      idle: "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]",
    },
    amber: {
      active: "border-[#FDBA74] bg-[#FFF7ED] text-[#9A3412]",
      idle: "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]",
    },
    red: {
      active: "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]",
      idle: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
    },
  };
  const classes = toneClasses[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition-colors hover:shadow-sm",
        active ? classes.active : classes.idle,
      )}
    >
      {label}
    </button>
  );
}

export function BillingDates({
  dateRange,
  onChange,
}: {
  dateRange?: DateRange;
  onChange: (v?: DateRange) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "h-10 justify-start rounded-[10px] border-[var(--platform-outline,#E5E7EB)] bg-white px-3  font-semibold text-[var(--platform-navy,#0F172A)] shadow-none lg:w-[175px]",
            !dateRange && "text-[#64748B]",
          )}
        >
          <CalendarIcon className="h-4 w-4 text-[#64748B]" />
          {dateRange?.from
            ? dateRange.to
              ? `${format(dateRange.from, "dd MMM")} - ${format(dateRange.to, "dd MMM")}`
              : format(dateRange.from, "dd MMM yyyy")
            : "Date range"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-auto rounded-[14px] border-[var(--platform-outline,#E5E7EB)] p-0 shadow-lg"
        align="start"
      >
        <Calendar
          initialFocus
          mode="range"
          defaultMonth={dateRange?.from}
          selected={dateRange}
          onSelect={(r) => onChange(r)}
          numberOfMonths={
            typeof window !== "undefined" && window.innerWidth < 720 ? 1 : 2
          }
          className="p-3"
        />
      </PopoverContent>
    </Popover>
  );
}
export function BillingPagination({
  page,
  setPage,
  pageSize,
  setPageSize,
  totalPages,
  isLoading,
  total: totalInvoices,
}: {
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  pageSize: number;
  setPageSize: (n: number) => void;
  totalPages: number;
  isLoading: boolean;
  total: number;
}) {
  return (
    <div className="flex flex-col items-center justify-between gap-4 border-t border-[var(--platform-outline,#E5E7EB)] bg-white px-5 py-4 sm:flex-row">
      <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
        <span className="text-xs font-semibold text-[#64748B]">
          Rows per page
        </span>
        <Select
          value={pageSize.toString()}
          onValueChange={(v) => {
            setPageSize(parseInt(v));
            setPage(1);
          }}
        >
          <SelectTrigger className="h-8 w-[76px] rounded-[10px] border-[var(--platform-outline,#E5E7EB)] bg-white text-xs font-bold text-[var(--platform-navy,#0F172A)]">
            <SelectValue placeholder="20" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="10">10</SelectItem>
            <SelectItem value="20">20</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs font-medium text-[#64748B]">
          Showing {totalInvoices ? (page - 1) * pageSize + 1 : 0}–
          {Math.min(page * pageSize, totalInvoices)} of {totalInvoices}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="h-8 rounded-[10px] border-[var(--platform-outline,#E5E7EB)] bg-white px-3 text-xs font-semibold shadow-none"
          onClick={() => setPage(Math.max(1, page - 1))}
          disabled={page === 1 || isLoading}
        >
          Prev
        </Button>
        <span className="rounded-[10px] border border-[var(--platform-outline,#E5E7EB)] bg-[var(--platform-canvas,#F8FAFC)] px-3 py-1.5 text-xs font-bold text-[var(--platform-navy,#0F172A)]">
          {page} / {totalPages || 1}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-8 rounded-[10px] border-[var(--platform-outline,#E5E7EB)] bg-white px-3 text-xs font-semibold shadow-none"
          onClick={() => setPage(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages || isLoading}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
