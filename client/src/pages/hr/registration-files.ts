import * as XLSX from "xlsx";
import Papa from "papaparse";
import JSZip from "jszip";
import {
  canonical,
  compact,
  fields,
  values,
  type Mode,
  type Employee,
} from "./registration-data";
const dateField = (name: string) =>
  ["dob", "startdate", "enddate"].includes(name);
const excelDate = (v: string) =>
  Date.parse(v.slice(0, 10) + "T00:00:00Z") / 86400000 + 25569;
export function createBook(mode: Mode, staff: Employee[], company: number) {
  const headers = fields[mode];
  const table = staff.map((e) => {
    const data = values(e, company, mode);
    return headers.map((h) => {
      const k = canonical(h),
        x = compact(data[k]);
      return dateField(k) && x && Number.isFinite(excelDate(x))
        ? { t: "n", v: excelDate(x), z: "yyyy-mm-dd" }
        : { t: "s", v: x, z: "@" };
    });
  });
  const ws = XLSX.utils.aoa_to_sheet([headers, ...table]);
  ws["!cols"] = headers.map((h) => ({ wch: Math.max(20, h.length + 5) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    mode === "results"
      ? "Issued numbers"
      : mode === "zimra"
        ? "Employees"
        : "NSSA preparation",
  );
  return XLSX.write(wb, { type: "array", bookType: "xlsx" });
}
export function save(bytes: ArrayBuffer, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  a.download = name + ".xlsx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function openBook(file: File) {
  if (file.size > 5_000_000 || !file.name.toLowerCase().endsWith(".xlsx"))
    throw Error("Choose an .xlsx file under 5 MB.");
  const bytes = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(bytes);
  const entries = Object.keys(zip.files);
  if (
    entries.length > 350 ||
    entries.some((path) => /vbaProject|externalLinks|embeddings/i.test(path)) ||
    entries.reduce(
      (n, k) => n + Number((zip.files[k] as any)._data?.uncompressedSize ?? 0),
      0,
    ) > 30000000
  )
    throw Error(
      "Use a plain workbook without external links, macros or embedded files.",
    );
  const book = XLSX.read(bytes, {
    type: "array",
    cellFormula: true,
    cellText: true,
    cellNF: true,
    sheetRows: 5002,
  });
  return { book, zip };
}
export async function importRows(file: File): Promise<string[][]> {
  if (file.size > 5000000) throw Error("Use a file under 5 MB.");
  if (/\.csv$/i.test(file.name)) {
    const result = Papa.parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
    });
    if (result.errors.length)
      throw Error("Check CSV quoting and column counts.");
    return result.data;
  }
  const { book } = await openBook(file);
  const sheet = book.Sheets[book.SheetNames[0]];
  const range = XLSX.utils.decode_range(
    sheet?.["!fullref"] || sheet?.["!ref"] || "A1",
  );
  if (range.e.r > 5000 || range.e.c > 90)
    throw Error(
      "Use a results sheet with at most 5,000 data rows and 91 columns.",
    );
  for (const addr of Object.keys(sheet)) {
    if (addr.startsWith("!")) continue;
    const c = sheet[addr];
    if (
      c.f ||
      c.t === "e" ||
      (c.t === "n" &&
        (!Number.isSafeInteger(c.v) || /[eE][+-]/.test(c.w ?? "")))
    )
      throw Error("Paste identifiers as text. Check cell " + addr + ".");
  }
  return XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: true,
  });
}
// Only change data cells in the original worksheet. Keep the portal's other sheets and validation rules intact.
export async function fillOriginal(
  file: File,
  mode: Mode,
  staff: Employee[],
  company: number,
) {
  const { book, zip } = await openBook(file);
  const sheet = book.Sheets[book.SheetNames[0]];
  const range = XLSX.utils.decode_range(sheet?.["!ref"] || "A1");
  if (range.e.c > 100 || range.s.r > 20 || book.Workbook?.WBProps?.date1904)
    throw Error("Unsupported template layout or date system.");
  const data = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
    range: { s: { r: 0, c: 0 }, e: { r: 20, c: range.e.c } },
  });
  const top = data.findIndex((row) =>
    ["idnumber", "firstname", "surname"].every((k) =>
      row.map(canonical).includes(k),
    ),
  );
  if (top < 0)
    throw Error(
      "The first sheet must have employee ID, first name and surname headings.",
    );
  const headers = data[top].map(canonical);
  if (
    mode === "zimra" &&
    !fields.zimra.every((h, i) => headers[i] === canonical(h))
  )
    throw Error("This does not match the TaRMS employee registration layout.");
  if (
    mode === "nssa" &&
    (!headers.includes("dob") ||
      !headers.includes("startdate") ||
      !headers.includes("sex") ||
      headers.some((k) => /earnings|contribution/.test(k)))
  )
    throw Error(
      "Choose the NSSA employee details workbook, not a P4 contributions file.",
    );
  const xml = async (path: string) => {
    const body = await zip.file(path)?.async("string");
    if (!body || /<!DOCTYPE/i.test(body))
      throw Error("Unsupported workbook structure.");
    const doc = new DOMParser().parseFromString(body, "application/xml");
    if (doc.getElementsByTagName("parsererror").length)
      throw Error("Unreadable workbook XML.");
    return doc;
  };
  const root = await xml("xl/workbook.xml");
  const rel = root
    .getElementsByTagNameNS("*", "sheet")[0]
    ?.getAttribute("r:id");
  const path =
    Array.from(
      (await xml("xl/_rels/workbook.xml.rels")).getElementsByTagNameNS(
        "*",
        "Relationship",
      ),
    )
      .find((x) => x.getAttribute("Id") === rel)
      ?.getAttribute("Target") || "";
  const target = path.startsWith("/") ? path.slice(1) : "xl/" + path;
  if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(target))
    throw Error("Unsupported employee sheet.");
  const doc = await xml(target),
    container = doc.getElementsByTagNameNS("*", "sheetData")[0];
  const elem = (n: string) => doc.createElementNS(container.namespaceURI, n);
  const rows = new Map(
    Array.from(container.children).map((r) => [Number(r.getAttribute("r")), r]),
  );
  const sample = rows.get(top + 2)?.cloneNode(true) as Element | undefined;
  if (
    Array.from(rows).some(
      ([i, r]) =>
        i > top + 1 &&
        Array.from(r.children).some(
          (c) =>
            !!c.textContent?.trim() ||
            c.getElementsByTagNameNS("*", "f").length,
        ),
    )
  )
    throw Error(
      "Please use a blank template with no existing employee rows or formulas in the data area.",
    );
  const manual = new Set<string>();
  staff.forEach((e, i) => {
    const record = values(e, company, mode),
      nr = top + 2 + i;
    const row =
      rows.get(nr) ?? (sample?.cloneNode(true) as Element) ?? elem("row");
    row.setAttribute("r", String(nr));
    if (!row.parentNode)
      container.insertBefore(
        row,
        Array.from(container.children).find(
          (r) => Number(r.getAttribute("r")) > nr,
        ) ?? null,
      );
    const cells = new Map(
      Array.from(row.children).map((c) => [
        XLSX.utils.decode_col((c.getAttribute("r") || "").replace(/\d/g, "")),
        c,
      ]),
    );
    headers.forEach((k, j) => {
      const v = compact(record[k]);
      if (!v && k && k !== "enddate" && k !== "middlename")
        manual.add(data[top][j]);
      if (!v) return;
      const cell = cells.get(j) ?? elem("c");
      cell.replaceChildren();
      if (dateField(k)) {
        if (!Number.isFinite(excelDate(v)))
          throw Error("Invalid date for " + e.employeeNumber);
        cell.setAttribute("t", "n");
        const val = elem("v");
        val.textContent = String(excelDate(v));
        cell.append(val);
      } else {
        cell.setAttribute("t", "inlineStr");
        const inline = elem("is"),
          text = elem("t");
        text.textContent = v;
        inline.append(text);
        cell.append(inline);
      }
      cells.set(j, cell);
    });
    row.replaceChildren();
    for (const [j, c] of [...cells].sort((a, b) => a[0] - b[0])) {
      c.setAttribute("r", XLSX.utils.encode_col(j) + nr);
      row.append(c);
    }
  });
  range.e.r = Math.max(range.e.r, top + staff.length);
  doc
    .getElementsByTagNameNS("*", "dimension")[0]
    ?.setAttribute("ref", XLSX.utils.encode_range(range));
  zip.file(target, new XMLSerializer().serializeToString(doc));
  return {
    bytes: await zip.generateAsync({
      type: "arraybuffer",
      compression: "DEFLATE",
    }),
    manual: [...manual],
  };
}
