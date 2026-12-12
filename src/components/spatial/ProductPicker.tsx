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
      className="relative z-10 max-w-full pointer-events-auto text-left text-sm text-sky-50"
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
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={current}
        className="flex max-w-full items-center gap-2 text-left rounded-xl px-3 py-2 bg-[#102638] border border-sky-300/30 hover:border-sky-200"
      >
        <span className="min-w-0 break-words max-w-[min(60vw,300px)]">{current}</span>
        <span className="shrink-0 text-xs text-sky-300">
          {options.length > 1 ? options.length + " products" : "Change"}
        </span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 p-2 w-[min(320px,80vw)] max-h-[54vh] overflow-auto bg-[#081725] border border-sky-200/25 rounded-xl shadow-2xl">
          <p className="px-2 py-1 text-xs text-slate-400">{category}</p>
          {options.map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={name === current}
              onClick={() => choose(name)}
              className="block w-full text-left p-2 rounded-lg hover:bg-white/10 aria-pressed:text-emerald-300"
            >
              {name}
            </button>
          ))}
          <form
            className="flex gap-1 mt-2 border-t border-white/10 pt-2"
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
              className="min-w-0 flex-1 px-2 rounded bg-white/5"
            />
            <button className="bg-sky-200 text-slate-950 rounded px-3 py-2">
              Generate
            </button>
          </form>
          {retry && (
            <button
              type="button"
              className="p-2 text-sky-200"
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
