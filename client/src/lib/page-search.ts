export type SearchableNavItem = { label: string; href?: string; children?: SearchableNavItem[] };
export type PageMatch = { label: string; section: string; href: string };

/** Pages in the menu whose name (or section) contains every word typed; name matches first. */
export function findPages(
  items: SearchableNavItem[],
  query: string,
  translate: (label: string) => string = (label) => label,
  limit = 8,
): PageMatch[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const pages = new Map<string, PageMatch>();
  const visit = (list: SearchableNavItem[], section: string) => {
    for (const item of list) {
      const label = translate(item.label);
      if (item.children?.length) visit(item.children, label);
      else if (item.href && !pages.has(item.href)) pages.set(item.href, { label, section, href: item.href });
    }
  };
  visit(items, "");

  const inName = (page: PageMatch) => words.every((word) => page.label.toLowerCase().includes(word));
  return [...pages.values()]
    .filter((page) => words.every((word) => `${page.label} ${page.section}`.toLowerCase().includes(word)))
    .sort((a, b) => Number(inName(b)) - Number(inName(a)))
    .slice(0, limit);
}
