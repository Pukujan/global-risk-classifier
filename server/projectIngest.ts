import path from "node:path";
import AdmZip from "adm-zip";
import { extractText } from "unpdf";
import { octoClient, getOctoConfig } from "./octoClient.js";
import { JURISDICTION_ATLAS } from "./catalog.js";
import {
  inferProductsFromQuestion,
  inferStopsFromQuestion,
} from "./knowledgeGuide.js";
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
}

export interface ExtractedProjectPart {
  name: string;
  originCountry?: string;
  supplier?: string;
  hsCode?: string;
  partNumber?: string;
  notes?: string;
}

export interface ExtractedCertificateRecord {
  standard: string;
  modelNumber: string | null;
  accreditationLab: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  sourceFile?: string;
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
}

export interface RawUploadedFile {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
}

const MAX_ARCHIVE_FILES = 25;
const MAX_TEXT_PER_FILE = 8_000;
const MAX_TOTAL_CONTEXT = 28_000;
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
  if (ext === ".csv" || ext === ".tsv" || ext === ".bom") return "spreadsheet";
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

export function extractStructuredPdfFields(
  rawText: string,
  sourceFile?: string
): {
  extractedCertificates: ExtractedCertificateRecord[];
  bomParts: ExtractedProjectPart[];
} {
  // Strip wrapper headers like "[PDF: ul2271-valid.pdf]" so filenames never pollute standard matches
  const normalized = rawText
    .replace(/\r/g, "")
    .replace(/^\[(?:PDF|FILE|USER NOTE|IMAGE)[^\]]*\][^\n]*$/gim, "")
    .trim();
  const certs: ExtractedCertificateRecord[] = [];
  const seenStandards = new Set<string>();

  const normalizeStandardCode = (raw: string): string =>
    raw
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase()
      .replace(/^(UL|UN|IEC|ISO|EN)\s*(\d)/, "$1 $2");

  const standardMatches = Array.from(
    normalized.matchAll(
      /\b(UL\s*\d{3,5}|UN\s*38\.3|IEC\s*\d{4,5}(?:-\d+)?|ISO\s*\d{4,5}(?:-\d+)?|EU\s*2023\/1542|EU\s*2024\/1689|EN\s*\d{4,5}|FCC\s*Part\s*\d+|CE(?:\s+Marking)?|RoHS|REACH)\b/gi
    )
  ).map((m) => normalizeStandardCode(m[1]));

  const modelMatch = normalized.match(
    /(?:Covered\s+Model|Model\s*(?:No\.?|Number|#)?|Product\s+Model)[:\s]+([A-Z0-9][A-Z0-9._-]{2,40})/i
  );
  const labMatch = normalized.match(
    /(?:Testing\s+Lab(?:oratory)?|Accredited\s+(?:Lab|By)|Accreditation\s+Lab|Issued\s+By|Notified\s+Body)[:\s]+([^\n|;]{3,70}?)(?=\s*(?:\||Issue\s+Date|Expiry|Valid\s+Until|Model|$))/i
  );
  const issueMatch = normalized.match(
    /(?:Issue\s+Date|Issued\s+On|Date\s+of\s+Issue)[:\s]+(\d{4}-\d{2}-\d{2}|[A-Za-z]+\s+\d{1,2},\s+\d{4})/i
  );
  const expiryMatch = normalized.match(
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
    });
  }

  const bomParts: ExtractedProjectPart[] = [];
  const seenParts = new Set<string>();
  const lines = normalized
    .split(/\n+|(?=\b(?:Part(?:\s+Name)?|Component):\s)/g)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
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
      const key = partName.toLowerCase();
      if (partName && !seenParts.has(key)) {
        seenParts.add(key);
        bomParts.push({
          name: partName,
          ...(origin ? { originCountry: origin } : {}),
          ...(supplier ? { supplier } : {}),
          ...(hs ? { hsCode: hs } : {}),
        });
      }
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
        const key = partName?.toLowerCase() ?? "";
        if (partName && key && !seenParts.has(key)) {
          seenParts.add(key);
          bomParts.push({
            name: partName,
            ...(originCountry ? { originCountry } : {}),
            ...(supplier && supplier !== hsCandidate ? { supplier } : {}),
            ...(hsCandidate ? { hsCode: hsCandidate } : {}),
          });
        }
      }
    }
  }

  // 3. Standard CSV / TSV BOM spreadsheet parsing (RFC-4180 quoted field support)
  let activeHeader: {
    delimiter: "," | "\t";
    nameIdx: number;
    originIdx: number;
    supplierIdx: number;
    hsIdx: number;
    partNumberIdx: number;
  } | null = null;

  for (const line of lines) {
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
    const normHeaders = cells.map((c) => c.toLowerCase().replace(/[^a-z0-9]+/g, "_"));

    const findIdx = (patterns: RegExp[]) =>
      normHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

    const hName = findIdx([/^(?:part|part_name|component|component_name|item|item_name|description)$/]);
    const hOrigin = findIdx([/^(?:origin|origin_country|country|country_of_origin)$/]);
    const hSupplier = findIdx([/^(?:supplier|vendor|manufacturer|factory)$/]);
    const hHs = findIdx([/^(?:hs|hs_code|hs6|hs10|tariff|tariff_code|hts|hts_code)$/]);
    const hPartNum = findIdx([/^(?:part_number|part_no|sku|model|model_number|mpn)$/]);

    const matchedCols = [hName, hOrigin, hSupplier, hHs, hPartNum].filter((i) => i >= 0).length;
    if (hName >= 0 && matchedCols >= 2) {
      activeHeader = {
        delimiter,
        nameIdx: hName,
        originIdx: hOrigin,
        supplierIdx: hSupplier,
        hsIdx: hHs,
        partNumberIdx: hPartNum,
      };
      continue;
    }

    if (!activeHeader || delimiter !== activeHeader.delimiter) continue;
    const partName = cells[activeHeader.nameIdx]?.trim() ?? "";
    if (!partName) continue;
    const originCountry =
      activeHeader.originIdx >= 0 ? cells[activeHeader.originIdx]?.trim() : "";
    const supplier =
      activeHeader.supplierIdx >= 0 ? cells[activeHeader.supplierIdx]?.trim() : "";
    const hsRaw =
      activeHeader.hsIdx >= 0 ? cells[activeHeader.hsIdx]?.trim() : "";
    const hsClean = hsRaw ? hsRaw.replace(/\s+/g, "") : "";
    const partNumber =
      activeHeader.partNumberIdx >= 0 ? cells[activeHeader.partNumberIdx]?.trim() : "";

    const key = partName.toLowerCase();
    if (!seenParts.has(key)) {
      seenParts.add(key);
      bomParts.push({
        name: partName,
        ...(originCountry ? { originCountry } : {}),
        ...(supplier ? { supplier } : {}),
        ...(hsClean ? { hsCode: hsClean } : {}),
        ...(partNumber ? { partNumber } : {}),
      });
    }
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
  const kind = classifyFileKind(name, mime);

  if (kind === "pdf") {
    try {
      const result = await extractText(new Uint8Array(buffer), {
        mergePages: true,
      });
      const rawText = Array.isArray(result.text)
        ? result.text.join("\n")
        : String(result.text ?? "");
      const cleaned = rawText
        .replace(/\r/g, "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, MAX_TEXT_PER_FILE);
      return {
        summary: {
          name,
          kind,
          sizeBytes: buffer.byteLength,
          fromArchive,
          status: cleaned ? "read" : "skipped",
          excerpt: cleaned
            ? cleaned.replace(/\s+/g, " ").slice(0, 180)
            : "PDF had no selectable text layer (scanned image PDF).",
        },
        text: cleaned ? `[PDF: ${name}]\n${cleaned}` : `[PDF: ${name}] (no selectable text)`,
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

  if (kind === "text" || kind === "spreadsheet") {
    const cleaned = buffer
      .toString("utf8")
      .replace(/\0/g, "")
      .trim()
      .slice(0, MAX_TEXT_PER_FILE);
    return {
      summary: {
        name,
        kind,
        sizeBytes: buffer.byteLength,
        fromArchive,
        status: cleaned ? "read" : "skipped",
        excerpt: cleaned ? cleaned.slice(0, 180) : "Empty text file.",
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
          if (entryBuf.byteLength > 12 * 1024 * 1024) {
            filesProcessed.push({
              name: entry.entryName,
              kind: classifyFileKind(entry.entryName),
              sizeBytes: entryBuf.byteLength,
              fromArchive: file.originalname,
              status: "skipped",
              excerpt: "Skipped file larger than 12 MB inside archive.",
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

  const combinedText = [
    params.userNote?.trim() ? `[USER NOTE]\n${params.userNote.trim()}` : "",
    ...textChunks,
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, MAX_TOTAL_CONTEXT);

  const deterministicStops = combinedText
    ? inferStopsFromQuestion(combinedText, []).stops
    : [];
  const deterministicProducts = combinedText
    ? inferProductsFromQuestion(combinedText, [], salesChannel).products
    : [];

  // Extract certificates and BOM rows per individual file so model numbers and expiry dates never bleed across uploads
  const mergedCertsByKey = new Map<string, ExtractedCertificateRecord>();
  const mergedBomByKey = new Map<string, ExtractedProjectPart>();
  const perFileInputs =
    extractedFileTexts.length > 0
      ? extractedFileTexts
      : combinedText
      ? [{ name: "user-note", text: combinedText }]
      : [];

  for (const entry of perFileInputs) {
    const parsedFile = extractStructuredPdfFields(entry.text, entry.name);
    for (const cert of parsedFile.extractedCertificates) {
      const key = `${cert.standard}|${cert.modelNumber ?? ""}|${cert.sourceFile ?? ""}`;
      if (!mergedCertsByKey.has(key)) mergedCertsByKey.set(key, cert);
    }
    for (const part of parsedFile.bomParts) {
      const key = part.name.toLowerCase();
      if (!mergedBomByKey.has(key)) mergedBomByKey.set(key, part);
    }
  }
  const structuredPdf = {
    extractedCertificates: Array.from(mergedCertsByKey.values()),
    bomParts: Array.from(mergedBomByKey.values()),
  };

  const expiredCertGaps = structuredPdf.extractedCertificates
    .map((c) => {
      const expIso = normalizeCertDateIso(c.expiryDate);
      if (expIso && expIso < effectiveAsOfDate) {
        return `Certificate ${c.standard} (${c.sourceFile ?? c.modelNumber ?? "upload"}) expired on ${expIso} (before ${effectiveAsOfDate}).`;
      }
      return null;
    })
    .filter((g): g is string => Boolean(g));

  const fileGaps = [
    ...filesProcessed
      .filter((f) => f.kind === "pdf" && (f.status === "error" || f.status === "skipped"))
      .map((f) =>
        f.status === "error"
          ? `Could not extract text from ${f.name} (corrupt or invalid PDF structure).`
          : `PDF ${f.name} contains no selectable text layer (OCR required).`
      ),
    ...expiredCertGaps,
  ];

  const cfg = getOctoConfig();
  if (!params.skipExternalCalls && cfg.vaultItemMistral && combinedText.trim().length > 0) {
    try {
      const atlasList = JURISDICTION_ATLAS.map((j) => `${j.id}=${j.name}`).join(", ");
      const systemPrompt = [
        "You are a senior hardware, trade, and regulatory research co-pilot analyzing real files uploaded by a user (PDFs, BOMs, spreadsheets, notes, photos, or ZIP archives).",
        "Extract ONLY facts grounded in the uploaded content. NEVER invent fake e-bike or lithium-battery parts if the files are about another product.",
        `Today's evaluation date is ${effectiveAsOfDate}. Treat any certificate expiryDate earlier than ${effectiveAsOfDate} as ALREADY EXPIRED (never say 'expires soon'). Always highlight every unreadable/corrupt file and expired certificate.`,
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
          summaryMarkdown: "## What I Read From Your Files\nClear plain-English summary with bullet points covering the product, parts/suppliers found, existing certifications, and top risks or missing items.",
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
              content: `Uploaded files (${filesProcessed.map((f) => f.name).join(", ")}):\n\n${combinedText}${
                fileGaps.length > 0
                  ? `\n\nDeterministic file & expiry alerts detected:\n${fileGaps.map((g) => `- ${g}`).join("\n")}`
                  : ""
              }`,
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

        const extractedParts: ExtractedProjectPart[] = Array.isArray(parsed.extractedParts)
          ? (parsed.extractedParts as Array<Record<string, unknown>>)
              .filter((p) => p && typeof p.name === "string" && p.name.trim())
              .slice(0, 12)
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
              .slice(0, 12)
          : [];

        const gapsAndRisks = Array.isArray(parsed.gapsAndRisks)
          ? parsed.gapsAndRisks
              .map((g) => String(g ?? "").trim())
              .filter(Boolean)
              .slice(0, 8)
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

        const missingFileGapLines = fileGaps.filter((g) => {
          const fnameMatch = g.match(/([A-Za-z0-9._-]+\.(?:pdf|csv|tsv|xlsx|zip))/i);
          if (fnameMatch?.[1]) {
            return !baseSummaryMarkdown.toLowerCase().includes(fnameMatch[1].toLowerCase());
          }
          return !baseSummaryMarkdown.toLowerCase().includes("expired");
        });
        const summaryMarkdown =
          missingFileGapLines.length > 0
            ? `${baseSummaryMarkdown}\n\n### Automated File & Expiry Checks\n${missingFileGapLines.map((g) => `- ${g}`).join("\n")}`
            : baseSummaryMarkdown;

        const mergedParts: ExtractedProjectPart[] = [...extractedParts];
        for (const bp of structuredPdf.bomParts) {
          const existing = mergedParts.find(
            (p) => p.name.toLowerCase() === bp.name.toLowerCase()
          );
          if (!existing) {
            mergedParts.push(bp);
          } else {
            if (!existing.originCountry && bp.originCountry) {
              existing.originCountry = bp.originCountry;
            }
            if (!existing.supplier && bp.supplier) {
              existing.supplier = bp.supplier;
            }
            if (!existing.hsCode && bp.hsCode) {
              existing.hsCode = bp.hsCode;
            }
            if (!existing.partNumber && bp.partNumber) {
              existing.partNumber = bp.partNumber;
            }
          }
        }
        const mergedCertsFound = Array.from(
          new Set([
            ...certificatesFound,
            ...structuredPdf.extractedCertificates.map((c) => c.standard),
          ])
        ).slice(0, 12);
        const mergedGaps = Array.from(new Set([...gapsAndRisks, ...fileGaps])).slice(0, 8);

        return {
          projectTitle,
          productSpec,
          routeStops,
          extractedParts: mergedParts,
          certificatesFound: mergedCertsFound,
          extractedCertificates: structuredPdf.extractedCertificates,
          gapsAndRisks: mergedGaps,
          summaryMarkdown,
          documentContext: combinedText.slice(0, 12_000),
          filesProcessed,
          tourSteps: buildDefaultTourSteps({
            productName,
            routeStops,
            extractedParts: mergedParts,
            gapsAndRisks: mergedGaps,
          }),
          liveAnalyzed: true,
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
  if (structuredPdf.bomParts.length > 0) {
    summaryLines.push("", "### Extracted Parts & Suppliers");
    for (const part of structuredPdf.bomParts.slice(0, 12)) {
      const details = [
        part.originCountry ? `Origin: ${part.originCountry}` : "",
        part.supplier ? `Supplier: ${part.supplier}` : "",
        part.hsCode ? `HS: ${part.hsCode}` : "",
        part.partNumber ? `Model: ${part.partNumber}` : "",
      ].filter(Boolean);
      summaryLines.push(`- **${part.name}**${details.length > 0 ? ` — ${details.join(" · ")}` : ""}`);
    }
  }
  if (structuredPdf.extractedCertificates.length > 0) {
    summaryLines.push("", "### Extracted Certificates");
    for (const cert of structuredPdf.extractedCertificates.slice(0, 12)) {
      const details = [
        cert.modelNumber ? `Model: ${cert.modelNumber}` : "",
        cert.expiryDate ? `Expires: ${cert.expiryDate}` : "",
        cert.sourceFile ? `File: ${cert.sourceFile}` : "",
      ].filter(Boolean);
      summaryLines.push(`- **${cert.standard}**${details.length > 0 ? ` — ${details.join(" · ")}` : ""}`);
    }
  }
  if (fileGaps.length > 0) {
    summaryLines.push("", "### File & Expiry Alerts");
    for (const gap of fileGaps) {
      summaryLines.push(`- ${gap}`);
    }
  }
  summaryLines.push(
    "",
    "Ask any follow-up question in Chat and I'll reason directly over the text extracted from these files."
  );

  const deterministicCerts = structuredPdf.extractedCertificates.map((c) => c.standard);
  return {
    projectTitle: fallbackTitle,
    productSpec: fallbackProduct,
    routeStops: deterministicStops,
    extractedParts: structuredPdf.bomParts,
    certificatesFound: deterministicCerts,
    extractedCertificates: structuredPdf.extractedCertificates,
    gapsAndRisks: fileGaps,
    summaryMarkdown: summaryLines.join("\n"),
    documentContext: combinedText.slice(0, 12_000),
    filesProcessed,
    tourSteps: buildDefaultTourSteps({
      productName: fallbackProduct?.name ?? fallbackTitle,
      routeStops: deterministicStops,
      extractedParts: structuredPdf.bomParts,
      gapsAndRisks: fileGaps,
    }),
    liveAnalyzed: false,
  };
}

function JurisdictionName(id: string): string {
  return (
    JURISDICTION_ATLAS.find((j) => j.id === id)?.name.split(",")[0] ??
    id.toUpperCase()
  );
}
