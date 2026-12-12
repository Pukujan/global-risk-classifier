import { afterEach, describe, expect, it, vi } from "vitest";
import { listen, parseVoice } from "../src/hands/voice.js";

describe("Desktop voice commands", () => {
  it("recognizes navigation and pointer controls as whole commands", () => {
    expect(parseVoice("Please, open the 3D graph.")).toEqual({
      kind: "open",
      target: "graph",
    });
    expect(parseVoice("Switch to V R")).toEqual({ kind: "open", target: "vr" });
    expect(parseVoice("Open research chat")).toEqual({
      kind: "open",
      target: "chat",
    });
    expect(parseVoice("Click this!")).toEqual({ kind: "click" });
    expect(parseVoice("Reset view")).toEqual({ kind: "reset" });
    expect(parseVoice("Stop listening.")).toEqual({ kind: "stop" });
  });

  it("preserves the question and never treats ambient speech as a query", () => {
    expect(parseVoice("Research: Where is this IC made?")).toEqual({
      kind: "research",
      question: "Where is this IC made?",
    });
    expect(parseVoice("Ask, compare these two")).toEqual({
      kind: "research",
      question: "compare these two",
    });
    for (const text of [
      "Where is this made?",
      "open graph and click",
      "please research...",
      "Research",
      "Ask?",
      "we should research this",
      "researching a component",
      "delete project",
    ]) {
      expect(parseVoice(text)).toEqual({ kind: "unknown" });
    }
  });
});

class FakeRecognition {
  start = vi.fn();
  abort = vi.fn();
  onstart: null | (() => void) = null;
  onend: null | (() => void) = null;
  onerror: null | ((event: { error: string }) => void) = null;
  onresult: null | ((event: ReturnType<typeof speech>) => void) = null;
}

function speech(...texts: string[]) {
  return {
    resultIndex: 0,
    results: texts.map((transcript) => ({ isFinal: true, 0: { transcript } })),
  };
}

function session() {
  const controller = new AbortController();
  const engine = new FakeRecognition();
  const onText = vi.fn();
  const onStatus = vi.fn();
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), {
      webkitSpeechRecognition: class {
        constructor() {
          return engine;
        }
      },
    }),
  );
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), { hidden: false }),
  );
  const start = () => listen(controller.signal, onText, onStatus);
  return { controller, engine, onText, onStatus, start };
}

describe("Browser speech session lifetime", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not start after cancellation or with missing browser capability", () => {
    const { start, engine, controller, onStatus } = session();
    controller.abort();
    start();
    expect(engine.start).not.toHaveBeenCalled();
    vi.stubGlobal("window", {});
    listen(new AbortController().signal, vi.fn(), onStatus);
    expect(onStatus).toHaveBeenCalledWith("Voice unavailable in this browser");
  });

  it("ignores interim, duplicate and late results and stops after a voice stop command", () => {
    const { start, engine, onStatus, onText } = session();
    start();
    engine.onstart?.();
    expect(onStatus).toHaveBeenLastCalledWith("Listening");
    const transcript = engine.onresult!;
    const partial = speech("click");
    partial.results[0].isFinal = false;
    transcript(partial);
    expect(onText).not.toHaveBeenCalled();
    transcript(speech("open globe"));
    transcript(speech("open globe", "stop listening", "click"));
    transcript(speech("open globe", "stop listening", "research accidental"));
    expect(onText.mock.calls).toEqual([["open globe"], ["stop listening"]]);
    expect(engine.abort).toHaveBeenCalledOnce();
    expect(onStatus).toHaveBeenLastCalledWith("Voice off");
  });

  it("aborts even before start completes and suppresses queued callbacks", () => {
    const { start, engine, controller, onStatus, onText } = session();
    start();
    const started = engine.onstart!;
    const queued = engine.onresult!;
    controller.abort();
    started();
    queued(speech("ask about this"));
    expect(engine.abort).toHaveBeenCalledOnce();
    expect(onText).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenCalledOnce();
  });

  it("stops on visibility loss and never restarts automatically", () => {
    const { start, engine, onStatus } = session();
    start();
    Object.assign(document, { hidden: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(engine.abort).toHaveBeenCalledOnce();
    expect(engine.start).toHaveBeenCalledOnce();
    expect(onStatus).toHaveBeenLastCalledWith("Voice off");
  });

  it("keeps terminal errors visible across browser end events", () => {
    const { start, engine, onStatus } = session();
    start();
    const end = engine.onend!;
    engine.onerror?.({ error: "not-allowed" });
    end();
    expect(onStatus).toHaveBeenLastCalledWith(
      "Browser speech or microphone permission denied",
    );
    expect(engine.start).toHaveBeenCalledOnce();
  });
});
