type VoiceTarget =
  "globe" | "blueprint" | "graph" | "analytics" | "vr" | "chat";
type VoiceCommand =
  | { kind: "open"; target: VoiceTarget }
  | { kind: "research"; question: string }
  | { kind: "stop" | "click" | "reset" | "unknown" };

const targets = new Map<string, VoiceTarget>([
  ["globe", "globe"],
  ["map", "globe"],
  ["blueprint", "blueprint"],
  ["blue print", "blueprint"],
  ["graph", "graph"],
  ["3d graph", "graph"],
  ["analytics", "analytics"],
  ["vr", "vr"],
  ["v r", "vr"],
  ["vr room", "vr"],
  ["workshop", "vr"],
  ["chat", "chat"],
  ["research chat", "chat"],
]);

/** Only an explicit prefix authorizes forwarding a transcript to research. */
export function parseVoice(text: string): VoiceCommand {
  const spoken = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^please[, ]+ */i, "");
  const command = spoken
    .toLowerCase()
    .replace(/[.!?,]+$/, "")
    .trim();
  if (/^(stop|stop listening|mute|voice off)$/.test(command))
    return { kind: "stop" };
  if (/^(click|click here|click this|select this)$/.test(command))
    return { kind: "click" };
  if (/^(reset|reset view|recenter|recenter view)$/.test(command))
    return { kind: "reset" };

  const open = command.match(
    /^(?:open|show|go to|switch to|enter) (?:the )?(.+)$/,
  );
  const target = open && targets.get(open[1]);
  if (target) return { kind: "open", target };

  const question = spoken
    .match(/^(?:research|ask)(?:[,:] *| )(.+)$/i)?.[1]
    .trim();
  if (question && /[\p{L}\p{N}]/u.test(question))
    return { kind: "research", question };
  return { kind: "unknown" };
}

// Browsers expose either constructor, and TypeScript's DOM library only
// provides the result types. Keep the vendor-specific API local to this file.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult:
    | ((event: {
        resultIndex: number;
        results: SpeechRecognitionResultList;
      }) => void)
    | null;
  start(): void;
  abort(): void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

/** Start one explicitly requested session. Never retry or reacquire the microphone. */
export function listen(
  signal: AbortSignal,
  onText: (text: string) => void,
  onStatus: (status: string) => void,
  onPartial?: (text: string) => void,
): void {
  if (signal.aborted) return;
  const browser =
    typeof window !== "undefined" ? (window as SpeechWindow) : undefined;
  const Engine = browser?.SpeechRecognition ?? browser?.webkitSpeechRecognition;
  if (!Engine) return onStatus("Voice unavailable in this browser");
  if (browser?.isSecureContext === false)
    return onStatus("Voice requires HTTPS or localhost");
  if (document.hidden) return onStatus("Voice off");

  let recognition: Recognition;
  try {
    recognition = new Engine();
  } catch {
    return onStatus("Could not initialize browser speech");
  }
  let finished = false;
  function finish(status: string, ended = false) {
    if (finished) return;
    finished = true;
    signal.removeEventListener("abort", cancel);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", cancel);
    recognition.onstart =
      recognition.onresult =
      recognition.onerror =
      recognition.onend =
        null;
    if (!ended) {
      try {
        recognition.abort();
      } catch {
        /* Already stopped by the browser. */
      }
    }
    if (!signal.aborted) onStatus(status);
  }
  function cancel() {
    finish("Voice off");
  }
  function visibility() {
    if (document.hidden) cancel();
  }
  signal.addEventListener("abort", cancel, { once: true });
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", cancel);

  let nextResult = 0;
  recognition.onstart = () => {
    if (!finished) onStatus("Listening");
  };
  recognition.onresult = ({ resultIndex, results }) => {
    for (
      let i = Math.max(nextResult, resultIndex);
      i < results.length && !finished;
      i++
    ) {
      const result = results[i];
      if (!result.isFinal) { onPartial?.(result[0]?.transcript ?? ""); break; }
      nextResult = i + 1;
      const text = result[0]?.transcript.trim();
      if (!text) continue;
      onText(text);
      if (parseVoice(text).kind === "stop") cancel();
    }
  };
  recognition.onend = () => finish("Voice off", true);
  recognition.onerror = ({ error }) => {
    switch (error) {
      case "service-not-allowed":
      case "not-allowed":
        finish("Browser speech or microphone permission denied");
        break;
      case "audio-capture":
        finish("Microphone unavailable");
        break;
      case "network":
        finish("Browser speech service unreachable");
        break;
      case "no-speech":
        finish("No speech detected");
        break;
      default:
        finish("Browser speech stopped");
    }
  };
  onStatus("Starting voice…");
  if (finished) return;
  try {
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = !!onPartial;
    recognition.start();
  } catch {
    finish("Could not start browser speech");
  }
}
