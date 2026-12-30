import * as React from "react";

import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  sanitizeDecimalInput,
  useQuantityDecimalPlaces,
} from "@/hooks/use-quantity-decimals";

export interface NumericFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Override decimal places (defaults to company config for QuantityInput, 2 for MoneyInput). */
  decimalPlaces?: number;
  /** Allow negative numbers (e.g. discount lines or adjustments). */
  allowNegative?: boolean;
  /** Format to fixed decimals on blur when a valid number is present. */
  formatOnBlur?: boolean;
  /** Keep legacy `type="number"` if explicitly required. */
  type?: React.HTMLInputTypeAttribute;
}

export type QuantityInputProps = NumericFieldProps;
export type MoneyInputProps = NumericFieldProps;

function formatExternalValue(
  value: unknown,
  decimalPlaces: number,
  formatOnBlur: boolean,
): string {
  if (value === undefined || value === null || value === "") return "";
  const str = String(value);
  if (str === "-" || str === "." || str === "-.") return str;
  const num = Number(str);
  if (!Number.isFinite(num)) return "";
  if (formatOnBlur) {
    return num.toFixed(decimalPlaces);
  }
  return str;
}

const BaseDecimalInput = React.forwardRef<HTMLInputElement, NumericFieldProps & { defaultDecimals: number; defaultWidthClass: string; defaultFormatOnBlur: boolean }>(
  (
    {
      className,
      decimalPlaces,
      defaultDecimals,
      defaultWidthClass,
      defaultFormatOnBlur,
      allowNegative = false,
      formatOnBlur,
      value,
      defaultValue,
      onChange,
      onFocus,
      onBlur,
      step,
      min,
      inputMode = "decimal",
      placeholder,
      ...props
    },
    ref,
  ) => {
    const inferredDecimals =
      decimalPlaces !== undefined
        ? decimalPlaces
        : step === "1" || step === 1
          ? 0
          : defaultDecimals;
    const shouldAllowNegative =
      allowNegative || (min !== undefined && Number(min) < 0);
    const shouldFormatOnBlur = formatOnBlur ?? defaultFormatOnBlur;

    const [focused, setFocused] = React.useState(false);
    const [draft, setDraft] = React.useState<string>(() =>
      formatExternalValue(value ?? defaultValue, inferredDecimals, shouldFormatOnBlur),
    );

    React.useEffect(() => {
      if (!focused) {
        setDraft(formatExternalValue(value, inferredDecimals, shouldFormatOnBlur));
      }
    }, [value, focused, inferredDecimals, shouldFormatOnBlur]);

    const displayValue = focused
      ? draft
      : value === undefined
        ? draft
        : formatExternalValue(value, inferredDecimals, shouldFormatOnBlur);

    const emitChange = (e: React.ChangeEvent<HTMLInputElement>, nextValue: string) => {
      if (!onChange) return;
      const syntheticTarget = Object.assign(e.target, { value: nextValue });
      const syntheticEvent = Object.assign({}, e, {
        target: syntheticTarget,
        currentTarget: syntheticTarget,
      });
      onChange(syntheticEvent as React.ChangeEvent<HTMLInputElement>);
    };

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      setFocused(true);
      const rawCurrent =
        value === undefined || value === null || value === "" ? "" : String(value);
      const numericCurrent = Number(rawCurrent);
      // Show a clean editable string without stubborn extra trailing zeros when focusing zero
      if (rawCurrent !== "" && Number.isFinite(numericCurrent) && numericCurrent === 0) {
        setDraft(rawCurrent);
        requestAnimationFrame(() => e.target.select());
      } else {
        setDraft(rawCurrent);
      }
      onFocus?.(e);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const sanitized = sanitizeDecimalInput(e.target.value, {
        decimalPlaces: inferredDecimals,
        allowNegative: shouldAllowNegative,
      });
      setDraft(sanitized);
      emitChange(e, sanitized);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setFocused(false);
      const raw = draft.trim();
      if (raw === "" || raw === "-" || raw === "." || raw === "-.") {
        setDraft("");
        if (onChange && String(value ?? "") !== "") {
          emitChange(e as unknown as React.ChangeEvent<HTMLInputElement>, "");
        }
        onBlur?.(e);
        return;
      }

      const num = Number(raw);
      if (!Number.isFinite(num)) {
        setDraft("");
        onBlur?.(e);
        return;
      }

      const formatted = shouldFormatOnBlur
        ? num.toFixed(inferredDecimals)
        : String(Number(num.toFixed(inferredDecimals)));
      setDraft(formatted);
      if (onChange && formatted !== String(value ?? "")) {
        emitChange(e as unknown as React.ChangeEvent<HTMLInputElement>, formatted);
      }
      onBlur?.(e);
    };

    return (
      <Input
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        value={displayValue}
        placeholder={
          placeholder ??
          (inferredDecimals > 0 ? `0.${"0".repeat(inferredDecimals)}` : "0")
        }
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
        className={cn(
          "h-10 font-mono tabular-nums text-right px-2.5",
          defaultWidthClass,
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
BaseDecimalInput.displayName = "BaseDecimalInput";

const QuantityInput = React.forwardRef<HTMLInputElement, QuantityInputProps>(
  ({ decimalPlaces, ...props }, ref) => {
    const configuredDecimals = useQuantityDecimalPlaces();
    return (
      <BaseDecimalInput
        ref={ref}
        decimalPlaces={decimalPlaces}
        defaultDecimals={configuredDecimals}
        defaultWidthClass="min-w-[96px] w-full max-w-[160px]"
        defaultFormatOnBlur={true}
        {...props}
      />
    );
  },
);
QuantityInput.displayName = "QuantityInput";

const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ decimalPlaces = 2, ...props }, ref) => {
    return (
      <BaseDecimalInput
        ref={ref}
        decimalPlaces={decimalPlaces}
        defaultDecimals={2}
        defaultWidthClass="min-w-[112px] w-full max-w-[180px]"
        defaultFormatOnBlur={true}
        {...props}
      />
    );
  },
);
MoneyInput.displayName = "MoneyInput";

export { QuantityInput, MoneyInput };
