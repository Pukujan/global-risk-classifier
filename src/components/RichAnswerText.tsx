import { useEffect, useRef, useState } from "react";
import { ArrowRight, ExternalLink, GitBranch } from "lucide-react";

function renderInline(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-0.5 text-[#78D5E3] underline underline-offset-2 hover:text-[#F1F5F9]"
        >
          <span>{linkMatch[1]}</span>
          <ExternalLink size={10} className="shrink-0" />
        </a>
      );
    }
    if (part.startsWith("***") && part.endsWith("***") && part.length > 6) {
      return (
        <strong key={idx} className="font-semibold italic text-[#EBF4FA]">
          {part.slice(3, -3)}
        </strong>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#EBF4FA]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono-code px-1.5 py-0.5 rounded-[5px] bg-[#0D1924] text-[#78D5E3] text-[0.86em] border border-[#78D5E3]/25"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (
      part.startsWith("*") &&
      part.endsWith("*") &&
      part.length > 2 &&
      !part.startsWith("**")
    ) {
      return (
        <em key={idx} className="italic text-[#EBF4FA]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function isTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith("|") && t.endsWith("|") && t.split("|").length >= 3;
}

function isTableDivider(line: string): boolean {
  const t = line.trim();
  if (!isTableRow(t)) return false;
  const cells = t
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());
}

function sanitizeDirectives(raw: string): string {
  return raw
    .replace(/\[\[(?:WORKSPACE_ACTION|UI_CONTEXT|A2UI_CHOICES|AGENT_UI):[\s\S]*?\]\]/g, "")
    .replace(/\[\[(?:WORKSPACE_ACTION|UI_CONTEXT|A2UI_CHOICES|AGENT_UI):[\s\S]*$/g, "")
    .trim();
}

function parseMermaidSteps(code: string): Array<{ from: string; to: string; edgeLabel?: string }> {
  const labelMap = new Map<string, string>();
  const cleanNodeLabel = (raw: string): string => {
    const trimmed = raw.trim();
    const idMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\s*(?:\[\s*"?([^"\]]+)"?\s*\]|\(\s*"?([^")]+)"?\s*\)|\{\s*"?([^"}]+)"?\s*\})?/);
    if (!idMatch) return trimmed.replace(/["`]/g, "");
    const id = idMatch[1];
    const explicit = (idMatch[2] ?? idMatch[3] ?? idMatch[4] ?? "").trim();
    if (explicit) {
      labelMap.set(id, explicit);
      return explicit;
    }
    return labelMap.get(id) ?? id.replace(/[_-]+/g, " ");
  };

  const edges: Array<{ from: string; to: string; edgeLabel?: string }> = [];
  for (const rawLine of code.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/;$/, "");
    if (
      !line ||
      /^(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|subgraph|end|style|classDef|linkStyle|click|%%)/i.test(
        line
      )
    ) {
      continue;
    }
    // Stand-alone node definitions like A[Battery Factory]
    const defMatch = line.match(/^([A-Za-z0-9_.-]+)\s*[\[\(\{]"?([^"\]\)\}]+)"?[\]\)\}]$/);
    if (defMatch) {
      labelMap.set(defMatch[1], defMatch[2].trim());
      continue;
    }
    // Arrow transitions: A -->|label| B or A -- label --> B or A -> B
    const arrowPipe = line.match(/^(.+?)\s*-{1,2}>\s*\|([^|]+)\|\s*(.+)$/);
    if (arrowPipe) {
      edges.push({
        from: cleanNodeLabel(arrowPipe[1]),
        edgeLabel: arrowPipe[2].trim(),
        to: cleanNodeLabel(arrowPipe[3]),
      });
      continue;
    }
    const arrowSimple = line.match(/^(.+?)\s*(?:-->|==>|-.->|->)\s*(.+)$/);
    if (arrowSimple) {
      edges.push({
        from: cleanNodeLabel(arrowSimple[1]),
        to: cleanNodeLabel(arrowSimple[2]),
      });
    }
  }
  return edges.slice(0, 8);
}

export function RichAnswerText({
  text,
  sources,
  compact = false,
  streaming = false,
}: {
  text: string;
  modelUsed?: string;
  sources?: Array<{ title: string; url: string }>;
  compact?: boolean;
  streaming?: boolean;
}) {
  const cleanedFull = sanitizeDirectives(text);
  const startedStreamingRef = useRef(streaming);
  if (streaming) startedStreamingRef.current = true;

  const [visibleLen, setVisibleLen] = useState<number>(() =>
    streaming ? Math.min(cleanedFull.length, 16) : cleanedFull.length
  );

  // Smooth gliding reveal both during SSE arrival and as the tail finishes — never snap-dumping on completion
  useEffect(() => {
    if (!streaming && !startedStreamingRef.current) {
      setVisibleLen(cleanedFull.length);
      return;
    }
    if (cleanedFull.length < visibleLen) {
      setVisibleLen(cleanedFull.length);
      return;
    }
    if (visibleLen >= cleanedFull.length) return;

    let raf = 0;
    let lastTick = performance.now();
    const step = (now: number) => {
      if (now - lastTick >= 22) {
        lastTick = now;
        setVisibleLen((prev) => {
          const remaining = cleanedFull.length - prev;
          if (remaining <= 0) return prev;
          const stride =
            remaining > 1200
              ? 8
              : remaining > 600
              ? 6
              : remaining > 220
              ? 4
              : remaining > 60
              ? 3
              : 2;
          return Math.min(cleanedFull.length, prev + stride);
        });
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [cleanedFull, streaming, visibleLen]);

  const cleaned =
    streaming || (startedStreamingRef.current && visibleLen < cleanedFull.length)
      ? cleanedFull.slice(0, visibleLen)
      : cleanedFull;
  const lines = cleaned.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ text: string; nested: boolean }> = [];
  let listOrdered = false;

  const bodyCls = compact
    ? "text-[12.5px] leading-[1.6] text-[#C4D7E6]"
    : "text-[14px] leading-[1.68] text-[#C4D7E6]";

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol
          key={`ol-${keyBase}`}
          className="my-1 pl-5 grid gap-1.5 list-decimal marker:text-[#78D5E3]/80 text-[#C4D7E6]"
        >
          {listItems.map((item, i) => (
            <li
              key={i}
              className={`${bodyCls} ${item.nested ? "ml-4 list-[circle]" : ""}`}
            >
              {renderInline(item.text)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul
          key={`ul-${keyBase}`}
          className="my-1 pl-4 grid gap-1.5 list-disc marker:text-[#38BDF8]/80 text-[#C4D7E6]"
        >
          {listItems.map((item, i) => (
            <li
              key={i}
              className={`${bodyCls} ${item.nested ? "ml-4 list-[circle]" : ""}`}
            >
              {renderInline(item.text)}
            </li>
          ))}
        </ul>
      );
    }
    listItems = [];
    listOrdered = false;
  };

  let idx = 0;
  while (idx < lines.length) {
    const rawLine = lines[idx];
    const indent = rawLine.length - rawLine.trimStart().length;
    const line = rawLine.trim();

    if (!line) {
      flushList(idx);
      idx += 1;
      continue;
    }

    // Fenced blocks (convert stray mermaid graphs into visual flow strips rather than raw code dumps)
    if (line.startsWith("```")) {
      flushList(idx);
      const lang = line.slice(3).trim().toLowerCase();
      const fenceLines: string[] = [];
      let endIdx = idx + 1;
      while (endIdx < lines.length && !lines[endIdx].trim().startsWith("```")) {
        fenceLines.push(lines[endIdx]);
        endIdx += 1;
      }
      const codeBody = fenceLines.join("\n").trim();
      if (lang === "mermaid") {
        const steps = parseMermaidSteps(codeBody);
        if (steps.length > 0) {
          blocks.push(
            <div
              key={`flow-${idx}`}
              className="my-2 rounded-[10px] border border-[#94C5E8]/22 bg-[#08131E]/85 p-3 grid gap-2"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#78D5E3]">
                <GitBranch size={12} />
                <span>Visual Flow</span>
              </div>
              <div className="grid gap-1.5">
                {steps.map((st, sIdx) => (
                  <div key={sIdx} className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="rounded-[6px] border border-[#94C5E8]/25 bg-[#0D1924] px-2 py-1 text-[#EBF4FA] font-medium">
                      {st.from}
                    </span>
                    <ArrowRight size={12} className="text-[#78D5E3] shrink-0" />
                    {st.edgeLabel && (
                      <>
                        <span className="text-[11px] text-[#90A8BC] italic">{st.edgeLabel}</span>
                        <ArrowRight size={12} className="text-[#78D5E3] shrink-0" />
                      </>
                    )}
                    <span className="rounded-[6px] border border-[#78D5E3]/35 bg-[#0D1924] px-2 py-1 text-[#78D5E3] font-semibold">
                      {st.to}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        }
      } else if (codeBody) {
        blocks.push(
          <pre
            key={`pre-${idx}`}
            className="my-1.5 rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924] p-2.5 text-xs text-[#EBF4FA] overflow-x-auto font-mono-code"
          >
            <code>{codeBody}</code>
          </pre>
        );
      }
      idx = endIdx < lines.length ? endIdx + 1 : lines.length;
      continue;
    }

    // Markdown Table block
    if (
      isTableRow(line) &&
      idx + 1 < lines.length &&
      isTableDivider(lines[idx + 1])
    ) {
      flushList(idx);
      const headers = splitTableCells(line);
      const rows: string[][] = [];
      let rowIdx = idx + 2;
      while (rowIdx < lines.length && isTableRow(lines[rowIdx])) {
        rows.push(splitTableCells(lines[rowIdx]));
        rowIdx += 1;
      }

      blocks.push(
        <div
          key={`tbl-${idx}`}
          className="my-2 rounded-[9px] border border-[#94C5E8]/22 bg-[#08131E]/90 overflow-x-auto"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-[#040B12] border-b border-[#94C5E8]/18">
                {headers.map((cell, ci) => (
                  <th
                    key={ci}
                    className="px-2.5 py-2 font-semibold text-[#EBF4FA] whitespace-nowrap"
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#94C5E8]/12">
              {rows.map((row, ri) => (
                <tr key={ri} className="align-top">
                  {headers.map((_, ci) => (
                    <td
                      key={ci}
                      className={`px-2.5 py-2 leading-relaxed ${
                        ci === 0
                          ? "font-semibold text-[#EBF4FA] bg-[#040B12]/45 min-w-[100px]"
                          : "text-[#BDD0E0] min-w-[120px]"
                      }`}
                    >
                      {renderInline(row[ci] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

      idx = rowIdx;
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(line)) {
      flushList(idx);
      blocks.push(
        <hr key={`hr-${idx}`} className="my-2 border-0 border-t border-[#94C5E8]/16" />
      );
      idx += 1;
      continue;
    }

    // Headings (#, ##, ###, ####)
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushList(idx);
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const headingCls =
        level <= 2
          ? compact
            ? "text-[15px] font-semibold leading-snug text-[#EBF4FA] mt-2 first:mt-0 mb-0.5"
            : "font-serif-display text-[20px] leading-[1.2] text-[#EBF4FA] mt-2.5 first:mt-0 mb-0.5"
          : level === 3
          ? compact
            ? "text-[13.5px] font-semibold leading-snug text-[#7DD3FC] mt-2 first:mt-0"
            : "text-[16px] font-semibold leading-snug text-[#EBF4FA] mt-2.5 first:mt-0"
          : compact
          ? "text-[12.5px] font-semibold leading-snug text-[#78D5E3] mt-1.5 first:mt-0"
          : "text-[14px] font-semibold leading-snug text-[#7DD3FC] mt-2 first:mt-0";

      blocks.push(
        <h3 key={`h-${idx}`} className={headingCls}>
          {renderInline(headingText)}
        </h3>
      );
      idx += 1;
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      flushList(idx);
      blocks.push(
        <blockquote
          key={`bq-${idx}`}
          className={`my-1.5 rounded-[8px] border-l-2 border-[#78D5E3] bg-[#0B1722]/85 px-3 py-2 ${bodyCls} text-[#EBF4FA]`}
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
      idx += 1;
      continue;
    }

    // Bullet lists (- or * or •)
    if (/^([-*•])\s+/.test(line)) {
      if (listItems.length > 0 && listOrdered) flushList(idx);
      listOrdered = false;
      listItems.push({
        text: line.replace(/^([-*•])\s+/, ""),
        nested: indent >= 2,
      });
      idx += 1;
      continue;
    }

    // Numbered lists (1. or 1))
    if (/^\d+[.)]\s+/.test(line)) {
      if (listItems.length > 0 && !listOrdered) flushList(idx);
      listOrdered = true;
      listItems.push({
        text: line.replace(/^\d+[.)]\s+/, ""),
        nested: indent >= 2,
      });
      idx += 1;
      continue;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className={`m-0 ${bodyCls}`}>
        {renderInline(line)}
      </p>
    );
    idx += 1;
  }
  flushList(lines.length);

  return (
    <div className={`grid ${compact ? "gap-2" : "gap-2.5"} fade-slide-in`}>
      <div className={`grid ${compact ? "gap-1.5" : "gap-2"}`}>{blocks}</div>

      {sources && sources.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#94C5E8]/12">
          {sources.slice(0, 4).map((src) => (
            <a
              key={src.url}
              href={src.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#78D5E3] underline underline-offset-2 hover:text-[#F1F5F9]"
            >
              <span>{src.title}</span>
              <ExternalLink size={10} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
