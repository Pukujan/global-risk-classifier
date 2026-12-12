import { useEffect, useRef, useState } from "react";
import {
  Hand as HandIcon,
  Mic,
  X,
  RotateCcw,
  Camera,
  Square,
} from "lucide-react";
import type { VRLiveDashboardData } from "../components/spatial/VRStationDashboards.js";
import type { SpatialWorkspace } from "../state/appMachine.js";
import { Interaction, adjacentView } from "./interaction.js";
import { HandTracker } from "./tracking.js";
import { listen, parseVoice } from "./voice.js";
import { resetTargets } from "./targets.js";

type Page = SpatialWorkspace | "chat" | "vr";
type Props = {
  data: VRLiveDashboardData;
  page: Page;
  open: (id: Page) => void;
  ask: (q: string) => void;
};
const pages: Page[] = ["globe", "blueprint", "graph", "analytics"];
const button =
  "flex items-center justify-center gap-2 rounded-xl px-3 min-h-10 text-xs font-semibold text-sky-50 border border-sky-200/20 bg-[#102339] hover:border-sky-200/60 disabled:opacity-45 cursor-pointer";

export function HandDesk(props: Props) {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = matchMedia("(min-width: 960px) and (any-pointer: fine)");
    const sync = () => setDesktop(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return desktop ? <Desktop {...props} /> : null;
}

function Desktop(props: Props) {
  const { data, page } = props;
  const latest = useRef(props);
  latest.current = props;
  const [menu, setMenu] = useState(false);
  const [camera, setCamera] = useState<"idle" | "starting" | "on">("idle");
  const [voice, setVoice] = useState("Voice off");
  const [message, notify] = useState("");
  const [reach, setReach] = useState(1);
  const gain = useRef(1);
  const [count, setCount] = useState(0);
  const [carry, setCarry] = useState<string | null>(null);
  const part = data.supplyChain?.components.find((p) => p.id === carry);
  const video = useRef<AbortController | null>(null);
  const speech = useRef<AbortController | null>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const input = useRef<Interaction | null>(null);
  const listening = voice === "Listening" || voice === "Starting voice…";
  const label = (id: string) =>
    latest.current.data.supplyChain?.components.find((p) => p.id === id)
      ?.component;
  function stopCamera() {
    video.current?.abort();
    video.current = null;
    input.current?.cancel();
    input.current = null;
    setCount(0);
    setCamera("idle");
  }
  function stopVoice() {
    speech.current?.abort();
    speech.current = null;
    setVoice("Voice off");
  }
  function reset() {
    if (input.current) input.current.reset();
    else {
      resetTargets();
      window.dispatchEvent(new Event("lab-hands-reset"));
    }
    setCarry(null);
    notify("View reset");
  }
  useEffect(() => {
    const stop = () => {
      stopCamera();
      stopVoice();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (speech.current || video.current || menu)) {
        e.stopImmediatePropagation();
        stop();
        setMenu(false);
        notify("");
      }
    };
    const cancel = () => input.current?.cancel();
    const visibility = () => {
      if (document.hidden) stop();
    };
    window.addEventListener("lab-conversation",stopVoice);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("resize", cancel);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", cancel, true);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("lab-conversation",stopVoice);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", cancel);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", cancel, true);
      window.removeEventListener("pagehide", stop);
    };
  }, [menu]);
  useEffect(
    () => () => {
      video.current?.abort();
      speech.current?.abort();
    },
    [],
  );
  useEffect(() => {
    input.current?.cancel();
  }, [page]);
  useEffect(() => {
    setCarry(null);
    input.current?.cancel();
  }, [data.activeSessionId, data.productName, data.hasProduct]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 6500);
    return () => clearTimeout(timer);
  }, [message]);

  async function start() {
    if (video.current || !overlay.current) return;
    const controller = new AbortController();
    video.current = controller;
    const signal = controller.signal;
    setCamera("starting");
    notify("");
    const tracker = new HandTracker();
    const engine = new Interaction(overlay.current, {
      message: notify,
      partLabel: label,
      step(dir) {
        const { page, open } = latest.current;
        if (page === "vr") {
          window.dispatchEvent(new CustomEvent("lab-step", { detail: dir }));
        } else open(adjacentView(pages, page, dir));
      },
      transfer(id, h, depth, source) {
        const name = label(id);
        if (!name) return;
        const el = document.elementFromPoint(h.x, h.y);
        const screen = el?.closest("[data-hand-screen]");
        const tab = el?.closest<HTMLElement>("[data-hand-page]")?.dataset
          .handPage as Page | undefined;
        if (screen) {
          screen.dispatchEvent(new CustomEvent("lab-dock", { detail: id }));
          notify(name + " attached to " + screen.getAttribute("aria-label"));
        } else if (tab) {
          setCarry(id);
          latest.current.open(tab);
        } else if (
          source === "dom" &&
          latest.current.page === "vr" &&
          (el?.matches("canvas") || el?.closest("[data-hand-part]"))
        ) {
          window.dispatchEvent(
            new CustomEvent("lab-part-drop", {
              detail: { id, x: h.x, y: h.y, depth },
            }),
          );
          setCarry(null);
        } else if (el?.closest("[data-carry-zone]") || source === "dom") {
          setCarry(id);
        }
      },
    });
    input.current = engine;
    const fail = (msg: string) => {
      if (!signal.aborted) {
        stopCamera();
        notify(msg);
        setMenu(true);
      }
    };
    try {
      const { startCamera } = await import("./camera.js");
      if (signal.aborted) return;
      await startCamera(
        signal,
        (detections) => {
          if (signal.aborted) return;
          const hands = tracker.update(
            detections,
            innerWidth,
            innerHeight,
            performance.now(),
            gain.current,
          );
          setCount(hands.length);
          engine.frame(hands);
        },
        fail,
      );
      if (!signal.aborted) {
        setCamera("on");
        setMenu(false);
      }
    } catch (err) {
      fail(err instanceof Error ? err.message : "Hand tracking unavailable");
    }
  }
  function startVoice() {
    window.dispatchEvent(new Event("lab-commands"));
    if (speech.current) return;
    const controller = new AbortController();
    speech.current = controller;
    listen(
      controller.signal,
      (text) => {
        const cmd = parseVoice(text);
        const { open, ask, data } = latest.current;
        switch (cmd.kind) {
          case "stop":
            stopVoice();
            return;
          case "reset":
            reset();
            return;
          case "open":
            open(cmd.target);
            setMenu(false);
            return;
          case "click":
            if (!input.current) notify("Turn on hands to point and click.");
            else input.current.click();
            return;
          case "research": {
            if (data.busyQuery) {
              notify("Research in progress. Try again when it finishes.");
              return;
            }
            const names =
              input.current?.parts().map(label).filter(Boolean) ?? [];
            const context = names.length
              ? "\nHeld parts of " + data.productName + ": " + names.join(", ")
              : "";
            setMenu(false);
            ask(cmd.question + context);
            return;
          }
          default:
            notify("Try “Open graph” or “Ask where this part comes from”.");
        }
      },
      (status) => {
        setVoice(status);
        if (status !== "Listening" && status !== "Starting voice…")
          speech.current = null;
      },
    );
  }
  return (
    <>
      <canvas
        aria-hidden="true"
        ref={overlay}
        className="fixed inset-0 w-full h-full pointer-events-none z-[150]"
      />
      <div
        data-hand-desk={page}
        data-carry-zone=""
        className="fixed left-4 bottom-4 z-[110] flex flex-col items-start gap-2 text-slate-100"
      >
        {menu && (
          <section
            aria-label="Hands and voice"
            className="w-[320px] max-h-[calc(100dvh-100px)] overflow-auto rounded-3xl border border-sky-100/20 bg-[#081728]/95 backdrop-blur-xl shadow-2xl p-5 grid gap-4 text-[13px] leading-relaxed"
          >
            <div className="flex justify-between items-center">
              <h2 className="font-semibold text-lg">Hands & voice</h2>
              <button
                aria-label="Close controls"
                className={button}
                onClick={() => setMenu(false)}
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-slate-300">
              Point with either hand. Pinch and release to click, or hold and
              move. Grab the same object with both hands to stretch or twist it.
              Release one hand to pass it over.
            </p>
            <p className="text-slate-300">
              Drag a part to this dock to carry it. In the workshop, drop it on
              a display or in open space. Pinch a display header to move it.
            </p>
            <div className="flex items-center justify-between gap-1">
              <span>Reach</span>
              {[0.8, 1, 1.4].map((v, i) => (
                <button
                  key={v}
                  className={button + " aria-pressed:border-emerald-300"}
                  aria-pressed={reach === v}
                  onClick={() => {
                    gain.current = v;
                    setReach(v);
                    input.current?.cancel();
                  }}
                >
                  {["Fine", "Normal", "Far"][i]}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-400">
              Camera frames stay on this device. The tracker downloads its model
              and runtime on first use.
            </p>
            <button
              type="button"
              className={button + " !bg-[#16453e]"}
              onClick={camera === "idle" ? start : stopCamera}
            >
              <Camera size={16} />
              {camera === "idle"
                ? "Enable camera"
                : camera === "starting"
                  ? "Cancel camera startup"
                  : "Stop camera"}
            </button>
            <p className="text-xs text-slate-300">
              Browser speech may send audio to its provider. Say “Open graph”,
              “Click” or “Stop listening”. “Ask…” and “Research…” send the
              question and held part names to research.
            </p>
            <button
              type="button"
              className={button}
              onClick={listening ? stopVoice : startVoice}
            >
              <Mic size={16} />
              {listening ? "Stop listening" : "Enable voice commands"}
            </button>
            <div role="status" className="text-xs text-sky-200">
              {voice}
            </div>
            <button className={button} onClick={reset}>
              <RotateCcw size={15} />
              Reset view & clear pins
            </button>
            <p className="text-xs text-slate-400">
              Esc stops both inputs. Switching tabs stops capture.
            </p>
          </section>
        )}
        {message && (
          <div
            role="status"
            className="max-w-[300px] rounded-xl bg-slate-900 p-3 text-xs text-sky-100"
          >
            {message}
          </div>
        )}
        {part && (
          <div className="flex gap-1">
            <button
              data-hand-part={part.id}
              className={button + " max-w-[210px]"}
              onClick={() =>
                props.ask(
                  "Explain " + part.component + " in " + data.productName,
                )
              }
            >
              <span className="truncate">{part.component}</span>
            </button>
            <button
              className={button}
              aria-label="Clear carried part"
              onClick={() => setCarry(null)}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <div className="flex gap-1 items-center">
          <button
            className={button + " shadow-xl"}
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
          >
            <HandIcon
              size={16}
              className={camera === "on" ? "text-emerald-300" : "text-sky-200"}
            />
            {camera === "idle"
              ? "Hands & voice"
              : camera === "starting"
                ? "Starting…"
                : count
                  ? count === 1
                    ? "1 hand"
                    : "2 hands"
                  : "Show open hands"}
          </button>
          {listening && (
            <button
              aria-label="Mute voice"
              className={button}
              onClick={stopVoice}
            >
              <Mic size={15} className="text-emerald-300" />
              Mic on
            </button>
          )}
          {camera !== "idle" && (
            <button
              aria-label="Stop camera"
              className={button}
              onClick={stopCamera}
            >
              <Square size={14} fill="currentColor" />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
