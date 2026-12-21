import path from "node:path";
import AdmZip from "adm-zip";
import { extractText } from "unpdf";
import { octoClient, getOctoConfig } from "./octoClient.js";
import { JURISDICTION_ATLAS } from "./catalog.js";
import {
  inferProductsFromQuestion,
  inferStopsFromQuestion,
} from "./knowledgeGuide.js";
import {
  getAllDatasetManifests,
  getSanctionsCoverageStatus,
  queryEffectiveLaneTariffs,
  screenEntitiesLocally,
} from "./prefetchPipeline.js";
import { parseXlsxBuffer, sheetToCsv } from "./xlsxParser.js";
import type {
  ClarifyingFacts,
  ProductSpec,
  RouteStop,
  RouteStopRole,
} from "./types.js";

export type IngestedFileKind =
  | "pdf"
  | "image"
  | "spreadsheet"
  | "text"
  | "zip"
  | "other";

export interface IngestedFileSummary {
  name: string;
  kind: IngestedFileKind;
  sizeBytes: number;
  fromArchive?: string;
  status: "read" | "skipped" | "error";
  excerpt: string;
  pageCount?: number;
  sheetCount?: number;
  rowCount?: number;
}

export interface ExtractedProjectPart {
  name: string;
  originCountry?: string;
  supplier?: string;
  hsCode?: string;
  partNumber?: string;
  notes?: string;
  quantity?: number;
  subAssembly?: string;
  sourceFile?: string;
  sourceSheet?: string;
  rowNumber?: number;
  sanctionsVerdict?: "confirmed_match" | "potential_match" | "clear" | "not_screened";
  sanctionsProgram?: string;
  matchedEntityName?: string;
  dutyPct?: number | null;
  dutyDestination?: string;
  dutyFtaPct?: number | null;
  dutyFtaProgram?: string | null;
  dutyCitation?: string;
}

export interface ExtractedCertificateRecord {
  standard: string;
  modelNumber: string | null;
  accreditationLab: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  sourceFile?: string;
  pageNumber?: number;
}

export interface BomSanctionsHitSummary {
  partName: string;
  partNumber?: string;
  supplier: string;
  originCountry?: string;
  rowNumber?: number;
  sourceSheet?: string;
  verdict: "confirmed_match" | "potential_match";
  matchedEntityName: string;
  program: string;
}

export interface BomScreeningSummary {
  totalParts: number;
  uniqueSuppliers: number;
  uniqueHsCodes: number;
  origins: Record<string, number>;
  sanctionsHitsCount: number;
  confirmedSanctionsHitsCount: number;
  reviewSanctionsHitsCount: number;
  sanctionsHits: BomSanctionsHitSummary[];
  expiredCertificatesCount: number;
  missingHsCount: number;
  dutyDestination: string;
  dutiesMatchedCount: number;
  highDutyPartsCount: number;
  maxDutyPct: number | null;
  avgDutyPct: number | null;
  topDutyParts: Array<{
    partName: string;
    partNumber?: string;
    originCountry?: string;
    hsCode?: string;
    rowNumber?: number;
    dutyPct: number;
    ftaPct?: number | null;
    ftaProgram?: string | null;
  }>;
}

export interface CopilotTourStep {
  id: string;
  station: "blueprint" | "globe" | "multichain" | "analytics" | "chat";
  workspace: "blueprint" | "globe" | "graph" | "analytics";
  title: string;
  narration: string;
  highlightPartName?: string;
}

export interface ProjectIngestResult {
  projectTitle: string;
  productSpec: ProductSpec | null;
  routeStops: RouteStop[];
  extractedParts: ExtractedProjectPart[];
  certificatesFound: string[];
  extractedCertificates: ExtractedCertificateRecord[];
  gapsAndRisks: string[];
  summaryMarkdown: string;
  documentContext: string;
  filesProcessed: IngestedFileSummary[];
  tourSteps: CopilotTourStep[];
  liveAnalyzed: boolean;
  bomScreeningSummary?: BomScreeningSummary;
  indexedPageCount?: number;
}

export interface RawUploadedFile {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

const MAX_ARCHIVE_FILES = 100;
const MAX_RAW_PARSE_CHARS = 1_500_000;
const MAX_LLM_CONTEXT = 24_000;
const MAX_CHAT_CONTEXT = 24_000;
const MAX_IMAGES_FOR_VISION = 4;

const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".yaml",
  ".yml",
  ".xml",
  ".html",
  ".htm",
  ".bom",
  ".log",
]);

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const VALID_JURISDICTION_IDS = new Set(JURISDICTION_ATLAS.map((j) => j.id));

function classifyFileKind(filename: string, mime = ""): IngestedFileKind {
  const ext = path.extname(filename).toLowerCase();
  const m = mime.toLowerCase();
  if (ext === ".zip" || m.includes("zip")) return "zip";
  if (ext === ".pdf" || m.includes("pdf")) return "pdf";
  if (IMAGE_EXTENSIONS.has(ext) || m.startsWith("image/")) return "image";
  if (
    ext === ".csv" ||
    ext === ".tsv" ||
    ext === ".bom" ||
    ext === ".xlsx" ||
    ext === ".xls" ||
    m.includes("spreadsheetml") ||
    m === "application/vnd.ms-excel"
  ) {
    return "spreadsheet";
  }
  if (TEXT_EXTENSIONS.has(ext) || m.startsWith("text/") || m.includes("json")) {
    return "text";
  }
  return "other";
}

function shouldSkipArchivePath(entryName: string): boolean {
  const normalized = entryName.replace(/\\/g, "/");
  if (!normalized || normalized.endsWith("/")) return true;
  const parts = normalized.split("/");
  for (const part of parts) {
    if (
      !part ||
      part === "__MACOSX" ||
      part === "node_modules" ||
      part === ".git" ||
      part.toUpperCase() === "ANSWER_KEY.MD" ||
      part.startsWith(".")
    ) {
      return true;
    }
  }
  return false;
}

function guessImageMime(filename: string, fallback = "image/jpeg"): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  return fallback;
}

async function analyzeImageWithVision(
  filename: string,
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  const cfg = getOctoConfig();
  if (!cfg.vaultItemMistral) {
    return `Photo uploaded (${filename}). Connect live vision analysis to inspect markings and parts visually.`;
  }
  if (buffer.byteLength > 4 * 1024 * 1024) {
    return `Photo uploaded (${filename}, large file).`;
  }
  const dataUrl = `data:${guessImageMime(filename, mimeType)};base64,${buffer.toString("base64")}`;
  const models = ["pixtral-12b-2409", "mistral-small-latest"];
  for (const model of models) {
    try {
      const r = await octoClient.callViaVaultProxy<{
        choices?: Array<{ message?: { content?: string } }>;
      }>({
        itemId: cfg.vaultItemMistral,
        targetUrl: "https://api.mistral.ai/v1/chat/completions",
        body: {
          model,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Inspect this uploaded project image (${filename}). Briefly identify: 1) What product, part, diagram, or certificate is shown, 2) Any visible markings, model numbers, safety marks (CE, UL, FCC, RoHS, BIS, etc.), materials, or country-of-origin labels, 3) Any visible supply-chain or compliance clues. Be concise and factual (max 120 words). Do not guess facts that aren't visible.`,
                },
                {
                  type: "image_url",
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
          temperature: 0.15,
          max_tokens: 320,
        },
        timeoutMs: 22000,
      });
      const text = r.data?.choices?.[0]?.message?.content?.trim();
      if (r.ok && text) return text;
    } catch {
      // Try next model
    }
  }
  return `Photo uploaded (${filename}). Visual inspection was temporarily unavailable.`;
}

