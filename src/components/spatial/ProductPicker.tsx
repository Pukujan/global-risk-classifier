import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

export function ProductPicker({
  category,
  current,
  options,
  onChoose,
  retry,
}: {
  category: string;
  current: string;
  options: string[];
  onChoose: (name: string) => void;
  retry?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const choose = (name: string) => {
    if (!name.trim()) return;
    setOpen(false);
    onChoose(name.trim());
  };
  return (
    <div
      className="relative z-10 max-w-full pointer-events-auto text-left text-xs text-foreground"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
        e.stopPropagation();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5 max-w-full">
        {options.length > 1 && options.length <= 4 ? (
          <div
            role="group"
            aria-label={category}
            className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card/95 backdrop-blur-md p-1 shadow-sm"
          >
            {options.map((name, idx) => {
              const active = name === current;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => choose(name)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? "bg-secondary text-[var(--accent)] ring-1 ring-[var(--line-strong)] font-semibold"
                      : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                  }`}
                >
                  <span className="font-mono-code text-[10px] opacity-70">{idx + 1}</span>
                  <span className="max-w-[180px] truncate">{name}</span>
                </button>
              );
            })}
            <button
              type="button"
              ref={trigger}
              aria-expanded={open}
              title="More options or enter another product"
              onClick={() => setOpen((v) => !v)}
              className="inline-flex items-center justify-center rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary/60 cursor-pointer"
            >
              <ChevronDown size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            ref={trigger}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            title={current}
            className="flex max-w-full items-center gap-2 text-left rounded-xl px-3 py-2 bg-card/95 backdrop-blur-md border border-border hover:border-[var(--line-strong)] shadow-sm cursor-pointer"
          >
            <span className="min-w-0 break-words max-w-[min(60vw,300px)] font-semibold">{current}</span>
            <span className="shrink-0 text-[11px] text-[var(--accent)] font-medium">
              {options.length > 1 ? options.length + " items" : "Change"}
            </span>
            <ChevronDown size={14} className="text-muted-foreground" />
          </button>
        )}
      </div>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 p-2 w-[min(320px,80vw)] max-h-[54vh] overflow-auto bg-popover border border-border rounded-xl shadow-2xl text-popover-foreground">
          <p className="px-2 py-1 text-[11px] font-medium text-muted-foreground">{category}</p>
          {options.map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={name === current}
              onClick={() => choose(name)}
              className="block w-full text-left p-2 rounded-lg text-xs hover:bg-secondary aria-pressed:bg-secondary aria-pressed:text-[var(--accent)] aria-pressed:font-semibold cursor-pointer"
            >
              {name}
            </button>
          ))}
          <form
            className="flex gap-1.5 mt-2 border-t border-border pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              choose(
                String(new FormData(e.currentTarget).get("product") ?? ""),
              );
            }}
          >
            <input
              name="product"
              aria-label="Another product"
              placeholder="Enter another product"
              required
              maxLength={120}
              className="min-w-0 flex-1 px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-foreground"
            />
            <button className="bg-[var(--accent)] text-background font-semibold text-xs rounded-md px-3 py-1.5 cursor-pointer">
              Generate
            </button>
          </form>
          {retry && (
            <button
              type="button"
              className="p-2 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
              onClick={() => {
                setOpen(false);
                retry();
              }}
            >
              Retry generation
            </button>
          )}
        </div>
      )}
    </div>
  );
}
