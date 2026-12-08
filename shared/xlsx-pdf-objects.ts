import type JSZip from "jszip";
import * as XLSX from "xlsx";

const CFB = XLSX.CFB ?? Reflect.get(XLSX, "default")?.CFB;

const officeRelationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
const drawingNamespace = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const compatibilityNamespace = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const packagerClass = "0c00030000000000c000000000000046";
const componentInfo = Uint8Array.from(
  "0100feff030a0000ffffffff0c00030000000000c0000000000000460c0000004f4c45205061636b6167650000000000080000005061636b61676500f439b271000000000000000000000000".match(/../g)!,
  (byte) => parseInt(byte, 16),
);

function uint32(value: number) {
  const buffer = new Uint8Array(4);
  new DataView(buffer.buffer).setUint32(0, value, true);
  return buffer;
}

function concatBytes(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function packagePdf(filename: string, pdf: Uint8Array): Uint8Array {
  const path = new TextEncoder().encode(filename + "\0");
  const unicodePath = new Uint8Array(filename.length * 2);
  const view = new DataView(unicodePath.buffer);
  for (let i = 0; i < filename.length; i++) view.setUint16(i * 2, filename.charCodeAt(i), true);
  const unicodeField = concatBytes([uint32(filename.length), unicodePath]);
  // Packager native stream: label, original path, temporary path, PDF and Unicode paths.
  const native = concatBytes([
    Uint8Array.of(2, 0), path, path, Uint8Array.of(0, 0, 3, 0),
    uint32(path.length), path, uint32(pdf.length), pdf,
    unicodeField, unicodeField, unicodeField,
  ]);
  const compound = CFB.utils.cfb_new({ CLSID: packagerClass });
  CFB.utils.cfb_add(compound, "\x01CompObj", componentInfo);
  CFB.utils.cfb_add(compound, "\x01Ole10Native", concatBytes([uint32(native.length), native]));
  return CFB.write(compound, { type: "array" });
}

export type ZimraDocumentPlacement = { invoiceId: number; filename: string; row: number; column: number };
type PdfObject = Omit<ZimraDocumentPlacement, "invoiceId"> & { pdf: Uint8Array };

function relationship(id: string, type: string, target: string) {
  return `<Relationship Id="${id}" Type="${officeRelationships}/${type}" Target="${target}"/>`;
}

export async function embedPdfObjects(workbook: JSZip, files: PdfObject[]) {
  if (!files.length) return;
  const sheetPath = "xl/worksheets/sheet1.xml";
  const sheet = await workbook.file(sheetPath)!.async("string");
  const sheetRelsPath = "xl/worksheets/_rels/sheet1.xml.rels";
  const sheetRels = await workbook.file(sheetRelsPath)!.async("string");
  let relationships = relationship("rId2", "drawing", "../drawings/drawing1.xml") +
    relationship("rId3", "vmlDrawing", "../drawings/vmlDrawing1.vml") +
    relationship("rId4", "image", "../media/pdf.png");
  const objects: string[] = [];
  const drawingShapes: string[] = [];
  const vmlShapes: string[] = [];

  for (const [index, file] of files.entries()) {
    const shape = 1025 + index;
    const relation = `rId${index + 5}`;
    const part = `oleObject${index + 1}.bin`;
    workbook.file(`xl/embeddings/${part}`, packagePdf(file.filename, file.pdf));
    relationships += relationship(relation, "oleObject", `../embeddings/${part}`);

    // Both Excel's modern drawing and its legacy icon refer to the same OLE shape.
    const marker = (x: number, y: number) =>
      `<xdr:col>${file.column}</xdr:col><xdr:colOff>${x * 9525}</xdr:colOff><xdr:row>${file.row}</xdr:row><xdr:rowOff>${y * 9525}</xdr:rowOff>`;
    const from = marker(8, 6);
    const to = marker(112, 50);
    const object = `<oleObject progId="Packager Shell Object" shapeId="${shape}" r:id="${relation}"`;
    objects.push(`<mc:AlternateContent><mc:Choice Requires="x14">${object}><objectPr defaultSize="0" r:id="rId4"><anchor moveWithCells="1"><from>${from}</from><to>${to}</to></anchor></objectPr></oleObject></mc:Choice><mc:Fallback>${object}/></mc:Fallback></mc:AlternateContent>`);
    drawingShapes.push(`<mc:AlternateContent><mc:Choice Requires="a14"><xdr:twoCellAnchor editAs="oneCell"><xdr:from>${from}</xdr:from><xdr:to>${to}</xdr:to><xdr:sp><xdr:nvSpPr><xdr:cNvPr id="${shape}" name="Embedded PDF ${index + 1}" hidden="1"><a:extLst><a:ext uri="{63B3BB69-23CF-44E3-9099-C40C66FF867C}"><a14:compatExt spid="_x0000_s${shape}"/></a:ext></a:extLst></xdr:cNvPr><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:sp><xdr:clientData/></xdr:twoCellAnchor></mc:Choice><mc:Fallback/></mc:AlternateContent>`);
    vmlShapes.push(`<v:shape id="_x0000_s${shape}" type="#_x0000_t75" style="position:absolute;width:78pt;height:33pt;z-index:${index + 1}"><v:imagedata o:relid="rId1" o:title=""/><x:ClientData ObjectType="Pict"><x:SizeWithCells/><x:Anchor>${file.column}, 8, ${file.row}, 6, ${file.column}, 112, ${file.row}, 50</x:Anchor><x:CF>Pict</x:CF><x:AutoPict/></x:ClientData></v:shape>`);
  }

  workbook.file(sheetRelsPath, sheetRels.replace("</Relationships>", relationships + "</Relationships>"));
  workbook.file("xl/drawings/drawing1.xml",
    `<xdr:wsDr xmlns:xdr="${drawingNamespace}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" xmlns:mc="${compatibilityNamespace}" mc:Ignorable="a14">${drawingShapes.join("")}</xdr:wsDr>`);
  const idMap = Array.from({ length: Math.ceil(files.length / 1024) }, (_, index) => index + 1).join(",");
  workbook.file("xl/drawings/vmlDrawing1.vml",
    `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${idMap}"/></o:shapelayout><v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" filled="f" stroked="f" path="m0,0l0,21600,21600,21600,21600,0xe"><v:path o:extrusionok="f" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>${vmlShapes.join("")}</xml>`);
  workbook.file("xl/drawings/_rels/vmlDrawing1.vml.rels",
    `<Relationships xmlns="${packageRelationships}">${relationship("rId1", "image", "../media/pdf.png")}</Relationships>`);
  const contentTypes = await workbook.file("[Content_Types].xml")!.async("string");
  const overrides = files.map((_, index) => `<Override PartName="/xl/embeddings/oleObject${index + 1}.bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/>`).join("");
  workbook.file("[Content_Types].xml", contentTypes.replace("</Types>",
    '<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>' +
    '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' +
    overrides + "</Types>",
  ));
  workbook.file(sheetPath, sheet.replace("</worksheet>",
    `<drawing r:id="rId2"/><legacyDrawing r:id="rId3"/><oleObjects>${objects.join("")}</oleObjects></worksheet>`));
}
