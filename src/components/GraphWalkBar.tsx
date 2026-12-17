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
  highlights?: string[];
  corridorNote?: string;
  coverage: "reviewed" | "unreviewed";
  sources: Array<{ title: string; url: string }>;
}

export interface GraphWalkBarProps {
  stops: GraphWalkStopItem[];
  activeIndex: number;
  playing: boolean;
  loading: boolean;
  muted: boolean;
  pendingRouteLabels?: string[];
  onStartWalk: () => void;
  onTogglePlay: () => void;
  onSelectStop?: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleMute: () => void;
  onPauseAndReadFull: () => void;
  onStopWalk?: () => void;
}

const ROLE_TAG: Record<RouteStopRole, { label: string; cls: string }> = {
  origin: {
    label: "Made",
    cls: "bg-[#0C2A3E] text-[#BAE6FD] border-[#38BDF8]/40",
  },
  assemble: {
    label: "Assemble",
    cls: "bg-[#1B2240] text-[#C7D2FE] border-[#818CF8]/40",
  },
  transit: {
    label: "Transit",
    cls: "bg-[#3B2609] text-[#FDE68A] border-[#F59E0B]/40",
  },
  use: {
    label: "Use here",
    cls: "bg-[#0B3328] text-[#A7F3D0] border-[#34D399]/40",
  },
  sell: {
    label: "Sell",
    cls: "bg-[#0B3328] text-[#A7F3D0] border-[#00F59B]/40",
  },
};

export function GraphWalkBar({
  stops,
  activeIndex,
  playing,
  loading,
  muted,
  pendingRouteLabels = [],
  onStartWalk,
  onTogglePlay,
  onSelectStop,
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

  const progressPct =
    stops.length > 0
      ? Math.round(
          ((activeIndex + (words.length > 0 ? visibleWords / words.length : 1)) /
            stops.length) *
            100
        )
      : 0;

  return (
    <div className="fixed bottom-4 left-4 right-[66px] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 flex flex-col items-center pointer-events-none">
      {loading && (
        <div className="pointer-events-auto w-full sm:w-[460px] max-w-full rounded-[10px] spatial-glass px-3.5 py-3 mb-2 fade-slide-in grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#00F59B] flex items-center gap-1.5">
              <Loader2 size={13} className="animate-spin" />
              <span>Preparing Globe Walk</span>
            </span>
            {pendingRouteLabels.length > 0 && (
              <span className="font-mono-code text-[11px] text-[#90A8BC] truncate">
                {pendingRouteLabels.join(" → ")}
              </span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-[4px] bg-[#04080B] border border-[#94C5E8]/15 overflow-hidden">
            <div className="h-full w-2/3 rounded-[3px] bg-[#00F59B] animate-pulse" />
          </div>
        </div>
      )}

      {!loading && activeStop && roleMeta && (
        <div className="pointer-events-auto w-full sm:w-[460px] max-w-full rounded-[10px] spatial-glass px-3.5 py-2.5 mb-2 fade-slide-in grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold shrink-0 ${roleMeta.cls}`}
              >
                {roleMeta.label}
              </span>
              <span className="text-[13px] font-semibold text-[#EBF4FA] truncate">
                {activeStop.name}
              </span>
            </div>
            <span className="font-mono-code text-[11px] text-[#90A8BC] shrink-0">
              {activeIndex + 1}/{stops.length}
            </span>
          </div>

          {/* Live Stop Progress Bar + Jumpable Route Steps */}
          <div className="grid gap-1.5">
            <div className="h-1.5 w-full rounded-[4px] bg-[#04080B] border border-[#94C5E8]/15 overflow-hidden">
              <div
                className="h-full rounded-[3px] bg-[#00F59B] transition-all duration-300"
                style={{ width: `${Math.max(6, Math.min(100, progressPct))}%` }}
              />
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {stops.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onSelectStop?.(idx)}
                  className={`px-1.5 py-0.5 rounded-[5px] border font-mono-code text-[10px] cursor-pointer transition-colors ${
                    idx === activeIndex
                      ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B] font-semibold"
                      : idx < activeIndex
                      ? "border-[#38BDF8]/35 bg-[#0C2A3E]/60 text-[#BAE6FD]"
                      : "border-[#94C5E8]/15 bg-[#0D1924]/70 text-[#90A8BC] hover:text-[#EBF4FA]"
                  }`}
                >
                  {idx + 1}. {st.name.split(",")[0]}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={subtitleScrollRef}
            className="max-h-[60px] overflow-y-auto text-[13px] leading-[1.48] text-[#BDD0E0]"
          >
            {streamedLine}
          </div>

          {activeStop.highlights && activeStop.highlights.length > 0 && (
            <ul className="m-0 pl-4 grid gap-1 text-[11.5px] leading-snug text-[#BAE6FD]">
              {activeStop.highlights.slice(0, 3).map((item, i) => (
                <li key={i} className="marker:text-[#00F59B]">
                  {item}
                </li>
              ))}
            </ul>
          )}

          {activeStop.corridorNote && (
            <div className="rounded-[6px] border border-[#38BDF8]/25 bg-[#0C2A3E]/55 px-2.5 py-1 text-[11px] text-[#7DD3FC]">
              {activeStop.corridorNote}
            </div>
          )}
        </div>
      )}

      <div className="pointer-events-auto rounded-[10px] spatial-glass px-1.5 sm:px-2 py-1.5 flex items-center gap-1 sm:gap-1.5 max-w-full">
        <button
          type="button"
          aria-label="Previous stop"
          disabled={!activeStop || activeIndex <= 0}
          onClick={onPrev}
          className="h-[38px] w-[34px] sm:w-[38px] rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924] text-[#EBF4FA] hover:border-[#38BDF8]/50 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:pointer-events-none shrink-0"
        >
          <ChevronLeft size={16} />
        </button>

        <button
          type="button"
          aria-label={playing ? "Pause walk" : "Start walk"}
          disabled={loading}
          onClick={activeStop ? onTogglePlay : onStartWalk}
          className="h-[38px] min-w-[78px] sm:min-w-[92px] px-2.5 sm:px-3 rounded-[8px] border border-[#00F59B]/60 bg-[#00F59B]/15 text-[#00F59B] hover:bg-[#00F59B]/25 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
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
          className="h-[38px] w-[34px] sm:w-[38px] rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924] text-[#EBF4FA] hover:border-[#38BDF8]/50 flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:pointer-events-none shrink-0"
        >
          <ChevronRight size={16} />
        </button>

        <button
          type="button"
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={onToggleMute}
          className={`h-[38px] w-[34px] sm:w-[38px] rounded-[8px] border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
            muted
              ? "border-[#F87171]/40 bg-[#3F1215] text-[#FECACA]"
              : "border-[#94C5E8]/20 bg-[#0D1924] text-[#EBF4FA] hover:border-[#38BDF8]/50"
          }`}
        >
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>

        <button
          type="button"
          aria-label="Read full"
          disabled={!activeStop}
          onClick={onPauseAndReadFull}
          className="h-[38px] px-2 sm:px-3 rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924] text-[#EBF4FA] hover:border-[#38BDF8]/50 text-xs font-semibold flex items-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none shrink-0 whitespace-nowrap"
        >
          <BookOpen size={14} />
          <span>Read full</span>
        </button>
      </div>
    </div>
  );
}
