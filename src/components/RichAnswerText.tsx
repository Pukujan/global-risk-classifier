import { Fragment } from "react";
import { ExternalLink, Sparkles } from "lucide-react";

function renderInlineFormatting(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <span
          key={idx}
          className="px-1.5 py-0.5 rounded bg-zinc-800/90 text-emerald-300 text-xs font-medium"
        >
          {part.slice(1, -1)}
        </span>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function RichAnswerText({
  answer,
  modelUsed,
  sources,
}: {
  answer: string;
  modelUsed?: string;
  sources?: Array<{ title: string; url: string }>;
}) {
  const lines = answer.split(/\r?\n/);

  return (
    <div className="grid gap-2.5 text-sm leading-relaxed text-zinc-200 fade-slide-in">
      <div className="grid gap-1.5">
        {lines.map((rawLine, idx) => {
          const line = rawLine.trim();
          if (!line) return <div key={idx} className="h-1" />;

          if (line.startsWith("### ")) {
            return (
              <h4
                key={idx}
                className="text-sm font-semibold text-zinc-100 mt-1.5"
              >
                {renderInlineFormatting(line.slice(4))}
              </h4>
            );
          }
          if (line.startsWith("## ") || line.startsWith("# ")) {
            const clean = line.replace(/^#+\s*/, "");
            return (
              <h3
                key={idx}
                className="text-base font-semibold text-zinc-100 mt-2"
              >
                {renderInlineFormatting(clean)}
              </h3>
            );
          }
          if (/^[-*•]\s+/.test(line)) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="text-emerald-400 mt-0.5 shrink-0">•</span>
                <span className="text-[13.5px] text-zinc-300">
                  {renderInlineFormatting(line.replace(/^[-*•]\s+/, ""))}
                </span>
              </div>
            );
          }
          const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
          if (numMatch) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="text-emerald-400 font-semibold text-xs mt-0.5 shrink-0">
                  {numMatch[1]}
                </span>
                <span className="text-[13.5px] text-zinc-300">
                  {renderInlineFormatting(numMatch[2])}
                </span>
              </div>
            );
          }
          return (
            <p key={idx} className="m-0 text-[13.5px] sm:text-sm text-zinc-200">
              {renderInlineFormatting(line)}
            </p>
          );
        })}
      </div>

      {((sources && sources.length > 0) || modelUsed) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {modelUsed && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-zinc-400">
              <Sparkles size={11} className="text-emerald-400" />
              <span>{modelUsed}</span>
            </span>
          )}
          {sources?.slice(0, 4).map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-sky-400 hover:border-sky-400/50 hover:text-sky-300 transition-colors"
            >
              <span className="truncate max-w-[200px]">{s.title}</span>
              <ExternalLink size={11} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