function parseDelimitedRow(line: string, delimiter: "," | "\t"): string[] {
  if (delimiter === "\t") {
    return line.split("\t").map((cell) => cell.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
  }
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeCertDateIso(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const iso = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso?.[1]) return iso[1];
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

function extractCertsFromBlock(
  blockText: string,
  sourceFile?: string,
  pageNumber?: number
): ExtractedCertificateRecord[] {
  const certs: ExtractedCertificateRecord[] = [];
  const seenStandards = new Set<string>();

  const normalizeStandardCode = (raw: string): string =>
    raw
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase()
      .replace(/^(UL|UN|IEC|ISO|EN)\s*(\d)/, "$1 $2");

  const stdRe =
    /\b(UL\s*\d{3,5}|UN\s*38\.3|IEC\s*\d{4,5}(?:-\d+)?|ISO\s*\d{4,5}(?:-\d+)?|EU\s*2023\/1542|EU\s*2024\/1689|EN\s*\d{4,5}|FCC\s*Part\s*\d+|CE(?:\s+Marking)?|RoHS|REACH)\b/gi;
  const declaredLineMatch = blockText.match(
    /^(?:Certificate\s+)?Standard\s*:\s*([^\n]+)$/im
  );
  const declaredStandards = declaredLineMatch
    ? Array.from(declaredLineMatch[1].matchAll(stdRe)).map((m) =>
        normalizeStandardCode(m[1])
      )
    : [];
  const standardMatches =
    declaredStandards.length > 0
      ? declaredStandards
      : Array.from(blockText.matchAll(stdRe)).map((m) =>
          normalizeStandardCode(m[1])
        );

  const modelMatch = blockText.match(
    /(?:Covered\s+Model|Model\s*(?:No\.?|Number|#)?|Product\s+Model)[:\s]+([A-Z0-9][A-Z0-9._-]{2,40})/i
  );
  const labMatch = blockText.match(
    /(?:Testing\s+Lab(?:oratory)?|Accredited\s+(?:Lab|By)|Accreditation\s+Lab|Issued\s+By|Notified\s+Body)[:\s]+([^\n|;]{3,70}?)(?=\s*(?:\||Issue\s+Date|Expiry|Valid\s+Until|Model|$))/i
  );
  const issueMatch = blockText.match(
    /(?:Issue\s+Date|Issued\s+On|Date\s+of\s+Issue)[:\s]+(\d{4}-\d{2}-\d{2}|[A-Za-z]+\s+\d{1,2},\s+\d{4})/i
  );
  const expiryMatch = blockText.match(
    /(?:Expiry\s+Date|Expiration\s+Date|Valid\s+Until|Expires)[:\s]+(\d{4}-\d{2}-\d{2}|[A-Za-z]+\s+\d{1,2},\s+\d{4})/i
  );

  for (const std of standardMatches) {
    if (seenStandards.has(std)) continue;
    seenStandards.add(std);
    certs.push({
      standard: std,
      modelNumber: modelMatch?.[1]?.trim() ?? null,
      accreditationLab: labMatch?.[1]?.trim() ?? null,
      issueDate: issueMatch?.[1]?.trim() ?? null,
      expiryDate: expiryMatch?.[1]?.trim() ?? null,
      ...(sourceFile ? { sourceFile } : {}),
      ...(pageNumber !== undefined ? { pageNumber } : {}),
    });
  }

  return certs;
}

function splitIntoPageBlocks(
  text: string
): Array<{ pageNumber?: number; text: string }> {
  const markerRe = /(?:^|\n)---\s*PAGE\s+(\d+)\s*---(?:\n|$)/gi;
  const matches = Array.from(text.matchAll(markerRe));
  if (matches.length === 0) {
    return [{ text }];
  }
  const blocks: Array<{ pageNumber?: number; text: string }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const pageNum = Number.parseInt(m[1], 10);
    const startIdx = (m.index ?? 0) + m[0].length;
    const endIdx = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
    const body = text.slice(startIdx, endIdx).trim();
    if (body) {
      blocks.push({
        pageNumber: Number.isFinite(pageNum) ? pageNum : undefined,
        text: body,
      });
    }
  }
  return blocks.length > 0 ? blocks : [{ text }];
}

function parseQuantity(raw: string): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/,/g, "").trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

export function extractStructuredPdfFields(
  rawText: string,
  sourceFile?: string
): {
  extractedCertificates: ExtractedCertificateRecord[];
  bomParts: ExtractedProjectPart[];
} {
  // Strip wrapper headers like "[PDF: ul2271-valid.pdf]" so filenames never pollute standard matches
  // Preserve [SHEET: ...] and --- PAGE N --- markers for accurate sheet/page attribution
  const normalized = rawText
    .replace(/\r/g, "")
    .replace(/^\[(?:PDF|FILE|USER NOTE|IMAGE)[^\]]*\][^\n]*$/gim, "")
    .trim();

  const certs: ExtractedCertificateRecord[] = [];
  const seenCertKeys = new Set<string>();
  const pageBlocks = splitIntoPageBlocks(normalized);
  for (const block of pageBlocks) {
    const blockCerts = extractCertsFromBlock(block.text, sourceFile, block.pageNumber);
    for (const c of blockCerts) {
      const key = `${c.standard}|${c.modelNumber ?? ""}|${c.expiryDate ?? ""}|${c.pageNumber ?? ""}`;
      if (!seenCertKeys.has(key)) {
        seenCertKeys.add(key);
        certs.push(c);
      }
    }
  }

  const bomParts: ExtractedProjectPart[] = [];
  const seenParts = new Set<string>();
  const pushPart = (part: ExtractedProjectPart) => {
    const key = (part.partNumber ? `${part.partNumber}|${part.name}` : part.name).toLowerCase();
    if (!part.name || seenParts.has(key)) return;
    seenParts.add(key);
    bomParts.push(part);
  };

  const lines = normalized
    .split(/\n+|(?=\b(?:Part(?:\s+Name)?|Component):\s)/g)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (/^\[SHEET:\s*.+\]$/i.test(line) || /^---\s*PAGE\s+\d+\s*---$/i.test(line)) {
      continue;
    }
    // Skip CSV/TSV header rows so the key-value PDF regex never parses "Part Name,Origin..." as a part
    if (/^(?:#|no\.?|part|component|item|description)\b[^:|]*[,\t]/i.test(line) && !line.includes(":")) {
      continue;
    }

    // 1. Key-value row: "Part: Servo Actuator | Origin: CN | Supplier: Shenzhen Motion Co. | HS: 8479.50.00.00"
    const kvPart = line.match(
      /(?:Part(?:\s+Name)?|Component|Item)\s*:\s*([^|;]+?)(?=\s*(?:\||;|Origin|Supplier|HS|$))/i
    );
    if (kvPart?.[1]) {
      const partName = kvPart[1].trim();
      const origin = line.match(/Origin(?:\s+Country)?[:\s]+([^|;]+?)(?=\s*(?:\||;|Supplier|HS|$))/i)?.[1]?.trim();
      const supplier = line.match(/Supplier[:\s]+([^|;]+?)(?=\s*(?:\||;|Origin|HS|$))/i)?.[1]?.trim();
      const hs = line.match(/HS(?:\s*Code)?[:\s]+(\d{4}(?:[.\s]?\d{2}){1,3})/i)?.[1]?.replace(/\s+/g, "");
      pushPart({
        name: partName,
        ...(origin ? { originCountry: origin } : {}),
        ...(supplier ? { supplier } : {}),
        ...(hs ? { hsCode: hs } : {}),
        ...(sourceFile ? { sourceFile } : {}),
      });
      continue;
    }

    // 2. Pipe-delimited BOM table row: "1 | Stepper Driver | CN | Acme Motion Ltd | 8504.40.95"
    if (line.includes("|")) {
      const cells = line.split("|").map((c) => c.trim()).filter(Boolean);
      if (
        cells.length >= 3 &&
        !/^(?:#|no\.?|part|component|item)$/i.test(cells[0]) &&
        !/^(?:origin|supplier|hs)/i.test(cells[1])
      ) {
        const startIdx = /^\d+$/.test(cells[0]) ? 1 : 0;
        const partName = cells[startIdx];
        const originCountry = cells[startIdx + 1];
        const supplier = cells[startIdx + 2];
        const hsCandidate = cells.find((c) => /^\d{4}(?:\.\d{2}){1,3}$|^\d{6,10}$/.test(c));
        pushPart({
          name: partName,
          ...(originCountry ? { originCountry } : {}),
          ...(supplier && supplier !== hsCandidate ? { supplier } : {}),
          ...(hsCandidate ? { hsCode: hsCandidate } : {}),
          ...(sourceFile ? { sourceFile } : {}),
        });
      }
    }
  }

  // 3. Standard CSV / TSV / XLSX BOM spreadsheet parsing (RFC-4180 quoted field support + [SHEET: name] tracking)
  let activeSheet: string | undefined;
  let globalDataRow = 0;
  let activeHeader: {
    delimiter: "," | "\t";
    nameIdx: number;
    originIdx: number;
    supplierIdx: number;
    hsIdx: number;
    partNumberIdx: number;
    qtyIdx: number;
    subAssemblyIdx: number;
    notesIdx: number;
  } | null = null;

  for (const line of lines) {
    const sheetMatch = line.match(/^\[SHEET:\s*(.+?)\]$/i);
    if (sheetMatch?.[1]) {
      activeSheet = sheetMatch[1].trim();
      activeHeader = null;
      continue;
    }
    if (/^---\s*PAGE\s+\d+\s*---$/i.test(line)) {
      activeHeader = null;
      continue;
    }

    const delimiter: "," | "\t" | null = line.includes("\t")
      ? "\t"
      : line.includes(",")
      ? ","
      : null;
    if (!delimiter) {
      if (activeHeader && !line.startsWith("#")) activeHeader = null;
      continue;
    }

    const cells = parseDelimitedRow(line, delimiter);
    const normHeaders = cells.map((c) => c.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""));

    const findIdx = (patterns: RegExp[]) =>
      normHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

    const hName = findIdx([/^(?:part|part_name|component|component_name|item|item_name|description)$/]);
    const hOrigin = findIdx([/^(?:origin|origin_country|country|country_of_origin|coo)$/]);
    const hSupplier = findIdx([/^(?:supplier|vendor|manufacturer|mfr|factory)$/]);
    const hHs = findIdx([/^(?:hs|hs_code|hs6|hs8|hs10|tariff|tariff_code|hts|hts_code)$/]);
    const hPartNum = findIdx([/^(?:part_number|part_no|sku|model|model_number|mpn)$/]);
    const hQty = findIdx([/^(?:qty|quantity|count|units)$/]);
    const hSubAssembly = findIdx([/^(?:sub_assembly|subassembly|subsystem|assembly|category|section|module)$/]);
    const hNotes = findIdx([/^(?:notes|remarks|comments|spec|specification)$/]);

    const matchedCols = [hName, hOrigin, hSupplier, hHs, hPartNum, hQty, hSubAssembly].filter((i) => i >= 0).length;
    if (hName >= 0 && matchedCols >= 2) {
      activeHeader = {
        delimiter,
        nameIdx: hName,
        originIdx: hOrigin,
        supplierIdx: hSupplier,
        hsIdx: hHs,
        partNumberIdx: hPartNum,
        qtyIdx: hQty,
        subAssemblyIdx: hSubAssembly,
        notesIdx: hNotes,
      };
      continue;
    }

    if (!activeHeader || delimiter !== activeHeader.delimiter) continue;
    const partName = cells[activeHeader.nameIdx]?.trim() ?? "";
    if (!partName) continue;
    globalDataRow += 1;
    const originCountry =
      activeHeader.originIdx >= 0 ? cells[activeHeader.originIdx]?.trim() : "";
    const supplier =
      activeHeader.supplierIdx >= 0 ? cells[activeHeader.supplierIdx]?.trim() : "";
    const hsRaw =
      activeHeader.hsIdx >= 0 ? cells[activeHeader.hsIdx]?.trim() : "";
    const hsClean = hsRaw ? hsRaw.replace(/\s+/g, "") : "";
    const partNumber =
      activeHeader.partNumberIdx >= 0 ? cells[activeHeader.partNumberIdx]?.trim() : "";
    const quantity =
      activeHeader.qtyIdx >= 0 ? parseQuantity(cells[activeHeader.qtyIdx] ?? "") : undefined;
    const subAssembly =
      activeHeader.subAssemblyIdx >= 0 ? cells[activeHeader.subAssemblyIdx]?.trim() : "";
    const notes =
      activeHeader.notesIdx >= 0 ? cells[activeHeader.notesIdx]?.trim() : "";

    pushPart({
      name: partName,
      ...(originCountry ? { originCountry } : {}),
      ...(supplier ? { supplier } : {}),
      ...(hsClean ? { hsCode: hsClean } : {}),
      ...(partNumber ? { partNumber } : {}),
      ...(quantity !== undefined ? { quantity } : {}),
      ...(subAssembly ? { subAssembly } : {}),
      ...(notes ? { notes } : {}),
      ...(sourceFile ? { sourceFile } : {}),
      ...(activeSheet ? { sourceSheet: activeSheet } : {}),
      rowNumber: globalDataRow,
    });
  }

  return { extractedCertificates: certs, bomParts };
}

async function extractSingleFileContent(params: {
  name: string;
  mime: string;
  buffer: Buffer;
  fromArchive?: string;
  visionBudget: { remaining: number };
}): Promise<{ summary: IngestedFileSummary; text: string }> {
  const { name, mime, buffer, fromArchive, visionBudget } = params;
  const ext = path.extname(name).toLowerCase();
  const kind = classifyFileKind(name, mime);

  if (kind === "pdf") {
    try {
      const result = await extractText(new Uint8Array(buffer), {
        mergePages: false,
      });
      const rawPages: string[] = Array.isArray(result.text)
        ? result.text.map((p) => String(p ?? ""))
        : [String(result.text ?? "")];
      const cleanedPages = rawPages.map((p) =>
        p
          .replace(/\r/g, "")
          .replace(/[ \t]+/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      );
      const nonEmptyPages = cleanedPages
        .map((text, idx) => ({ pageNum: idx + 1, text }))
        .filter((p) => p.text.length > 0);
      const pageCount =
        typeof result.totalPages === "number" && result.totalPages > 0
          ? result.totalPages
          : rawPages.length;
      const joined = nonEmptyPages
        .map((p) => `--- PAGE ${p.pageNum} ---\n${p.text}`)
        .join("\n\n")
        .slice(0, MAX_RAW_PARSE_CHARS);
      const firstReadable = nonEmptyPages[0]?.text.replace(/\s+/g, " ").slice(0, 180) ?? "";
      return {
        summary: {
          name,
          kind,
          sizeBytes: buffer.byteLength,
          fromArchive,
          status: joined ? "read" : "skipped",
          pageCount: pageCount || undefined,
          excerpt: joined
            ? `${pageCount > 1 ? `${pageCount} pages · ` : ""}${firstReadable}`
            : "PDF had no selectable text layer (scanned image PDF).",
        },
        text: joined ? `[PDF: ${name}]\n${joined}` : `[PDF: ${name}] (no selectable text)`,
      };
    } catch {
      return {
        summary: {
          name,
          kind,
          sizeBytes: buffer.byteLength,
          fromArchive,
          status: "error",
          excerpt: "Could not read this PDF file.",
        },
        text: "",
      };
    }
  }

  if (ext === ".xls" || (mime.toLowerCase() === "application/vnd.ms-excel" && ext !== ".xlsx")) {
    return {
      summary: {
        name,
        kind: "spreadsheet",
        sizeBytes: buffer.byteLength,
        fromArchive,
        status: "error",
        excerpt:
          "Legacy binary .xls format is not supported — please save as .xlsx or .csv and re-upload.",
      },
      text: "",
    };
  }

  if (ext === ".xlsx" || mime.toLowerCase().includes("spreadsheetml")) {
    try {
      const sheets = parseXlsxBuffer(buffer);
      const sheetBlocks: string[] = [];
      let totalDataRows = 0;
      const sheetNames: string[] = [];
      for (const sheet of sheets) {
        if (sheet.rows.length === 0) continue;
        sheetNames.push(sheet.name);
        // Count non-empty rows beyond the first row (header)
        totalDataRows += Math.max(0, sheet.rows.length - 1);
        sheetBlocks.push(`[SHEET: ${sheet.name}]\n${sheetToCsv(sheet)}`);
      }
      const joined = sheetBlocks.join("\n\n").slice(0, MAX_RAW_PARSE_CHARS);
      return {
        summary: {
          name,
          kind: "spreadsheet",
          sizeBytes: buffer.byteLength,
          fromArchive,
          status: joined ? "read" : "skipped",
          sheetCount: sheetNames.length,
          rowCount: totalDataRows,
          excerpt: joined
            ? `Excel workbook: ${totalDataRows} row${totalDataRows === 1 ? "" : "s"} across ${sheetNames.length} sheet${sheetNames.length === 1 ? "" : "s"} (${sheetNames.join(", ")}).`
            : "Excel workbook contained no readable rows.",
        },
        text: joined ? `[FILE: ${name}]\n${joined}` : "",
      };
    } catch {
      return {
        summary: {
          name,
          kind: "spreadsheet",
          sizeBytes: buffer.byteLength,
          fromArchive,
          status: "error",
          excerpt: "Could not read this .xlsx Excel workbook (corrupt or invalid format).",
        },
        text: "",
      };
    }
  }

  if (kind === "text" || kind === "spreadsheet") {
    const cleaned = buffer
      .toString("utf8")
      .replace(/\0/g, "")
      .trim()
      .slice(0, MAX_RAW_PARSE_CHARS);
    const nonEmptyLines = cleaned ? cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0).length : 0;
    const rowCount = kind === "spreadsheet" && nonEmptyLines > 1 ? nonEmptyLines - 1 : undefined;
    return {
      summary: {
        name,
        kind,
        sizeBytes: buffer.byteLength,
        fromArchive,
        status: cleaned ? "read" : "skipped",
        ...(rowCount !== undefined ? { rowCount } : {}),
        excerpt: cleaned
          ? `${rowCount !== undefined ? `${rowCount} rows · ` : ""}${cleaned.slice(0, 180)}`
          : "Empty text file.",
      },
      text: cleaned ? `[FILE: ${name}]\n${cleaned}` : "",
    };
  }

  if (kind === "image") {
    if (visionBudget.remaining > 0) {
      visionBudget.remaining -= 1;
      const caption = await analyzeImageWithVision(name, buffer, mime);
      return {
        summary: {
          name,
          kind,
          sizeBytes: buffer.byteLength,
          fromArchive,
          status: "read",
          excerpt: caption.slice(0, 180),
        },
        text: `[IMAGE: ${name}]\n${caption}`,
      };
    }
    return {
      summary: {
        name,
        kind,
        sizeBytes: buffer.byteLength,
        fromArchive,
        status: "skipped",
        excerpt: "Additional image skipped after analyzing the first 4 photos.",
      },
      text: `[IMAGE: ${name}] (not visually scanned due to per-upload image limit)`,
    };
  }

  return {
    summary: {
      name,
      kind: "other",
      sizeBytes: buffer.byteLength,
      fromArchive,
      status: "skipped",
      excerpt: "Unsupported binary format — skipped safely.",
    },
    text: "",
  };
}

// ============================================================================
// Session-Scoped Full-Document Page Index (LRU-bounded for deep Chat Q&A)
// ============================================================================

interface IndexedDocumentChunk {
  fileName: string;
  pageNumber?: number;
  sheetName?: string;
  text: string;
  lowerText: string;
  tokenFreq: Map<string, number>;
}

const MAX_INDEXED_SESSIONS = 40;
const MAX_INDEXED_CHARS_PER_SESSION = 1_500_000;
const sessionDocumentStore = new Map<
  string,
  { chunks: IndexedDocumentChunk[]; totalChars: number }
>();

const PAGE_QA_STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "what", "does", "about",
  "have", "has", "are", "was", "were", "will", "would", "could", "should", "can",
  "say", "says", "said", "tell", "show", "find", "give", "how", "why", "when",
  "where", "which", "who", "into", "over", "under", "your", "our", "their", "its",
  "my", "me", "of", "in", "on", "at", "to", "by", "is", "it", "be", "as", "or", "an",
  "page", "pg", "file", "pdf", "doc", "document", "uploaded", "upload", "sheet", "tab",
]);

