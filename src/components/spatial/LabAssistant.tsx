import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AudioLines, Camera, GitBranch, PenLine, X } from "lucide-react";
import { listen, parseVoice } from "../../hands/voice.js";
import { localAction, safeAction, type Action } from "./labActions.js";
import { requestLab, Scenario, ScanProduct } from "./LabTools.js";
import type { VRLiveDashboardData as Data } from "./VRStationDashboards.js";

type Turn = { question: string; answer: string };
type Props = {
  direct: boolean;
  directDisplays: (enabled: boolean) => void;
  hidden: boolean;
  data: Data;
  selected: string | null;
  wide: boolean;
  panels: string[];
  exploded: boolean;
  style: string;
  apply: (a: Action) => void;
  board: () => void;
  ask: (q: string) => void;
};
export function LabAssistant(props: Props) {
  const { data, selected, wide, panels, exploded, style, apply, board, ask } =
    props;
  const [tab, show] = useState<"Talk" | "Scan" | "Scenarios" | null>(null);
  const [draft, write] = useState("");
  const [history, save] = useState<Turn[]>([]);
  const [pending, set] = useState("");
  const [status, report] = useState("");
  const mic = useRef<AbortController>();
  const task = useRef<AbortController>();
  const speaking = useRef("");
  const latest = useRef(send);
  latest.current = send;
  const end = useRef<HTMLDivElement>(null);
  const agent = useMutation({
    mutationFn: ({ body, signal }: { body: object; signal: AbortSignal }) =>
      requestLab(body, signal),
    gcTime: 0,
  });
  const parts = data.supplyChain?.components ?? [];
  function interrupt() {
    task.current?.abort();
    task.current = undefined;
    if (speaking.current) window.speechSynthesis?.cancel();
    speaking.current = "";
    set("");
  }
  function stop() {
    mic.current?.abort();
    mic.current = undefined;
    interrupt();
    report("");
  }
  function dismiss() {
    stop();
    show(null);
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) dismiss();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && tab) {
        e.stopImmediatePropagation();
        dismiss();
      }
    };
    window.addEventListener("keydown", escape, true);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("lab-commands", stop);
    window.addEventListener("pagehide", dismiss);
    return () => {
      window.removeEventListener("keydown", escape, true);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("lab-commands", stop);
      window.removeEventListener("pagehide", dismiss);
    };
  }, [tab]);
  useEffect(() => () => stop(), []);
  useEffect(() => {
    if (props.hidden) dismiss();
  }, [props.hidden]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [history, pending, tab]);
  function echo(text: string) {
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    return (
      speaking.current &&
      speaking.current.length > 0 &&
      clean(speaking.current).includes(clean(text))
    );
  }
  function start() {
    window.dispatchEvent(new Event("lab-conversation"));
    const controller = (mic.current = new AbortController());
    listen(
      controller.signal,
      (text) => {
        if (parseVoice(text).kind === "stop") {
          stop();
          return;
        }
        if (!echo(text)) void latest.current(text);
      },
      (s) => {
        if (!["Listening", "Starting voice…"].includes(s)) {
          stop();
        }
        report(s);
      },
      (text) => {
        if (text.trim() && !echo(text)) interrupt();
      },
    );
  }
  async function send(input: string) {
    const question = input.trim();
    if (!question) return;
    if (mic.current && /^research[,: ]+/i.test(question)) {
      if (!data.busyQuery) research(question.replace(/^research[,: ]+/i, ""));
      else report("Research already running.");
      return;
    }
    interrupt();
    write("");
    const controller = (task.current = new AbortController());
    set(question);
    const part = parts.find((p) => p.id === selected);
    const context = {
      product: data.hasProduct ? data.productName : null,
      route: data.routeStops.length ? data.routeLabel : null,
      panels,
      style,
      exploded,
      selected: part?.component,
      parts: parts.slice(0, 60).map((p) => ({
        id: p.id,
        name: p.component,
        origin: data.hubOverrides[p.id]?.hubName ?? p.primaryOriginName,
        alternative: p.alternateOriginName,
      })),
      evidence: data.followUps.slice(-2).map((t) => t.answer?.slice(0, 1600)),
      history: history.slice(-4),
    };
    let answer: string;
    try {
      const result =
        localAction(question) ??
        (await agent.mutateAsync({
          body: { context, question },
          signal: controller.signal,
        }));
      if (controller.signal.aborted) return;
      apply(
        safeAction(
          result,
          parts.map((p) => p.id),
          wide,
        ),
      );
      answer = result.answer;
    } catch (e) {
      if (controller.signal.aborted) return;
      answer = e instanceof Error ? e.message : "Unable to reach the workshop.";
    }
    save((prev) => [...prev.slice(-11), { question, answer }]);
    set("");
    task.current = undefined;
    if (mic.current && window.speechSynthesis) {
      const speech = new SpeechSynthesisUtterance(answer);
      speaking.current = answer;
      speech.onend = speech.onerror = () => {
        if (speaking.current === answer) speaking.current = "";
      };
      window.speechSynthesis.speak(speech);
    }
  }
  function research(q: string) {
    dismiss();
    ask(q);
  }
  const { direct, directDisplays } = props;
  const seen = useRef(
    data.busyQuery || data.followUps.at(-1)?.streaming
      ? undefined
      : data.followUps.at(-1)?.id,
  );
  const last = data.followUps.at(-1);
  useEffect(() => {
    if (
      !last ||
      data.busyQuery ||
      last.streaming ||
      !last.answer ||
      last.id === seen.current
    )
      return;
    seen.current = last.id;
    if (
      direct &&
      last.answer &&
      !props.hidden &&
      !task.current &&
      tab !== "Scan"
    ) {
      void latest.current(
        "Briefly summarize the latest research and arrange the most useful displays for it.",
      );
    }
  }, [
    last?.id,
    last?.streaming,
    last?.answer,
    data.busyQuery,
    direct,
    props.hidden,
    tab,
  ]);
  const tools = { ask: research, busy: data.busyQuery };
  return (
    <aside
      className={"lab-assist" + (wide && panels.length ? " lab-centered" : "")}
    >
      <div className="flex gap-2 justify-end">
        <button
          className="workshop-glass"
          aria-expanded={!!tab}
          onClick={() => (tab ? dismiss() : show("Talk"))}
        >
          <AudioLines size={17} /> {tab ? "Close lab tools" : "Lab tools"}
          {tab && <X size={15} />}
        </button>
      </div>
      <div hidden={!tab} className="workshop-glass lab-tray">
        <nav aria-label="Lab tools">
          {(
            [
              ["Talk", AudioLines],
              ["Scan", Camera],
              ["Scenarios", GitBranch],
            ] as const
          ).map(([name, Icon]) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => {
                if (tab !== name) {
                  stop();
                  show(name);
                }
              }}
            >
              <Icon size={17} />
              {name}
            </button>
          ))}
          <button
            onClick={() => {
              dismiss();
              board();
            }}
          >
            <PenLine size={17} />
            Draw
          </button>
        </nav>
        {tab === "Talk" && (
          <div className="lab-content">
            <div className="lab-log" role="log">
              {!history.length && (
                <>
                  <strong>Workshop assistant</strong>
                  <p>
                    Ask about a selected part or say “Show sourcing and risk
                    side by side.”
                  </p>
                </>
              )}
              {history.map(({ question, answer }, i) => (
                <div key={i}>
                  <p>{question}</p>
                  {answer}
                </div>
              ))}
              {pending && <p>{pending} …</p>}
              <div ref={end} />
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send(draft);
              }}
            >
              <input
                aria-label="Ask workshop assistant"
                maxLength={1800}
                value={draft}
                placeholder="Ask about the workspace"
                onChange={(e) => write(e.target.value)}
              />
              <div className="flex flex-wrap gap-2 mt-2">
                <button disabled={!draft.trim()}>Send</button>
                <button
                  type="button"
                  disabled={data.busyQuery || !(draft.trim() || history.length)}
                  onClick={() =>
                    research(draft.trim() || history.at(-1)!.question)
                  }
                >
                  Research
                </button>
                <button
                  type="button"
                  aria-pressed={!!mic.current}
                  onClick={mic.current ? stop : start}
                >
                  {mic.current ? "End voice" : "Start voice"}
                </button>
                {(pending || mic.current) && (
                  <button type="button" onClick={interrupt}>
                    Interrupt
                  </button>
                )}
              </div>
            </form>
            <button
              type="button"
              aria-pressed={direct}
              onClick={() => directDisplays(!direct)}
            >
              Auto-arrange after research · {direct ? "On" : "Off"}
            </button>
            <p role="status">
              {status ||
                "Voice uses browser speech services. While listening, questions and workshop context go to the assistant. Say “Research…” to start a lookup or “stop” to end."}
            </p>
          </div>
        )}
        {tab === "Scan" && (
          <div className="lab-content">
            <ScanProduct {...tools} />
          </div>
        )}
        <div hidden={tab !== "Scenarios"} className="lab-content">
          <Scenario {...tools} data={data} selected={selected} />
        </div>
      </div>
    </aside>
  );
}
