const serviceHsCodes = [
  { code: "99001000", label: "Standard-rated services" },
  { code: "99002000", label: "Zero-rated services" },
  { code: "99003000", label: "VAT-exempt services" },
];

export function ServiceHsCodes({
  value,
  onSelect,
}: {
  value?: string | null;
  onSelect: (code: string) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-sm font-semibold text-slate-700">
        ZIMRA service HS codes
      </legend>
      {serviceHsCodes.map(({ code, label }) => (
        <button
          key={code}
          type="button"
          aria-pressed={value === code}
          onClick={() => onSelect(code)}
          className="flex w-full flex-wrap items-center gap-x-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-left text-sm text-slate-700 hover:bg-blue-50 aria-pressed:border-blue-500 aria-pressed:bg-blue-100"
        >
          <span className="font-mono font-semibold">{code}</span>
          <span>{label}</span>
        </button>
      ))}
    </fieldset>
  );
}
