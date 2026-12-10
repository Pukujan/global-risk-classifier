import { ExternalLink } from "lucide-react";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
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
    return <span key={idx}>{part}</span>;
  });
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

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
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
    listItems = [];
  };

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    if (line.startsWith("### ") || line.startsWith("## ") || line.startsWith("# ")) {
      flushList(idx);
      const headingText = line.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <h3
          key={`h-${idx}`}
          className="font-serif-display text-[26px] leading-[1.15] text-[#111110] mt-2 first:mt-0 mb-0.5"
        >
          {headingText}
        </h3>
      );
      return;
    }

    if (line.startsWith("- ") || line.startsWith("* ") || /^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^(-|\*|\d+\.)\s+/, ""));
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="m-0 text-[15.5px] text-[#3D3C38] leading-[1.72]">
        {renderInline(line)}
      </p>
    );
  });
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
