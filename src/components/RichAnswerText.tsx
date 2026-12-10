import { ExternalLink } from "lucide-react";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#111110]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="font-mono-code px-1.5 py-0.5 rounded-[6px] bg-[#F1EFE9] text-[#111110] text-xs border border-[#111110]/18"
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
        <em key={idx} className="italic text-[#111110]">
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

export function RichAnswerText({
  text,
  sources,
}: {
  text: string;
  modelUsed?: string;
  sources?: Array<{ title: string; url: string }>;
}) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol
          key={`ol-${keyBase}`}
          className="my-1.5 pl-5 grid gap-1.5 list-decimal text-[#3D3C38]"
        >
          {listItems.map((item, i) => (
            <li key={i} className="text-[15.5px] leading-[1.7]">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul
          key={`ul-${keyBase}`}
          className="my-1.5 pl-5 grid gap-1.5 list-disc text-[#3D3C38]"
        >
          {listItems.map((item, i) => (
            <li key={i} className="text-[15.5px] leading-[1.7]">
              {renderInline(item)}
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
    const line = lines[idx].trim();

    if (!line) {
      flushList(idx);
      idx += 1;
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
          className="my-2 rounded-[10px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] shadow-[2px_2px_0_rgba(17,17,16,0.10)] overflow-x-auto"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="bg-[#F1EFE9] border-b-[1.5px] border-[#111110]/18">
                {headers.map((cell, ci) => (
                  <th
                    key={ci}
                    className="px-3.5 py-2.5 font-semibold text-[#111110] whitespace-nowrap"
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111110]/12">
              {rows.map((row, ri) => (
                <tr key={ri} className="align-top">
                  {headers.map((_, ci) => (
                    <td
                      key={ci}
                      className={`px-3.5 py-2.5 leading-relaxed ${
                        ci === 0
                          ? "font-semibold text-[#111110] bg-[#FAF9F6]/60 min-w-[130px]"
                          : "text-[#3D3C38] min-w-[160px]"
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
        <hr key={`hr-${idx}`} className="my-2 border-0 border-t border-[#111110]/15" />
      );
      idx += 1;
      continue;
    }

    // Headings
    if (line.startsWith("### ") || line.startsWith("## ") || line.startsWith("# ")) {
      flushList(idx);
      const headingText = line.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <h3
          key={`h-${idx}`}
          className="font-serif-display text-[26px] leading-[1.15] text-[#111110] mt-2 first:mt-0 mb-0.5"
        >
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
          className="my-1.5 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#F1EFE9] px-4 py-2.5 text-[15px] text-[#111110]"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
      idx += 1;
      continue;
    }

    // Bullet / Numbered lists
    if (line.startsWith("- ") || line.startsWith("* ")) {
      if (listItems.length > 0 && listOrdered) flushList(idx);
      listOrdered = false;
      listItems.push(line.replace(/^[-*]\s+/, ""));
      idx += 1;
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      if (listItems.length > 0 && !listOrdered) flushList(idx);
      listOrdered = true;
      listItems.push(line.replace(/^\d+\.\s+/, ""));
      idx += 1;
      continue;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="m-0 text-[15.5px] text-[#3D3C38] leading-[1.72]">
        {renderInline(line)}
      </p>
    );
    idx += 1;
  }
  flushList(lines.length);

  return (
    <div className="grid gap-2.5 fade-slide-in">
      <div className="grid gap-2">{blocks}</div>

      {sources && sources.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {sources.slice(0, 4).map((src) => (
            <a
              key={src.url}
              href={src.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2 hover:text-[#083D2C]"
            >
              <span>{src.title}</span>
              <ExternalLink size={11} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
