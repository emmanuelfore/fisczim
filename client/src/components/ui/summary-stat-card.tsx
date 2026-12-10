import { Card } from "@/components/ui/card";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type SummaryStatTone =
  | "slate"
  | "blue"
  | "emerald"
  | "amber"
  | "rose"
  | "violet";

const toneStyles: Record<
  SummaryStatTone,
  { iconBg: string; iconText: string }
> = {
  slate: { iconBg: "bg-slate-50", iconText: "text-slate-600" },
  blue: { iconBg: "bg-blue-50", iconText: "text-blue-600" },
  emerald: { iconBg: "bg-emerald-50", iconText: "text-emerald-600" },
  amber: { iconBg: "bg-amber-50", iconText: "text-amber-600" },
  rose: { iconBg: "bg-rose-50", iconText: "text-rose-600" },
  violet: { iconBg: "bg-violet-50", iconText: "text-violet-600" },
};

interface SummaryStatCardProps {
  label: string;
  value: React.ReactNode;
  icon: LucideIcon;
  tone?: SummaryStatTone;
  className?: string;
  valueClassName?: string;
  onClick?: () => void;
}

export function SummaryStatCard({
  label,
  value,
  icon: Icon,
  tone = "slate",
  className,
  valueClassName,
  onClick,
}: SummaryStatCardProps) {
  const style = toneStyles[tone];

  return (
    <Card
      className={cn(
        "p-4 sm:p-5",
        onClick &&
          "cursor-pointer transition-all duration-200 hover:shadow-md hover:ring-slate-200",
        className,
      )}
      onClick={onClick}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
            style.iconBg,
            style.iconText,
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-[var(--platform-navy,#0F172A)]">{label}</p>
          <div className={cn("mt-1 break-words text-2xl font-extrabold leading-tight tracking-tight text-[var(--platform-navy,#0F172A)]", valueClassName)}>
            {value}
          </div>
        </div>
      </div>
    </Card>
  );
}