function tokenizeForPageSearch(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9._-]+/)
    .map((t) => t.replace(/^[._-]+|[._-]+$/g, ""))
    .filter((t) => t.length >= 2 && !PAGE_QA_STOPWORDS.has(t));
}

function splitTextIntoIndexableChunks(
  fileName: string,
  rawText: string
): Array<{ fileName: string; pageNumber?: number; sheetName?: string; text: string }> {
  const cleaned = rawText
    .replace(/\r/g, "")
    .replace(/^\[(?:PDF|FILE|USER NOTE|IMAGE)[^\]]*\][^\n]*$/gim, "")
    .trim();
  if (!cleaned) return [];

  const pageBlocks = splitIntoPageBlocks(cleaned);
  if (pageBlocks.length > 1 || pageBlocks[0]?.pageNumber !== undefined) {
    return pageBlocks
      .filter((b) => b.text.trim().length > 0)
      .map((b) => ({
        fileName,
        ...(b.pageNumber !== undefined ? { pageNumber: b.pageNumber } : {}),
        text: b.text.trim(),
      }));
  }

  const sheetMarkerRe = /(?:^|\n)\[SHEET:\s*([^\]]+)\](?:\n|$)/gi;
  const sheetMatches = Array.from(cleaned.matchAll(sheetMarkerRe));
  if (sheetMatches.length > 0) {
    const out: Array<{ fileName: string; sheetName?: string; text: string }> = [];
    for (let i = 0; i < sheetMatches.length; i += 1) {
      const m = sheetMatches[i];
      const sheetName = (m[1] ?? "").trim();
      const start = (m.index ?? 0) + m[0].length;
      const end =
        i + 1 < sheetMatches.length
          ? (sheetMatches[i + 1].index ?? cleaned.length)
          : cleaned.length;
      const body = cleaned.slice(start, end).trim();
      if (body) out.push({ fileName, sheetName, text: body });
    }
    if (out.length > 0) return out;
  }

  return [{ fileName, text: cleaned }];
}

