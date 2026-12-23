import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { findPages, type SearchableNavItem } from "@/lib/page-search";

/** Header search: opens any page in the menu the signed-in user can already see. */
export function PageSearch({ items }: { items: SearchableNavItem[] }) {
  const { t } = useI18n();
  const [, setLocation] = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const results = useMemo(() => findPages(items, query, t), [items, query, t]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && inputRef.current?.offsetParent) {
        event.preventDefault();
        inputRef.current.focus();
        inputRef.current.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const openPage = (href: string) => {
    setQuery("");
    setIsOpen(false);
    inputRef.current?.blur();
    setLocation(href);
  };

  const showResults = isOpen && query.trim() !== "";

  return (
    <div className="relative hidden xl:flex items-center h-10 px-3 rounded-[10px] border border-[var(--platform-outline,#E5E7EB)] bg-white min-w-[280px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <Search className="w-4 h-4 text-[#64748B]" />
      <input
        ref={inputRef}
        role="combobox"
        aria-label={t("Search")}
        aria-expanded={showResults}
        aria-controls="page-search-results"
        aria-activedescendant={showResults && results[active] ? `page-search-${active}` : undefined}
        autoComplete="off"
        placeholder={t("Search anything...")}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setActive(0); setIsOpen(true); }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") { setQuery(""); inputRef.current?.blur(); }
          if (!results.length) return;
          if (event.key === "ArrowDown") { event.preventDefault(); setActive((active + 1) % results.length); }
          if (event.key === "ArrowUp") { event.preventDefault(); setActive((active - 1 + results.length) % results.length); }
          if (event.key === "Enter") { event.preventDefault(); openPage(results[active].href); }
        }}
        className="ml-2 flex-1  text-[var(--platform-navy,#0f172a)] placeholder:text-[#94a3b8] bg-transparent outline-none"
      />
      <span className="text-[11px] font-semibold text-[#64748B] bg-[var(--platform-canvas,#F8FAFC)] border border-[var(--platform-outline,#E5E7EB)] rounded px-2 py-0.5">
        Ctrl + K
      </span>
      {showResults && (
        <div id="page-search-results" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 rounded-xl border border-slate-200 bg-white p-1 shadow-2xl">
          {results.map((page, index) => (
            <div
              key={page.href}
              id={`page-search-${index}`}
              role="option"
              aria-selected={index === active}
              // Keep the input focused so the click lands before the list closes.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => openPage(page.href)}
              className={cn("cursor-pointer rounded-lg px-3 py-2", index === active && "bg-slate-100")}
            >
              <span className="font-semibold text-slate-900">{page.label}</span>
              {page.section && <span className="ml-2 text-xs text-slate-500">{page.section}</span>}
            </div>
          ))}
          {!results.length && <p className="px-3 py-2 text-slate-500" role="status">{t("No matching pages")}</p>}
        </div>
      )}
    </div>
  );
}
