import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { RouteStopRole } from "../../server/types.js";

export interface GraphWalkStopItem {
  id: string;
  name: string;
  role: RouteStopRole;
  roleLabel: string;
  headline: string;
  spokenScript: string;
  fullMarkdown: string;
  coverage: "reviewed" | "unreviewed";
  sources: Array<{ title: string; url: string }>;
}

export interface GraphWalkBarProps {
  stops: GraphWalkStopItem[];
  activeIndex: number;
  playing: boolean;
  loading: boolean;
  muted: boolean;
  onStartWalk: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleMute: () => void;
  onPauseAndReadFull: () => void;
}

const ROLE_TAG: Record<RouteStopRole, { label: string; cls: string }> = {
  origin: {
    label: "Made",
    cls: "bg-[#DBE9F5] text-[#103252] border-[#103252]/25",
  },
  transit: {
    label: "Transit",
    cls: "bg-[#F6E4C4] text-[#4F3205] border-[#4F3205]/25",
  },
  sell: {
    label: "Sell",
    cls: "bg-[#D7ECE2] text-[#083D2C] border-[#083D2C]/25",
  },
};

export function GraphWalkBar({
  stops,
  activeIndex,
  playing,
  loading,
  muted,
  onStartWalk,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleMute,
  onPauseAndReadFull,
}: GraphWalkBarProps) {
  const activeStop =
    stops.length > 0 && activeIndex >= 0 && activeIndex < stops.length
      ? stops[activeIndex]
      : null;

  const words = useMemo(() => {
    const raw = activeStop?.spokenScript?.trim() ?? "";
    return raw ? raw.split(/\s+/) : [];
  }, [activeStop?.spokenScript]);

  const [visibleWords, setVisibleWords] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const wordTimerRef = useRef<number | null>(null);
  const speechWatchdogRef = useRef<number | null>(null);
  const subtitleScrollRef = useRef<HTMLDivElement | null>(null);

  const onNextRef = useRef(onNext);
  onNextRef.current = onNext;
  const onTogglePlayRef = useRef(onTogglePlay);
  onTogglePlayRef.current = onTogglePlay;

  const lastStopIdRef = useRef<string | null>(null);

  // Reset or reveal subtitle words when switching stops or play state
  useEffect(() => {
    if (!activeStop) {
      lastStopIdRef.current = null;
      setVisibleWords(0);
      return;
    }

    const stopChanged = lastStopIdRef.current !== activeStop.id;
    lastStopIdRef.current = activeStop.id;

    if (stopChanged) {
      setVisibleWords(playing ? Math.min(1, words.length) : words.length);
    } else if (playing) {
      setVisibleWords((prev) =>
        prev >= words.length ? Math.min(1, words.length) : Math.max(1, prev)
      );
    }
  }, [activeStop?.id, playing, words.length]);

  // Smooth word-by-word streaming timer when playing
  useEffect(() => {
    if (wordTimerRef.current !== null) {
      window.clearInterval(wordTimerRef.current);
      wordTimerRef.current = null;
    }
    if (!playing || !activeStop || words.length === 0) return;

    wordTimerRef.current = window.setInterval(() => {
      setVisibleWords((prev) => {
        if (prev >= words.length) {
          if (wordTimerRef.current !== null) {
            window.clearInterval(wordTimerRef.current);
            wordTimerRef.current = null;
          }
          return words.length;
        }
        return prev + 1;
      });
    }, 190);

    return () => {
      if (wordTimerRef.current !== null) {
        window.clearInterval(wordTimerRef.current);
        wordTimerRef.current = null;
      }
    };
  }, [playing, activeStop?.id, words.length]);

  // Keep latest streamed words visible in the 2-3 line subtitle window
  useEffect(() => {
    const el = subtitleScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [visibleWords, activeStop?.id]);

  // Manage TTS audio playback, browser speech fallback, and muted reading timer
  useEffect(() => {
    let cancelled = false;

    const cleanup = () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      if (speechWatchdogRef.current !== null) {
        window.clearTimeout(speechWatchdogRef.current);
        speechWatchdogRef.current = null;
      }
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.src = "";
        } catch {
          // Ignore audio cleanup errors
        }
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      utterRef.current = null;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore speech synthesis cleanup errors
        }
      }
    };

    cleanup();

    if (!playing || !activeStop) {
      return cleanup;
    }

    const advanceOrStop = () => {
      if (cancelled) return;
      setVisibleWords(words.length);
      if (activeIndex < stops.length - 1) {
        onNextRef.current();
      } else {
        onTogglePlayRef.current();
      }
    };

    const startReadingTimer = () => {
      if (cancelled) return;
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
      const durationMs = Math.max(4600, Math.min(12000, words.length * 215 + 900));
      advanceTimerRef.current = window.setTimeout(advanceOrStop, durationMs);
    };

    const speakViaBrowser = () => {
      if (cancelled) return;
      if (
        typeof window === "undefined" ||
        !("speechSynthesis" in window) ||
        typeof SpeechSynthesisUtterance === "undefined"
      ) {
        startReadingTimer();
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(activeStop.spokenScript);
        utter.rate = 1.0;
        utter.pitch = 1.0;
        utterRef.current = utter;

        let settled = false;
        utter.onend = () => {
          settled = true;
          if (!cancelled) advanceOrStop();
        };
        utter.onerror = (ev) => {
          if (cancelled || ev.error === "interrupted" || ev.error === "canceled") {
            return;
          }
          settled = true;
          startReadingTimer();
        };

        window.speechSynthesis.speak(utter);

        // Guard against silent/no-voice environments where speechSynthesis never fires onend
        speechWatchdogRef.current = window.setTimeout(() => {
          if (cancelled || settled) return;
          if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
            startReadingTimer();
          }
        }, 1100);
      } catch {
        startReadingTimer();
      }
    };

    if (muted) {
      startReadingTimer();
      return cleanup;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    void (async () => {
      try {
        const res = await fetch("/api/tts/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: activeStop.spokenScript,
            stopId: activeStop.id,
            role: activeStop.role,
          }),
          signal: controller.signal,
        });

        if (cancelled) return;

        const ctype = (res.headers.get("content-type") ?? "").toLowerCase();
        if (res.ok && ctype.includes("audio/")) {
          const blob = await res.blob();
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          const audio = new Audio(url);
          audioRef.current = audio;

          audio.ontimeupdate = () => {
            if (cancelled || !audio.duration || !Number.isFinite(audio.duration)) return;
            const ratio = Math.min(1, audio.currentTime / audio.duration);
            const target = Math.max(1, Math.ceil(ratio * words.length));
            setVisibleWords((prev) => Math.max(prev, target));
          };
          audio.onended = () => {
            if (!cancelled) advanceOrStop();
          };
          audio.onerror = () => {
            if (!cancelled) speakViaBrowser();
          };

          await audio.play();
          return;
        }

        speakViaBrowser();
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        speakViaBrowser();
      }
    })();

    return cleanup;
  }, [playing, muted, activeStop?.id, activeStop?.spokenScript, activeIndex, stops.length, words.length]);

  const roleMeta = activeStop ? ROLE_TAG[activeStop.role] : null;
  const streamedLine =
    words.length > 0
      ? words.slice(0, Math.max(1, visibleWords)).join(" ")
      : activeStop?.headline ?? "";

  return (
    <div className="fixed bottom-4 left-4 right-[66px] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 flex flex-col items-center pointer-events-none">
      {activeStop && roleMeta && (
        <div className="pointer-events-auto w-full sm:w-[440px] max-w-full rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] shadow-[2px_2px_0_rgba(17,17,16,0.14)] px-3.5 py-2.5 mb-2 fade-slide-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold shrink-0 ${roleMeta.cls}`}
              >
                {roleMeta.label}
              </span>
              <span className="text-[13px] font-semibold text-[#111110] truncate">
                {activeStop.name}
              </span>
            </div>
            <span className="font-mono-code text-[11px] text-[#3D3C38] shrink-0">
              {activeIndex + 1}/{stops.length}
            </span>
          </div>

          <div
            ref={subtitleScrollRef}
            className="mt-1.5 max-h-[60px] overflow-y-auto text-[13px] leading-[1.48] text-[#3D3C38]"
          >
            {streamedLine}
          </div>
        </div>
      )}

      <div className="pointer-events-auto rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] shadow-[2px_2px_0_rgba(17,17,16,0.14)] px-1.5 sm:px-2 py-1.5 flex items-center gap-1 sm:gap-1.5 max-w-full">
        <button
          type="button"
          aria-label="Previous stop"
          disabled={!activeStop || activeIndex <= 0}
          onClick={onPrev}
          className="h-[38px] w-[34px] sm:w-[38px] rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FFFFFF] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:pointer-events-none shrink-0"
        >
          <ChevronLeft size={16} />
        </button>

        <button
          type="button"
          aria-label={playing ? "Pause walk" : "Start walk"}
          disabled={loading}
          onClick={activeStop ? onTogglePlay : onStartWalk}
          className="h-[38px] min-w-[78px] sm:min-w-[92px] px-2.5 sm:px-3 rounded-[8px] border-[1.5px] border-[#0B4F3A] bg-[#0B4F3A] text-[#FAF9F6] hover:bg-[#083D2C] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
        >
          {loading ? (
            <Loader2 size={14} className="animate-spin" />
          ) : playing ? (
            <Pause size={14} />
          ) : (
            <Play size={14} />
          )}
          <span>{playing ? "Pause" : "Walk"}</span>
        </button>

        <button
          type="button"
          aria-label="Next stop"
          disabled={!activeStop || activeIndex >= stops.length - 1}
          onClick={onNext}
          className="h-[38px] w-[34px] sm:w-[38px] rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FFFFFF] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:pointer-events-none shrink-0"
        >
          <ChevronRight size={16} />
        </button>

        <button
          type="button"
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={onToggleMute}
          className={`h-[38px] w-[34px] sm:w-[38px] rounded-[8px] border-[1.5px] flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
            muted
              ? "border-[#7A2318]/30 bg-[#F8E3DF] text-[#7A2318]"
              : "border-[#111110]/18 bg-[#FFFFFF] text-[#111110] hover:bg-[#F1EFE9]"
          }`}
        >
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>

        <button
          type="button"
          aria-label="Read full"
          disabled={!activeStop}
          onClick={onPauseAndReadFull}
          className="h-[38px] px-2 sm:px-3 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FFFFFF] text-[#111110] hover:bg-[#F1EFE9] text-xs font-semibold flex items-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none shrink-0 whitespace-nowrap"
        >
          <BookOpen size={14} />
          <span>Read full</span>
        </button>
      </div>
    </div>
  );
}