export function storeSessionDocumentChunks(
  sessionId: string,
  chunks: Array<{ fileName: string; pageNumber?: number; sheetName?: string; text: string }>
): number {
  const sid = sessionId.trim();
  if (!sid || chunks.length === 0) return 0;

  // Touch LRU order and replace any previous chunks for re-uploaded filenames
  const existing = sessionDocumentStore.get(sid) ?? { chunks: [], totalChars: 0 };
  sessionDocumentStore.delete(sid);
  const incomingFiles = new Set(chunks.map((c) => c.fileName));
  if (existing.chunks.length > 0 && incomingFiles.size > 0) {
    existing.chunks = existing.chunks.filter((c) => !incomingFiles.has(c.fileName));
    existing.totalChars = existing.chunks.reduce((sum, c) => sum + c.text.length, 0);
  }

  for (const ch of chunks) {
    const text = ch.text.trim();
    if (!text) continue;
    if (existing.totalChars + text.length > MAX_INDEXED_CHARS_PER_SESSION) break;
    const tokenFreq = new Map<string, number>();
    for (const tok of tokenizeForPageSearch(text)) {
      tokenFreq.set(tok, (tokenFreq.get(tok) ?? 0) + 1);
    }
    existing.chunks.push({
      fileName: ch.fileName,
      pageNumber: ch.pageNumber,
      sheetName: ch.sheetName,
      text,
      lowerText: text.toLowerCase(),
      tokenFreq,
    });
    existing.totalChars += text.length;
  }

  sessionDocumentStore.set(sid, existing);
  while (sessionDocumentStore.size > MAX_INDEXED_SESSIONS) {
    const oldestKey = sessionDocumentStore.keys().next().value;
    if (!oldestKey) break;
    sessionDocumentStore.delete(oldestKey);
  }
  return existing.chunks.length;
}

export function clearSessionDocuments(sessionId: string): void {
  sessionDocumentStore.delete(sessionId.trim());
}

