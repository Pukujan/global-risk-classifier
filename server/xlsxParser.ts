import AdmZip from "adm-zip";

export interface XlsxSheetData {
  name: string;
  rows: string[][];
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    const code = upper.charCodeAt(i);
    if (code < 65 || code > 90) break;
    idx = idx * 26 + (code - 64);
  }
  return Math.max(0, idx - 1);
}

function colIndexToLetters(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function readZipEntryText(zip: AdmZip, entryPath: string): string | null {
  const normalized = entryPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const entry =
    zip.getEntry(normalized) ??
    zip.getEntries().find((e) => e.entryName.replace(/\\/g, "/").toLowerCase() === normalized.toLowerCase());
  if (!entry || entry.isDirectory) return null;
  return entry.getData().toString("utf8");
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const out: string[] = [];
  const siMatches = xml.match(/<si\b[^>]*>[\s\S]*?<\/si>|<si\b[^>]*\/>/g) ?? [];
  for (const si of siMatches) {
    const parts: string[] = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let m: RegExpExecArray | null;
    while ((m = tRe.exec(si)) !== null) {
      parts.push(decodeXmlEntities(m[1]));
    }
    out.push(parts.join(""));
  }
  return out;
}

function getAttr(tagAttrs: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const m = tagAttrs.match(re);
  if (!m) return null;
  return decodeXmlEntities(m[1] ?? m[2] ?? "");
}

function normalizeSheetTarget(rawTarget: string): string {
  const cleaned = rawTarget.replace(/\\/g, "/").replace(/^\/+/, "");
  if (cleaned.toLowerCase().startsWith("xl/")) return cleaned;
  return `xl/${cleaned}`;
}

function resolveSheetEntries(zip: AdmZip): Array<{ name: string; path: string }> {
  const workbookXml = readZipEntryText(zip, "xl/workbook.xml");
  const relsXml = readZipEntryText(zip, "xl/_rels/workbook.xml.rels");

  const relTargets = new Map<string, string>();
  if (relsXml) {
    const relRe = /<Relationship\b([^>]*)\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = relRe.exec(relsXml)) !== null) {
      const id = getAttr(m[1], "Id");
      const target = getAttr(m[1], "Target");
      const type = getAttr(m[1], "Type") ?? "";
      if (!id || !target) continue;
      if (type && !type.toLowerCase().includes("worksheet")) continue;
      relTargets.set(id, normalizeSheetTarget(target));
    }
  }

  const resolved: Array<{ name: string; path: string }> = [];
  if (workbookXml) {
    const sheetRe = /<sheet\b([^>]*)\/?>/g;
    let m: RegExpExecArray | null;
    let fallbackIdx = 1;
    while ((m = sheetRe.exec(workbookXml)) !== null) {
      const attrs = m[1];
      const name = getAttr(attrs, "name") ?? `Sheet${fallbackIdx}`;
      const rid = getAttr(attrs, "r:id") ?? getAttr(attrs, "id");
      const targetPath = (rid && relTargets.get(rid)) || `xl/worksheets/sheet${fallbackIdx}.xml`;
      resolved.push({ name, path: targetPath });
      fallbackIdx += 1;
    }
  }

  if (resolved.length > 0) return resolved;

  return zip
    .getEntries()
    .filter((e) => !e.isDirectory && /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.entryName.replace(/\\/g, "/")))
    .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }))
    .map((e, idx) => ({ name: `Sheet${idx + 1}`, path: e.entryName.replace(/\\/g, "/") }));
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml)) !== null) {
    const rowBody = rowMatch[2] ?? "";
    if (!rowBody) continue;
    const cells: string[] = [];
    let nextCol = 0;

    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowBody)) !== null) {
      const attrs = cellMatch[1] ?? "";
      const body = cellMatch[2] ?? "";
      const cellRef = getAttr(attrs, "r");
      let colIdx = nextCol;
      if (cellRef) {
        const letters = cellRef.match(/^[A-Za-z]+/)?.[0];
        if (letters) colIdx = colLettersToIndex(letters);
      }
      nextCol = colIdx + 1;

      while (cells.length <= colIdx) cells.push("");

      const cellType = (getAttr(attrs, "t") ?? "").trim();
      let value = "";

      if (cellType === "inlineStr") {
        const parts: string[] = [];
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRe.exec(body)) !== null) {
          parts.push(decodeXmlEntities(tm[1]));
        }
        value = parts.join("");
      } else {
        const vMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : "";
        if (cellType === "s") {
          const sIdx = Number.parseInt(rawV, 10);
          value = Number.isFinite(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : "";
        } else if (cellType === "b") {
          value = rawV === "1" ? "TRUE" : rawV === "0" ? "FALSE" : rawV;
        } else if (cellType === "str") {
          value = rawV;
        } else {
          value = rawV;
        }
      }

      cells[colIdx] = value.trim();
    }

    while (cells.length > 0 && cells[cells.length - 1] === "") {
      cells.pop();
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  while (rows.length > 0 && rows[rows.length - 1].every((c) => !c)) {
    rows.pop();
  }
  return rows;
}