export function retrieveRelevantSessionChunks(
  sessionId: string,
  query: string,
  options?: { maxChunks?: number; maxChars?: number }
): Array<{
  fileName: string;
  pageNumber?: number;
  sheetName?: string;
  score: number;
  excerpt: string;
}> {
  const entry = sessionDocumentStore.get(sessionId.trim());
  if (!entry || entry.chunks.length === 0) return [];
  const qRaw = query.trim();
  if (!qRaw) return [];

  const maxChunks = options?.maxChunks ?? 5;
  const maxChars = options?.maxChars ?? 14_000;
  const requestedPages = new Set<number>();
  for (const m of qRaw.matchAll(/\b(?:page|pg\.?|p\.?)\s*(\d{1,4})\b/gi)) {
    const p = Number.parseInt(m[1], 10);
    if (Number.isFinite(p)) requestedPages.add(p);
  }

  const qTokens = Array.from(new Set(tokenizeForPageSearch(qRaw)));
  const qLower = qRaw.toLowerCase();
  const n = Math.max(1, entry.chunks.length);

  // Extract distinctive literal codes / decimal numbers (e.g. "ZETA-991", "SAC305", "4.2")
  const codeTokens = Array.from(
    qRaw.matchAll(/\b([A-Z0-9]+-[A-Z0-9]+|\d+\.\d+|[A-Z]{2,}\d{2,})\b/gi)
  ).map((m) => m[1].toLowerCase());

  const df = new Map<string, number>();
  for (const tok of qTokens) {
    let count = 0;
    for (const ch of entry.chunks) {
      if (ch.tokenFreq.has(tok) || ch.lowerText.includes(tok)) count += 1;
    }
    df.set(tok, count);
  }

  const scored: Array<{
    fileName: string;
    pageNumber?: number;
    sheetName?: string;
    score: number;
    excerpt: string;
  }> = [];

  for (const ch of entry.chunks) {
    let score = 0;
    if (ch.pageNumber !== undefined && requestedPages.has(ch.pageNumber)) {
      score += 50;
    }
    const lowerFile = ch.fileName.toLowerCase();
    const lowerSheet = (ch.sheetName ?? "").toLowerCase();
    for (const tok of qTokens) {
      const idf = Math.log((n + 1) / ((df.get(tok) ?? 0) + 1)) + 1;
      const tf = ch.tokenFreq.get(tok) ?? 0;
      if (tf > 0) {
        score += idf * (1 + Math.min(3, Math.log1p(tf)));
      } else if (tok.length >= 3 && ch.lowerText.includes(tok)) {
        score += idf * 0.85;
      }
      if (lowerFile.includes(tok) || (lowerSheet && lowerSheet.includes(tok))) {
        score += 1.5;
      }
    }
    for (const code of codeTokens) {
      if (ch.lowerText.includes(code)) score += 6;
    }
    if (qLower.length >= 8 && qTokens.length >= 2 && ch.lowerText.includes(qTokens.slice(0, 2).join(" "))) {
      score += 3;
    }

    if (score > 0) {
      scored.push({
        fileName: ch.fileName,
        ...(ch.pageNumber !== undefined ? { pageNumber: ch.pageNumber } : {}),
        ...(ch.sheetName ? { sheetName: ch.sheetName } : {}),
        score: Number(score.toFixed(2)),
        excerpt: ch.text.slice(0, 3200),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const picked: typeof scored = [];
  let usedChars = 0;
  for (const item of scored) {
    if (picked.length >= maxChunks) break;
    if (usedChars + item.excerpt.length > maxChars && picked.length > 0) break;
    picked.push(item);
    usedChars += item.excerpt.length;
  }
  return picked;
}

function screenAllBomParts(params: {
  parts: ExtractedProjectPart[];
  extractedCertificates: ExtractedCertificateRecord[];
  effectiveAsOfDate: string;
  destinationCountry?: string;
}): {
  screenedParts: ExtractedProjectPart[];
  bomScreeningSummary: BomScreeningSummary;
  sanctionsGaps: string[];
} {
  const { parts, extractedCertificates, effectiveAsOfDate } = params;
  const dutyDestination = (params.destinationCountry?.trim().toLowerCase() || "us");
  const sanctionsCoverage = getSanctionsCoverageStatus();
  const manifests = getAllDatasetManifests();
  const manifestHasRows = manifests.some(
    (m) => m.dataset.startsWith("grc-sanctions-") && m.rowCount > 0
  );
  const lookupCache = new Map<
    string,
    {
      verdict: "confirmed_match" | "potential_match" | "none";
      program?: string;
      matchedEntityName?: string;
    }
  >();
  const dutyCache = new Map<
    string,
    {
      dutyPct: number | null;
      dutyFtaPct: number | null;
      dutyFtaProgram: string | null;
      dutyCitation?: string;
    }
  >();

  let sawAnyHit = false;
  const sanctionsHits: BomSanctionsHitSummary[] = [];
  const sanctionsGaps: string[] = [];
  const uniqueSuppliersSet = new Set<string>();
  const uniqueHsSet = new Set<string>();
  const origins: Record<string, number> = {};
  let missingHsCount = 0;
  let dutiesMatchedCount = 0;
  let highDutyPartsCount = 0;
  let dutySum = 0;
  let maxDutyPct: number | null = null;
  const dutyCandidates: BomScreeningSummary["topDutyParts"] = [];
  const seenDutyTop = new Set<string>();

  const screenedParts: ExtractedProjectPart[] = parts.map((part) => {
    const origin = (part.originCountry ?? "").trim().toUpperCase();
    if (origin) origins[origin] = (origins[origin] ?? 0) + 1;

    const hsNorm = (part.hsCode ?? "").replace(/\D/g, "");
    if (hsNorm.length >= 4) {
      uniqueHsSet.add(hsNorm.slice(0, 6));
    } else {
      missingHsCount += 1;
    }

    // Automatic per-part stacked customs duty lookup (only when BOTH HS6 & explicit origin exist)
    let dutyFields: Pick<
      ExtractedProjectPart,
      "dutyPct" | "dutyDestination" | "dutyFtaPct" | "dutyFtaProgram" | "dutyCitation"
    > = {};
    if (hsNorm.length >= 6 && origin) {
      const hs6 = hsNorm.slice(0, 6);
      const dCacheKey = `${origin.toLowerCase()}|${dutyDestination}|${hs6}`;
      let dCached = dutyCache.get(dCacheKey);
      if (!dCached) {
        const lane = queryEffectiveLaneTariffs({
          hs6Code: hs6,
          originId: origin.toLowerCase(),
          destinationId: dutyDestination,
          asOfDate: effectiveAsOfDate,
        })[0];
        dCached = lane
          ? {
              dutyPct: lane.stackedNonFtaPct,
              dutyFtaPct: lane.bestFtaPct ?? null,
              dutyFtaProgram: lane.ftaProgram ?? null,
              dutyCitation: lane.breakdown[0]?.legalCitation,
            }
          : { dutyPct: null, dutyFtaPct: null, dutyFtaProgram: null };
        dutyCache.set(dCacheKey, dCached);
      }
      if (dCached.dutyPct !== null) {
        dutiesMatchedCount += 1;
        dutySum += dCached.dutyPct;
        if (maxDutyPct === null || dCached.dutyPct > maxDutyPct) {
          maxDutyPct = dCached.dutyPct;
        }
        if (dCached.dutyPct >= 20) highDutyPartsCount += 1;
        const topKey = `${part.partNumber ?? part.name}|${hs6}|${origin}`;
        if (!seenDutyTop.has(topKey)) {
          seenDutyTop.add(topKey);
          dutyCandidates.push({
            partName: part.name,
            ...(part.partNumber ? { partNumber: part.partNumber } : {}),
            originCountry: origin,
            hsCode: hs6,
            ...(part.rowNumber !== undefined ? { rowNumber: part.rowNumber } : {}),
            dutyPct: dCached.dutyPct,
            ftaPct: dCached.dutyFtaPct,
            ftaProgram: dCached.dutyFtaProgram,
          });
        }
        dutyFields = {
          dutyPct: dCached.dutyPct,
          dutyDestination: dutyDestination.toUpperCase(),
          dutyFtaPct: dCached.dutyFtaPct,
          dutyFtaProgram: dCached.dutyFtaProgram,
          ...(dCached.dutyCitation ? { dutyCitation: dCached.dutyCitation } : {}),
        };
      }
    }

    const supplier = (part.supplier ?? "").trim();
    if (!supplier) {
      return { ...part, ...dutyFields, sanctionsVerdict: "not_screened" as const };
    }
    uniqueSuppliersSet.add(supplier.toLowerCase());

    const cacheKey = `${supplier.toLowerCase()}|${origin.toLowerCase()}`;
    let cached = lookupCache.get(cacheKey);
    if (!cached) {
      const hits = screenEntitiesLocally({
        name: supplier,
        country: origin || undefined,
      });
      const confirmed = hits.find((h) => h.verdict === "confirmed_match");
      const potential = !confirmed
        ? hits.find((h) => h.verdict === "potential_match_review")
        : undefined;
      if (confirmed) {
        sawAnyHit = true;
        cached = {
          verdict: "confirmed_match",
          program: confirmed.effectiveProgram,
          matchedEntityName: confirmed.canonicalName,
        };
      } else if (potential) {
        sawAnyHit = true;
        cached = {
          verdict: "potential_match",
          program: potential.effectiveProgram,
          matchedEntityName: potential.canonicalName,
        };
      } else {
        cached = { verdict: "none" };
      }
      lookupCache.set(cacheKey, cached);
    }

    if (cached.verdict === "confirmed_match" || cached.verdict === "potential_match") {
      sanctionsHits.push({
        partName: part.name,
        ...(part.partNumber ? { partNumber: part.partNumber } : {}),
        supplier,
        ...(origin ? { originCountry: origin } : {}),
        ...(part.rowNumber !== undefined ? { rowNumber: part.rowNumber } : {}),
        ...(part.sourceSheet ? { sourceSheet: part.sourceSheet } : {}),
        verdict: cached.verdict,
        matchedEntityName: cached.matchedEntityName ?? supplier,
        program: cached.program ?? "Sanctions List",
      });
      if (cached.verdict === "confirmed_match") {
        const locationBits = [
          part.rowNumber !== undefined ? `row ${part.rowNumber}` : "",
          part.sourceSheet ? `sheet ${part.sourceSheet}` : "",
        ]
          .filter(Boolean)
          .join(", ");
        sanctionsGaps.push(
          `Confirmed sanctions match on BOM ${locationBits ? `${locationBits} ` : ""}(${part.name}): ${supplier} — ${cached.program ?? "Sanctions List"}`
        );
      }
      return {
        ...part,
        ...dutyFields,
        sanctionsVerdict: cached.verdict,
        sanctionsProgram: cached.program,
        matchedEntityName: cached.matchedEntityName,
      };
    }

    return {
      ...part,
      ...dutyFields,
      sanctionsVerdict: "not_screened" as const,
    };
  });

  // Sort confirmed hits before soft review matches
  sanctionsHits.sort((a, b) => {
    if (a.verdict === b.verdict) return (a.rowNumber ?? 0) - (b.rowNumber ?? 0);
    return a.verdict === "confirmed_match" ? -1 : 1;
  });
  const confirmedSanctionsHitsCount = sanctionsHits.filter(
    (h) => h.verdict === "confirmed_match"
  ).length;
  const reviewSanctionsHitsCount = sanctionsHits.filter(
    (h) => h.verdict === "potential_match"
  ).length;

  dutyCandidates.sort((a, b) => b.dutyPct - a.dutyPct);
  const topDutyParts = dutyCandidates.slice(0, 5);
  const avgDutyPct =
    dutiesMatchedCount > 0 ? Number((dutySum / dutiesMatchedCount).toFixed(1)) : null;

  // If official sanctions lists (or test entity pool hits) are active, mark unmatched suppliers honestly as "clear"
  const sanctionsPoolActive = sanctionsCoverage.verifiedFull || manifestHasRows || sawAnyHit;
  const finalParts = sanctionsPoolActive
    ? screenedParts.map((p) =>
        p.supplier && p.sanctionsVerdict === "not_screened"
          ? { ...p, sanctionsVerdict: "clear" as const }
          : p
      )
    : screenedParts;

  const expiredCertificatesCount = extractedCertificates.filter((c) => {
    const expIso = normalizeCertDateIso(c.expiryDate);
    return Boolean(expIso && expIso < effectiveAsOfDate);
  }).length;

  return {
    screenedParts: finalParts,
    bomScreeningSummary: {
      totalParts: finalParts.length,
      uniqueSuppliers: uniqueSuppliersSet.size,
      uniqueHsCodes: uniqueHsSet.size,
      origins,
      sanctionsHitsCount: sanctionsHits.length,
      confirmedSanctionsHitsCount,
      reviewSanctionsHitsCount,
      sanctionsHits,
      expiredCertificatesCount,
      missingHsCount,
      dutyDestination: dutyDestination.toUpperCase(),
      dutiesMatchedCount,
      highDutyPartsCount,
      maxDutyPct,
      avgDutyPct,
      topDutyParts,
    },
    sanctionsGaps,
  };
}

function sampleRelevantText(extractedFileTexts: Array<{ name: string; text: string }>, budget: number): string {
  const chunks: string[] = [];
  let used = 0;

  for (const entry of extractedFileTexts) {
    if (used >= budget) break;
    const remaining = budget - used;
    if (entry.text.length <= remaining) {
      chunks.push(entry.text);
      used += entry.text.length + 2;
      continue;
    }

    // For multi-page PDFs, prioritize page 1, pages containing certificates/standards/expiry dates, and the last page
    const pageBlocks = splitIntoPageBlocks(entry.text);
    if (pageBlocks.length > 1 && pageBlocks[0].pageNumber !== undefined) {
      const important = pageBlocks.filter((p, idx) => {
        if (idx === 0 || idx === pageBlocks.length - 1) return true;
        return /(?:standard|certificate|declaration|expiry|valid\s+until|ul\s*\d|un\s*38\.3|fcc|eu\s*2023|iso|iec|rohs|reach|model)/i.test(
          p.text
        );
      });
      let snippet = `[PDF: ${entry.name} — sampled ${important.length} of ${pageBlocks.length} pages]\n`;
      for (const p of important) {
        const piece = `--- PAGE ${p.pageNumber} ---\n${p.text.slice(0, 1800)}\n\n`;
        if (snippet.length + piece.length > remaining) break;
        snippet += piece;
      }
      chunks.push(snippet.trim());
      used += snippet.length + 2;
    } else {
      const headBudget = Math.min(Math.floor(remaining * 0.65), remaining);
      const tailBudget = Math.max(0, remaining - headBudget - 120);
      const snippet =
        tailBudget > 200
          ? `${entry.text.slice(0, headBudget)}\n... [middle rows deterministically parsed in full] ...\n${entry.text.slice(-tailBudget)}`
          : entry.text.slice(0, remaining);
      chunks.push(snippet);
      used += snippet.length + 2;
    }
  }

  return chunks.join("\n\n").slice(0, budget);
}

function buildIngestionDigest(params: {
  filesProcessed: IngestedFileSummary[];
  userNote?: string;
  screenedParts: ExtractedProjectPart[];
  extractedCertificates: ExtractedCertificateRecord[];
  bomScreeningSummary: BomScreeningSummary;
  fileGaps: string[];
  extractedFileTexts: Array<{ name: string; text: string }>;
  effectiveAsOfDate: string;
}): string {
  const {
    filesProcessed,
    userNote,
    screenedParts,
    extractedCertificates,
    bomScreeningSummary,
    fileGaps,
    extractedFileTexts,
    effectiveAsOfDate,
  } = params;

  const sections: string[] = [];
  if (userNote?.trim()) {
    sections.push(`[USER NOTE]\n${userNote.trim()}`);
  }

  sections.push(
    [
      "### Uploaded File Inventory",
      ...filesProcessed.map((f) => {
        const meta = [
          f.status.toUpperCase(),
          f.pageCount ? `${f.pageCount} pages` : "",
          f.sheetCount ? `${f.sheetCount} sheets` : "",
          f.rowCount !== undefined ? `${f.rowCount} rows` : "",
        ]
          .filter(Boolean)
          .join(", ");
        return `- ${f.name} (${meta}): ${f.excerpt}`;
      }),
    ].join("\n")
  );

  if (bomScreeningSummary.totalParts > 0) {
    const originsText = Object.entries(bomScreeningSummary.origins)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k}: ${v}`)
      .join(", ");
    const lines = [
      "### Full BOM Deterministic Screening Summary",
      `- Total parts parsed (no rows skipped): ${bomScreeningSummary.totalParts}`,
      `- Unique suppliers: ${bomScreeningSummary.uniqueSuppliers} · Unique HS6 codes: ${bomScreeningSummary.uniqueHsCodes} · Missing HS codes: ${bomScreeningSummary.missingHsCount}`,
      originsText ? `- Origin mix: ${originsText}` : "",
      `- Sanctions: ${bomScreeningSummary.confirmedSanctionsHitsCount} confirmed hit(s), ${bomScreeningSummary.reviewSanctionsHitsCount} possible match(es) needing review`,
      bomScreeningSummary.dutiesMatchedCount > 0
        ? `- Duties (→ ${bomScreeningSummary.dutyDestination}): ${bomScreeningSummary.dutiesMatchedCount} parts priced · avg ${bomScreeningSummary.avgDutyPct}% · max ${bomScreeningSummary.maxDutyPct}% · ${bomScreeningSummary.highDutyPartsCount} high-duty (≥20%)`
        : "",
    ].filter(Boolean);

    if (bomScreeningSummary.topDutyParts.length > 0) {
      lines.push(`#### Highest Stacked Customs Duties (→ ${bomScreeningSummary.dutyDestination})`);
      for (const dp of bomScreeningSummary.topDutyParts) {
        lines.push(
          `- Row ${dp.rowNumber ?? "?"}: ${dp.partName} (${dp.originCountry ?? "?"} → ${bomScreeningSummary.dutyDestination}, HS ${dp.hsCode ?? "?"}) — ${dp.dutyPct}%${dp.ftaPct !== null && dp.ftaPct !== undefined ? ` (FTA ${dp.ftaPct}% ${dp.ftaProgram ?? ""})` : ""}`
        );
      }
    }

    if (bomScreeningSummary.sanctionsHits.length > 0) {
      lines.push("#### Flagged Sanctions Hits (Confirmed first, then Review)");
      for (const hit of bomScreeningSummary.sanctionsHits) {
        lines.push(
          `- Row ${hit.rowNumber ?? "?"}${hit.sourceSheet ? ` (${hit.sourceSheet})` : ""} · ${hit.partName}${hit.partNumber ? ` [${hit.partNumber}]` : ""} — Supplier: ${hit.supplier} → ${hit.verdict} (${hit.program}: ${hit.matchedEntityName})`
        );
      }
    }

    const repParts = [
      ...screenedParts.slice(0, 12),
      ...screenedParts.filter(
        (p) =>
          p.sanctionsVerdict === "confirmed_match" ||
          p.sanctionsVerdict === "potential_match"
      ),
    ];
    const seenRep = new Set<string>();
    lines.push("#### Representative & Flagged BOM Rows");
    for (const p of repParts) {
      const k = `${p.rowNumber ?? ""}|${p.partNumber ?? ""}|${p.name}`;
      if (seenRep.has(k)) continue;
      seenRep.add(k);
      const bits = [
        p.partNumber ? `MPN: ${p.partNumber}` : "",
        p.originCountry ? `COO: ${p.originCountry}` : "",
        p.supplier ? `Supplier: ${p.supplier}` : "",
        p.hsCode ? `HS: ${p.hsCode}` : "",
        p.sourceSheet ? `Sheet: ${p.sourceSheet}` : "",
        p.sanctionsVerdict === "confirmed_match" || p.sanctionsVerdict === "potential_match"
          ? `SANCTIONS: ${p.sanctionsProgram ?? p.sanctionsVerdict}`
          : "",
      ].filter(Boolean);
      lines.push(`- Row ${p.rowNumber ?? "?"}: ${p.name}${bits.length ? ` (${bits.join(" | ")})` : ""}`);
    }
    sections.push(lines.join("\n"));
  }

  if (extractedCertificates.length > 0) {
    sections.push(
      [
        `### Extracted Certificates (as of ${effectiveAsOfDate})`,
        ...extractedCertificates.map((c) => {
          const expIso = normalizeCertDateIso(c.expiryDate);
          const status = expIso && expIso < effectiveAsOfDate ? "EXPIRED" : expIso ? "VALID" : "DATE_UNSPECIFIED";
          return `- ${c.standard} [${status}] · Model: ${c.modelNumber ?? "unspecified"} · Lab: ${c.accreditationLab ?? "unspecified"} · Expires: ${c.expiryDate ?? "unspecified"} · File: ${c.sourceFile ?? "upload"}${c.pageNumber ? ` (Page ${c.pageNumber})` : ""}`;
        }),
      ].join("\n")
    );
  }

  if (fileGaps.length > 0) {
    sections.push(
      [
        "### Automated File, Expiry & Sanctions Alerts",
        ...fileGaps.map((g) => `- ${g}`),
      ].join("\n")
    );
  }

  const headerText = sections.join("\n\n");
  const remainingBudget = Math.max(0, MAX_LLM_CONTEXT - headerText.length - 40);
  if (remainingBudget > 400 && extractedFileTexts.length > 0) {
    const sampled = sampleRelevantText(extractedFileTexts, remainingBudget);
    if (sampled.trim()) {
      return `${headerText}\n\n### Source Document Excerpts\n${sampled}`.slice(0, MAX_LLM_CONTEXT);
    }
  }

  return headerText.slice(0, MAX_LLM_CONTEXT);
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(stripped) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback to outer braces
  }
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(stripped.slice(start, end + 1)) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function buildDefaultTourSteps(params: {
  productName: string | null;
  routeStops: RouteStop[];
  extractedParts: ExtractedProjectPart[];
  gapsAndRisks: string[];
}): CopilotTourStep[] {
  const prod = params.productName ?? "your uploaded project";
  const topPart = params.extractedParts[0]?.name;
  const routeNames = params.routeStops
    .map((s) => JURISDICTION_ATLAS.find((j) => j.id === s.id)?.name.split(",")[0] ?? s.id.toUpperCase())
    .join(" → ");
  const topGap = params.gapsAndRisks[0];

  return [
    {
      id: "tour-blueprint",
      station: "blueprint",
      workspace: "blueprint",
      title: `1. Product & Parts · ${prod}`,
      narration: topPart
        ? `We mapped ${prod} from your files, including ${topPart}. Inspect each part in 3D or swap its sourcing hub to compare duties and lead times.`
        : `Here is ${prod} projected into the Blueprint station. You can inspect its components and test alternative sourcing hubs live.`,
      highlightPartName: topPart,
    },
    {
      id: "tour-globe",
      station: "globe",
      workspace: "globe",
      title: routeNames ? `2. Global Route · ${routeNames}` : "2. Global Route Map",
      narration: routeNames
        ? `Your supply chain flows across ${routeNames}. Click any glowing country marker to inspect local customs, safety, and trade rules.`
        : `Add or adjust where parts are made, shipped through, and sold on the 3D Globe to trace live trade corridors.`,
    },
    {
      id: "tour-multichain",
      station: "multichain",
      workspace: "graph",
      title: "3. Multi-Tier Supply Chain",
      narration:
        "See how raw materials, sub-assemblies, manufacturing hubs, and destination markets connect across all five tiers. Click any node to highlight its chain.",
    },
    {
      id: "tour-analytics",
      station: "analytics",
      workspace: "analytics",
      title: "4. Risks & Compliance Check",
      narration: topGap
        ? `Key flag spotted in your files: ${topGap}. Review route-scoped rules and upcoming regulatory changes here.`
        : "Check active regulations, safety recalls, and upcoming rule changes scoped directly to your route.",
    },
  ];
}

export async function ingestUploadedFiles(params: {
  files: RawUploadedFile[];
  userNote?: string;
  facts?: Partial<ClarifyingFacts>;
  asOfDate?: string;
  skipExternalCalls?: boolean;
  sessionId?: string;
  destinationCountry?: string;
}): Promise<ProjectIngestResult> {
  const salesChannel = params.facts?.salesChannel ?? "online";
  const effectiveAsOfDate =
    params.asOfDate ?? params.facts?.asOfDate ?? new Date().toISOString().slice(0, 10);
  const filesProcessed: IngestedFileSummary[] = [];
  const textChunks: string[] = [];
  const extractedFileTexts: Array<{ name: string; text: string }> = [];
  const visionBudget = { remaining: MAX_IMAGES_FOR_VISION };

  for (const file of params.files) {
    const kind = classifyFileKind(file.originalname, file.mimetype);
    if (kind === "zip") {
      try {
        const zip = new AdmZip(file.buffer);
        const entries = zip
          .getEntries()
          .filter((e) => !e.isDirectory && !shouldSkipArchivePath(e.entryName))
          .slice(0, MAX_ARCHIVE_FILES);

        filesProcessed.push({
          name: file.originalname,
          kind: "zip",
          sizeBytes: file.size,
          status: entries.length > 0 ? "read" : "skipped",
          excerpt:
            entries.length > 0
              ? `Unpacked ${entries.length} file${entries.length === 1 ? "" : "s"} from archive.`
              : "ZIP archive contained no readable files.",
        });

        for (const entry of entries) {
          const entryBuf = entry.getData();
          if (entryBuf.byteLength > 25 * 1024 * 1024) {
            filesProcessed.push({
              name: entry.entryName,
              kind: classifyFileKind(entry.entryName),
              sizeBytes: entryBuf.byteLength,
              fromArchive: file.originalname,
              status: "skipped",
              excerpt: "Skipped file larger than 25 MB inside archive.",
            });
            continue;
          }
          const extracted = await extractSingleFileContent({
            name: entry.entryName,
            mime: "",
            buffer: entryBuf,
            fromArchive: file.originalname,
            visionBudget,
          });
          filesProcessed.push(extracted.summary);
          if (extracted.text) {
            textChunks.push(extracted.text);
            extractedFileTexts.push({ name: entry.entryName, text: extracted.text });
          }
        }
      } catch {
        filesProcessed.push({
          name: file.originalname,
          kind: "zip",
          sizeBytes: file.size,
          status: "error",
          excerpt: "Could not open this ZIP archive.",
        });
      }
    } else {
      const extracted = await extractSingleFileContent({
        name: file.originalname,
        mime: file.mimetype,
        buffer: file.buffer,
        visionBudget,
      });
      filesProcessed.push(extracted.summary);
      if (extracted.text) {
        textChunks.push(extracted.text);
        extractedFileTexts.push({ name: file.originalname, text: extracted.text });
      }
    }
  }

  // Deterministic parsing runs across FULL extracted text (zero 8,000-char truncation!)
  const fullCombinedText = [
    params.userNote?.trim() ? `[USER NOTE]\n${params.userNote.trim()}` : "",
    ...textChunks,
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, MAX_RAW_PARSE_CHARS);

  const mergedCertsByKey = new Map<string, ExtractedCertificateRecord>();
  const mergedBomByKey = new Map<string, ExtractedProjectPart>();
  const perFileInputs =
    extractedFileTexts.length > 0
      ? extractedFileTexts
      : fullCombinedText
      ? [{ name: "user-note", text: fullCombinedText }]
      : [];

  for (const entry of perFileInputs) {
    const parsedFile = extractStructuredPdfFields(entry.text, entry.name);
    for (const cert of parsedFile.extractedCertificates) {
      const key = `${cert.standard}|${cert.modelNumber ?? ""}|${cert.sourceFile ?? ""}|${cert.pageNumber ?? ""}`;
      if (!mergedCertsByKey.has(key)) mergedCertsByKey.set(key, cert);
    }
    for (const part of parsedFile.bomParts) {
      const key = (part.partNumber ? `${part.partNumber}|${part.name}` : part.name).toLowerCase();
      if (!mergedBomByKey.has(key)) mergedBomByKey.set(key, part);
    }
  }

  // Infer product & route stops before duty math so fallback destination stays grounded
  const inferSource = [
    params.userNote ?? "",
    fullCombinedText.slice(0, 24_000),
  ]
    .filter(Boolean)
    .join("\n\n");
  const deterministicStops = inferSource
    ? inferStopsFromQuestion(inferSource, []).stops
    : [];
  const deterministicProducts = inferSource
    ? inferProductsFromQuestion(inferSource, [], salesChannel).products
    : [];
  const effectiveDestination =
    params.destinationCountry?.trim().toLowerCase() ||
    deterministicStops.find((s) => s.role === "sell")?.id ||
    "us";

  // Build session-scoped full-document page index so Chat can quote any page verbatim
  const indexableChunks = extractedFileTexts.flatMap((entry) =>
    splitTextIntoIndexableChunks(entry.name, entry.text)
  );
  const indexedPageCount = params.sessionId
    ? storeSessionDocumentChunks(params.sessionId, indexableChunks)
    : indexableChunks.length;

  const extractedCertificates = Array.from(mergedCertsByKey.values());
  const { screenedParts, bomScreeningSummary, sanctionsGaps } = screenAllBomParts({
    parts: Array.from(mergedBomByKey.values()),
    extractedCertificates,
    effectiveAsOfDate,
    destinationCountry: effectiveDestination,
  });

  const expiredCertGaps = extractedCertificates
    .map((c) => {
      const expIso = normalizeCertDateIso(c.expiryDate);
      if (expIso && expIso < effectiveAsOfDate) {
        const loc = [c.sourceFile ?? c.modelNumber ?? "upload", c.pageNumber ? `page ${c.pageNumber}` : ""]
          .filter(Boolean)
          .join(", ");
        return `Certificate ${c.standard} (${loc}) expired on ${expIso} (before ${effectiveAsOfDate}).`;
      }
      return null;
    })
    .filter((g): g is string => Boolean(g));

  const fileGaps = [
    ...filesProcessed
      .filter((f) => (f.kind === "pdf" || f.kind === "spreadsheet") && (f.status === "error" || f.status === "skipped"))
      .map((f) => {
        if (f.kind === "spreadsheet") {
          return f.excerpt || `Could not read spreadsheet ${f.name}.`;
        }
        return f.status === "error"
          ? `Could not extract text from ${f.name} (corrupt or invalid PDF structure).`
          : `PDF ${f.name} contains no selectable text layer (OCR required).`;
      }),
    ...expiredCertGaps,
    ...sanctionsGaps,
  ];

  const llmDigest = buildIngestionDigest({
    filesProcessed,
    userNote: params.userNote,
    screenedParts,
    extractedCertificates,
    bomScreeningSummary,
    fileGaps,
    extractedFileTexts,
    effectiveAsOfDate,
  });
  const chatDocumentContext = llmDigest.slice(0, MAX_CHAT_CONTEXT);

  const cfg = getOctoConfig();
  if (!params.skipExternalCalls && cfg.vaultItemMistral && llmDigest.trim().length > 0) {
    try {
      const atlasList = JURISDICTION_ATLAS.map((j) => `${j.id}=${j.name}`).join(", ");
      const systemPrompt = [
        "You are a senior hardware, trade, and regulatory research co-pilot analyzing real files uploaded by a user (multi-page PDFs, Excel .xlsx workbooks, large CSV/TSV BOMs, notes, photos, or ZIP archives).",
        "Extract ONLY facts grounded in the uploaded content. NEVER invent fake e-bike or lithium-battery parts if the files are about another product.",
        `Today's evaluation date is ${effectiveAsOfDate}. Treat any certificate expiryDate earlier than ${effectiveAsOfDate} as ALREADY EXPIRED (never say 'expires soon'). Always highlight every unreadable/corrupt file, expired certificate (including page number), and every sanctions match (including row/sheet).`,
        `Valid jurisdiction IDs for routeStops: ${atlasList}`,
        "Return ONLY valid JSON with this exact shape:",
        JSON.stringify({
          projectTitle: "Short clear title of the user's product or project",
          productName: "Concise product name (or null if unclear)",
          routeStops: [{ id: "cn", role: "origin" }, { id: "de", role: "sell" }],
          extractedParts: [
            { name: "Real component from files", originCountry: "Country if stated", supplier: "Supplier if stated", hsCode: "HS code if stated", notes: "Short detail" }
          ],
          certificatesFound: ["CE", "ISO 13485"],
          gapsAndRisks: ["Concrete gap or compliance risk spotted in their files"],
          summaryMarkdown: "## What I Read From Your Files\nClear plain-English summary with bullet points covering the product, full BOM size & origin mix, existing certifications (with page numbers), and every sanctions hit, expired certificate, or unreadable file.",
        }),
      ].join("\n");

      const r = await octoClient.callViaVaultProxy<{
        choices?: Array<{ message?: { content?: string } }>;
      }>({
        itemId: cfg.vaultItemMistral,
        targetUrl: "https://api.mistral.ai/v1/chat/completions",
        body: {
          model: "mistral-small-latest",
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content: `Uploaded files (${filesProcessed.map((f) => f.name).join(", ")}):\n\n${llmDigest}`,
            },
          ],
          temperature: 0.2,
          max_tokens: 1800,
        },
        timeoutMs: 28000,
      });

      const raw = r.data?.choices?.[0]?.message?.content?.trim() ?? "";
      const parsed = raw ? extractJsonObject(raw) : null;
      if (r.ok && parsed) {
        const productName =
          typeof parsed.productName === "string" && parsed.productName.trim()
            ? parsed.productName.trim()
            : deterministicProducts[0]?.name ?? null;
        const projectTitle =
          typeof parsed.projectTitle === "string" && parsed.projectTitle.trim()
            ? parsed.projectTitle.trim()
            : productName ?? filesProcessed[0]?.name ?? "Uploaded Project";

        const rawStops = Array.isArray(parsed.routeStops) ? parsed.routeStops : [];
        const validatedStops: RouteStop[] = [];
        const seenStopIds = new Set<string>();
        for (const item of rawStops) {
          if (!item || typeof item !== "object") continue;
          const id = String((item as Record<string, unknown>).id ?? "").trim().toLowerCase();
          const roleRaw = String((item as Record<string, unknown>).role ?? "").trim().toLowerCase();
          if (!VALID_JURISDICTION_IDS.has(id) || seenStopIds.has(id)) continue;
          seenStopIds.add(id);
          const role: RouteStopRole =
            roleRaw === "origin" ||
            roleRaw === "assemble" ||
            roleRaw === "transit" ||
            roleRaw === "use" ||
            roleRaw === "sell"
              ? roleRaw
              : "sell";
          validatedStops.push({ id, role });
        }

        const routeStops =
          validatedStops.length > 0 ? validatedStops : deterministicStops;

        const llmParts: ExtractedProjectPart[] = Array.isArray(parsed.extractedParts)
          ? (parsed.extractedParts as Array<Record<string, unknown>>)
              .filter((p) => p && typeof p.name === "string" && p.name.trim())
              .map((p) => ({
                name: String(p.name).trim(),
                originCountry:
                  typeof p.originCountry === "string" && p.originCountry.trim()
                    ? p.originCountry.trim()
                    : undefined,
                supplier:
                  typeof p.supplier === "string" && p.supplier.trim()
                    ? p.supplier.trim()
                    : undefined,
                hsCode:
                  typeof p.hsCode === "string" && p.hsCode.trim()
                    ? p.hsCode.trim()
                    : undefined,
                notes:
                  typeof p.notes === "string" && p.notes.trim()
                    ? p.notes.trim()
                    : undefined,
              }))
          : [];

        const certificatesFound = Array.isArray(parsed.certificatesFound)
          ? parsed.certificatesFound
              .map((c) => String(c ?? "").trim())
              .filter(Boolean)
              .slice(0, 30)
          : [];

        const gapsAndRisks = Array.isArray(parsed.gapsAndRisks)
          ? parsed.gapsAndRisks
              .map((g) => String(g ?? "").trim())
              .filter(Boolean)
              .slice(0, 20)
          : [];

        const productSpec: ProductSpec | null = productName
          ? {
              id: `prod-upload-${productName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}`,
              name: productName,
              type: "custom",
              isStandalone: true,
              salesChannel,
            }
          : null;

        const baseSummaryMarkdown =
          typeof parsed.summaryMarkdown === "string" && parsed.summaryMarkdown.trim()
            ? parsed.summaryMarkdown.trim()
            : `## Project Files Read: ${projectTitle}\n\nRead **${filesProcessed.filter((f) => f.status === "read").length}** file(s).`;

        const lowerSummary = baseSummaryMarkdown.toLowerCase();
        const missingFileGapLines = fileGaps.filter((g) => {
          const fnameMatch = g.match(/([A-Za-z0-9._-]+\.(?:pdf|csv|tsv|xlsx|xls|zip))/i);
          if (fnameMatch?.[1]) {
            return !lowerSummary.includes(fnameMatch[1].toLowerCase());
          }
          if (/sanctions match/i.test(g)) {
            const supplierPart = g.match(/\):\s*([^—]+?)(?:\s*—|$)/)?.[1]?.trim().toLowerCase();
            if (supplierPart) return !lowerSummary.includes(supplierPart);
          }
          return !lowerSummary.includes("expired");
        });
        const summaryMarkdown =
          missingFileGapLines.length > 0
            ? `${baseSummaryMarkdown}\n\n### Automated File, Expiry & Sanctions Checks\n${missingFileGapLines.map((g) => `- ${g}`).join("\n")}`
            : baseSummaryMarkdown;

        // Deterministic BOM rows are authoritative & NEVER sliced to 12
        const mergedParts: ExtractedProjectPart[] = screenedParts.map((p) => ({ ...p }));
        for (const lp of llmParts) {
          const existing = mergedParts.find(
            (p) => p.name.toLowerCase() === lp.name.toLowerCase()
          );
          if (!existing) {
            mergedParts.push(lp);
          } else {
            if (!existing.originCountry && lp.originCountry) existing.originCountry = lp.originCountry;
            if (!existing.supplier && lp.supplier) existing.supplier = lp.supplier;
            if (!existing.hsCode && lp.hsCode) existing.hsCode = lp.hsCode;
            if (!existing.notes && lp.notes) existing.notes = lp.notes;
          }
        }

        const mergedCertsFound = Array.from(
          new Set([
            ...certificatesFound,
            ...extractedCertificates.map((c) => c.standard),
          ])
        ).slice(0, 30);
        const mergedGaps = Array.from(new Set([...fileGaps, ...gapsAndRisks])).slice(0, 30);

        return {
          projectTitle,
          productSpec,
          routeStops,
          extractedParts: mergedParts,
          certificatesFound: mergedCertsFound,
          extractedCertificates,
          gapsAndRisks: mergedGaps,
          summaryMarkdown,
          documentContext: chatDocumentContext,
          filesProcessed,
          tourSteps: buildDefaultTourSteps({
            productName,
            routeStops,
            extractedParts: mergedParts,
            gapsAndRisks: mergedGaps,
          }),
          liveAnalyzed: true,
          bomScreeningSummary,
          indexedPageCount,
        };
      }
    } catch {
      // Fall through to honest deterministic extraction below
    }
  }

  // Honest deterministic extraction (ZERO fake fallback parts)
  const readableCount = filesProcessed.filter((f) => f.status === "read").length;
  const fallbackProduct = deterministicProducts[0] ?? null;
  const fallbackTitle =
    fallbackProduct?.name ??
    params.files[0]?.originalname.replace(/\.[^.]+$/, "") ??
    "Uploaded Project";

  const summaryLines = [
    `## Files Loaded: ${fallbackTitle}`,
    "",
    `Read **${readableCount}** of **${filesProcessed.length}** file${filesProcessed.length === 1 ? "" : "s"} directly from your upload.`,
  ];
  if (fallbackProduct) {
    summaryLines.push(`- **Detected product:** ${fallbackProduct.name}`);
  }
  if (deterministicStops.length > 0) {
    summaryLines.push(
      `- **Detected route stops:** ${deterministicStops
        .map((s) => JurisdictionName(s.id))
        .join(" → ")}`
    );
  }
  if (bomScreeningSummary.totalParts > 0) {
    const originsSummary = Object.entries(bomScreeningSummary.origins)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} (${v})`)
      .join(", ");
    summaryLines.push(
      `- **Full BOM parsed:** ${bomScreeningSummary.totalParts} parts · ${bomScreeningSummary.uniqueSuppliers} unique suppliers · ${bomScreeningSummary.uniqueHsCodes} unique HS6 codes${originsSummary ? ` · Origins: ${originsSummary}` : ""}`
    );
    if (bomScreeningSummary.dutiesMatchedCount > 0) {
      summaryLines.push(
        `- **Customs duties (→ ${bomScreeningSummary.dutyDestination}):** ${bomScreeningSummary.dutiesMatchedCount} parts priced · max **${bomScreeningSummary.maxDutyPct}%** · avg **${bomScreeningSummary.avgDutyPct}%** · ${bomScreeningSummary.highDutyPartsCount} high-duty (≥20%)`
      );
    }
  }
  if (bomScreeningSummary.sanctionsHits.length > 0) {
    summaryLines.push(
      "",
      `### Sanctions Screening (${bomScreeningSummary.confirmedSanctionsHitsCount} confirmed · ${bomScreeningSummary.reviewSanctionsHitsCount} needs review)`
    );
    for (const hit of bomScreeningSummary.sanctionsHits) {
      const label = hit.verdict === "confirmed_match" ? "CONFIRMED HIT" : "Needs review";
      summaryLines.push(
        `- **[${label}] ${hit.partName}** (row ${hit.rowNumber ?? "?"}${hit.sourceSheet ? `, ${hit.sourceSheet}` : ""}) — **${hit.supplier}** → ${hit.program} (${hit.matchedEntityName})`
      );
    }
  }
  if (screenedParts.length > 0) {
    summaryLines.push("", "### Extracted Parts & Suppliers");
    for (const part of screenedParts.slice(0, 12)) {
      const details = [
        part.originCountry ? `Origin: ${part.originCountry}` : "",
        part.supplier ? `Supplier: ${part.supplier}` : "",
        part.hsCode ? `HS: ${part.hsCode}` : "",
        part.partNumber ? `Model: ${part.partNumber}` : "",
      ].filter(Boolean);
      summaryLines.push(`- **${part.name}**${details.length > 0 ? ` — ${details.join(" · ")}` : ""}`);
    }
    if (screenedParts.length > 12) {
      summaryLines.push(
        `- ... and **${screenedParts.length - 12}** more parts (browse, search, and filter all parts in **Uploads & Parts**)`
      );
    }
  }
  if (extractedCertificates.length > 0) {
    summaryLines.push("", "### Extracted Certificates");
    for (const cert of extractedCertificates.slice(0, 20)) {
      const expIso = normalizeCertDateIso(cert.expiryDate);
      const expTag = expIso && expIso < effectiveAsOfDate ? " [EXPIRED]" : "";
      const details = [
        cert.modelNumber ? `Model: ${cert.modelNumber}` : "",
        cert.expiryDate ? `Expires: ${cert.expiryDate}${expTag}` : "",
        cert.sourceFile ? `File: ${cert.sourceFile}` : "",
        cert.pageNumber ? `Page: ${cert.pageNumber}` : "",
      ].filter(Boolean);
      summaryLines.push(`- **${cert.standard}**${details.length > 0 ? ` — ${details.join(" · ")}` : ""}`);
    }
  }
  if (fileGaps.length > 0) {
    summaryLines.push("", "### File, Expiry & Sanctions Alerts");
    for (const gap of fileGaps) {
      summaryLines.push(`- ${gap}`);
    }
  }
  summaryLines.push(
    "",
    "Ask any follow-up question in Chat and I'll reason directly over the text extracted from these files."
  );

  const deterministicCerts = Array.from(new Set(extractedCertificates.map((c) => c.standard)));
  return {
    projectTitle: fallbackTitle,
    productSpec: fallbackProduct,
    routeStops: deterministicStops,
    extractedParts: screenedParts,
    certificatesFound: deterministicCerts,
    extractedCertificates,
    gapsAndRisks: fileGaps,
    summaryMarkdown: summaryLines.join("\n"),
    documentContext: chatDocumentContext,
    filesProcessed,
    tourSteps: buildDefaultTourSteps({
      productName: fallbackProduct?.name ?? fallbackTitle,
      routeStops: deterministicStops,
      extractedParts: screenedParts,
      gapsAndRisks: fileGaps,
    }),
    liveAnalyzed: false,
    bomScreeningSummary,
    indexedPageCount,
  };
}

function JurisdictionName(id: string): string {
  return (
    JURISDICTION_ATLAS.find((j) => j.id === id)?.name.split(",")[0] ??
    id.toUpperCase()
  );
}