/**
 * Parses an OOXML .xlsx workbook buffer using adm-zip with zero external spreadsheet dependencies.
 */
export function parseXlsxBuffer(buffer: Buffer): XlsxSheetData[] {
  const zip = new AdmZip(buffer);
  const sharedStrings = parseSharedStrings(readZipEntryText(zip, "xl/sharedStrings.xml"));
  const sheetEntries = resolveSheetEntries(zip);
  const sheets: XlsxSheetData[] = [];

  for (const entry of sheetEntries) {
    const xml = readZipEntryText(zip, entry.path);
    if (!xml) continue;
    sheets.push({
      name: entry.name,
      rows: parseWorksheetRows(xml, sharedStrings),
    });
  }

  return sheets;
}

function escapeCsvCell(value: string): string {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function sheetToCsv(sheet: XlsxSheetData): string {
  return sheet.rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
}

function sanitizeSheetName(name: string, index: number): string {
  const cleaned = name.replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 31);
  return cleaned || `Sheet${index + 1}`;
}

/**
 * Builds a spec-valid OOXML .xlsx workbook buffer (opens cleanly in Excel, Numbers, Google Sheets, and parseXlsxBuffer).
 */
export function buildXlsxBuffer(
  sheets: Array<{ name: string; rows: Array<Array<string | number | null | undefined>> }>
): Buffer {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: "Sheet1", rows: [] }];
  const zip = new AdmZip();

  const sheetOverrides = safeSheets
    .map(
      (_s, idx) =>
        `  <Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("\n");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheetOverrides}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetDefs = safeSheets
    .map(
      (s, idx) =>
        `    <sheet name="${escapeXml(sanitizeSheetName(s.name, idx))}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
    )
    .join("\n");

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetDefs}
  </sheets>
</workbook>`;

  const sheetRels = safeSheets
    .map(
      (_s, idx) =>
        `  <Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join("\n");

  const stylesRelId = safeSheets.length + 1;
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetRels}
  <Relationship Id="rId${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  zip.addFile("[Content_Types].xml", Buffer.from(contentTypesXml, "utf8"));
  zip.addFile("_rels/.rels", Buffer.from(rootRelsXml, "utf8"));
  zip.addFile("xl/workbook.xml", Buffer.from(workbookXml, "utf8"));
  zip.addFile("xl/_rels/workbook.xml.rels", Buffer.from(workbookRelsXml, "utf8"));
  zip.addFile("xl/styles.xml", Buffer.from(stylesXml, "utf8"));

  safeSheets.forEach((sheet, sheetIdx) => {
    const rowXmlParts: string[] = [];
    sheet.rows.forEach((row, rIdx) => {
      const rowNum = rIdx + 1;
      const styleAttr = rIdx === 0 ? ' s="1"' : "";
      const cellXmlParts: string[] = [];
      row.forEach((rawVal, cIdx) => {
        if (rawVal === null || rawVal === undefined || rawVal === "") return;
        const cellRef = `${colIndexToLetters(cIdx)}${rowNum}`;
        if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
          cellXmlParts.push(`<c r="${cellRef}"${styleAttr}><v>${rawVal}</v></c>`);
        } else {
          const strVal = String(rawVal);
          const preserveSpace = /^\s|\s$/.test(strVal) ? ' xml:space="preserve"' : "";
          cellXmlParts.push(
            `<c r="${cellRef}" t="inlineStr"${styleAttr}><is><t${preserveSpace}>${escapeXml(strVal)}</t></is></c>`
          );
        }
      });
      if (cellXmlParts.length > 0) {
        rowXmlParts.push(`    <row r="${rowNum}">${cellXmlParts.join("")}</row>`);
      }
    });

    const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
${rowXmlParts.join("\n")}
  </sheetData>
</worksheet>`;
    zip.addFile(`xl/worksheets/sheet${sheetIdx + 1}.xml`, Buffer.from(worksheetXml, "utf8"));
  });

  return zip.toBuffer();
}
