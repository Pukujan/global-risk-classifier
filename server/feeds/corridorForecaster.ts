import type {
  CorridorDailyObservation,
  CorridorDisruptionForecast,
  CorridorId,
  WalkForwardBacktestReport,
  WalkForwardCalibrationBucket,
} from "../dataModel.js";
import { fetchWithTimeout } from "./feedUtils.js";

const POLITE_UA =
  "GlobalRiskClassifierBot/1.0 (Compliance Research; +https://github.com/Pukujan/global-risk-classifier)";

export interface GdeltTimelinePoint {
  date: string;
  value: number;
}

export interface GdeltAnomalyResult {
  zVol: number;
  muBase: number;
  sigmaBase: number;
  mu7d: number;
  meanTone7d: number | null;
  mediaSignalScore: number; // [0, 10]
}

interface CircuitBreakerState {
  consecutiveFailures: number;
  circuitOpenUntilMs: number;
}

const gdeltBreaker: CircuitBreakerState = {
  consecutiveFailures: 0,
  circuitOpenUntilMs: 0,
};

export function resetGdeltCircuitBreaker(): void {
  gdeltBreaker.consecutiveFailures = 0;
  gdeltBreaker.circuitOpenUntilMs = 0;
}

export function getGdeltCircuitBreakerState(): Readonly<CircuitBreakerState> {
  return { ...gdeltBreaker };
}

/**
 * Computes 83-day baseline mean/std vs 7-day recent GDELT volume intensity Z-score
 * plus optional negative tone pressure, mapped to [0.0, 10.0] as `media_signal`.
 */
export function computeGdeltBaselineAnomaly(
  timelineVol: GdeltTimelinePoint[],
  timelineTone?: GdeltTimelinePoint[]
): GdeltAnomalyResult {
  if (timelineVol.length < 8) {
    return {
      zVol: 0,
      muBase: 0,
      sigmaBase: 0,
      mu7d: 0,
      meanTone7d: null,
      mediaSignalScore: 0,
    };
  }

  const baseline = timelineVol.slice(0, -7).map((p) => Number(p.value) || 0);
  const recent = timelineVol.slice(-7).map((p) => Number(p.value) || 0);

  const muBase = baseline.reduce((acc, v) => acc + v, 0) / baseline.length;
  const variance =
    baseline.reduce((acc, v) => acc + (v - muBase) ** 2, 0) /
    Math.max(1, baseline.length - 1);
  const sigmaBase = Math.sqrt(variance);
  const mu7d = recent.reduce((acc, v) => acc + v, 0) / recent.length;
  const zVol = (mu7d - muBase) / Math.max(sigmaBase, 0.05);

  let meanTone7d: number | null = null;
  if (Array.isArray(timelineTone) && timelineTone.length >= 1) {
    const toneRecent = timelineTone.slice(-7).map((p) => Number(p.value) || 0);
    meanTone7d = Number(
      (toneRecent.reduce((acc, v) => acc + v, 0) / toneRecent.length).toFixed(2)
    );
  }

  const toneBoost =
    meanTone7d !== null && meanTone7d < -2.0 ? Math.min(2.0, (-2.0 - meanTone7d) * 0.4) : 0;
  const rawScore = 3.5 + zVol * 1.4 + toneBoost;
  const mediaSignalScore = Number(Math.max(0, Math.min(10, rawScore)).toFixed(2));

  return {
    zVol: Number(zVol.toFixed(3)),
    muBase: Number(muBase.toFixed(4)),
    sigmaBase: Number(sigmaBase.toFixed(4)),
    mu7d: Number(mu7d.toFixed(4)),
    meanTone7d,
    mediaSignalScore,
  };
}

export async function fetchGdeltCorridorTimeline(
  corridorId: CorridorId | string,
  query: string
): Promise<{
  ok: boolean;
  corridorId: string;
  timelineVol: GdeltTimelinePoint[];
  timelineTone: GdeltTimelinePoint[];
  anomaly: GdeltAnomalyResult | null;
  unknownGap: string | null;
  sourceUrl: string;
}> {
  const volUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    query
  )}&mode=timelinevol&timespan=90d&format=json`;
  const toneUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    query
  )}&mode=timelinetone&timespan=90d&format=json`;

  if (Date.now() < gdeltBreaker.circuitOpenUntilMs) {
    return {
      ok: false,
      corridorId,
      timelineVol: [],
      timelineTone: [],
      anomaly: null,
      unknownGap: "gdelt_media_signal_unavailable",
      sourceUrl: volUrl,
    };
  }

  try {
    const fetchGdeltJson = async (url: string) => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const res = await fetchWithTimeout(url, {
          timeoutMs: 12_000,
          headers: { "User-Agent": POLITE_UA, Accept: "application/json" },
        });
        if (res.ok) {
          const text = await res.text();
          try {
            return {
              ok: true as const,
              json: JSON.parse(text) as {
                timeline?: Array<{ data?: Array<{ date?: string; value?: number }> }>;
              },
            };
          } catch {
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 1200));
              continue;
            }
          }
        }
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        return { ok: false as const, status: res.status };
      }
      return { ok: false as const, status: 503 };
    };

    const volFetched = await fetchGdeltJson(volUrl);
    if (!volFetched.ok) {
      throw new Error(`GDELT HTTP ${volFetched.status}`);
    }
    const volJson = volFetched.json;
    await new Promise((r) => setTimeout(r, 250));
    const toneFetched = await fetchGdeltJson(toneUrl).catch(() => null);
    const rawVol = volJson.timeline?.[0]?.data ?? [];
    const timelineVol: GdeltTimelinePoint[] = rawVol
      .filter((p) => p.date && Number.isFinite(Number(p.value)))
      .map((p) => ({
        date: String(p.date).slice(0, 8),
        value: Number(p.value),
      }));

    if (timelineVol.length < 14) {
      throw new Error("Insufficient GDELT timeline series length");
    }

    let timelineTone: GdeltTimelinePoint[] = [];
    if (toneFetched && toneFetched.ok) {
      const toneJson = toneFetched.json;
      timelineTone = (toneJson.timeline?.[0]?.data ?? [])
        .filter((p) => p.date && Number.isFinite(Number(p.value)))
        .map((p) => ({
          date: String(p.date).slice(0, 8),
          value: Number(p.value),
        }));
    }

    gdeltBreaker.consecutiveFailures = 0;
    gdeltBreaker.circuitOpenUntilMs = 0;

    return {
      ok: true,
      corridorId,
      timelineVol,
      timelineTone,
      anomaly: computeGdeltBaselineAnomaly(timelineVol, timelineTone),
      unknownGap: null,
      sourceUrl: volUrl,
    };
  } catch {
    gdeltBreaker.consecutiveFailures += 1;
    if (gdeltBreaker.consecutiveFailures >= 2) {
      gdeltBreaker.circuitOpenUntilMs = Date.now() + 120_000;
    }
    return {
      ok: false,
      corridorId,
      timelineVol: [],
      timelineTone: [],
      anomaly: null,
      unknownGap: "gdelt_media_signal_unavailable",
      sourceUrl: volUrl,
    };
  }
}

function addDaysIso(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function clampProb(p: number): number {
  return Number(Math.max(0.01, Math.min(0.99, p)).toFixed(4));
}

/**
 * Calibrated 30-day statistical corridor disruption forecaster.
 * Strictly enforces point-in-time filtering (`obs.date <= asOfDate`) to prevent lookahead leakage.
 */
export function forecastCorridor30d(params: {
  corridorId: CorridorId | string;
  asOfDate: string;
  dailyHistory: CorridorDailyObservation[];
  activeOfficialAdvisoriesCount?: number;
  includeNonCommercial?: boolean;
}): CorridorDisruptionForecast {
  const asOfDate = params.asOfDate.slice(0, 10);
  const includeNonCommercial =
    params.includeNonCommercial ?? process.env.ENABLE_NC_RESEARCH_FEEDS === "true";

  // Strict point-in-time cutoff: never inspect any observation dated after `asOfDate`
  const visibleHistory = params.dailyHistory
    .filter((obs) => obs.date <= asOfDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  const unknownGaps: string[] = [];
  if (!includeNonCommercial) {
    unknownGaps.push("non_commercial_portwatch_disabled");
  }

  // Only labels whose 30-day evaluation window has already matured by `asOfDate` can calibrate base rate
  const maturedLabeled = visibleHistory.filter(
    (obs) =>
      typeof obs.disruptionOccurredNext30d === "boolean" &&
      addDaysIso(obs.date, 30) <= asOfDate
  );

  const rawBaseRate =
    maturedLabeled.length >= 10
      ? maturedLabeled.filter((o) => o.disruptionOccurredNext30d).length / maturedLabeled.length
      : 0.22;
  const baselineRate30d = clampProb(Math.max(0.05, Math.min(0.85, rawBaseRate)));

  let gdeltZVol: number | null = null;
  let gdeltTone7d: number | null = null;
  if (visibleHistory.length >= 14) {
    const anomaly = computeGdeltBaselineAnomaly(
      visibleHistory.map((o) => ({ date: o.date, value: o.gdeltVolume })),
      visibleHistory.map((o) => ({ date: o.date, value: o.gdeltTone }))
    );
    gdeltZVol = anomaly.zVol;
    gdeltTone7d = anomaly.meanTone7d;
  } else {
    unknownGaps.push("insufficient_gdelt_history_for_90d_zscore");
  }

  const latestObs = visibleHistory[visibleHistory.length - 1];
  const rawPwDelta = includeNonCommercial ? (latestObs?.portwatchTransitDeltaPct ?? null) : null;
  const portwatchTransitDeltaPct =
    rawPwDelta !== null && Number.isFinite(rawPwDelta) ? Number(rawPwDelta.toFixed(1)) : null;

  const activeOfficialAdvisories = Math.max(
    0,
    params.activeOfficialAdvisoriesCount ?? (latestObs?.officialAdvisoryActive ? 1 : 0)
  );

  let logit = Math.log(baselineRate30d / (1 - baselineRate30d));
  const drivers: string[] = [];

  if (gdeltZVol !== null) {
    const zContribution = 0.72 * Math.max(-2.0, Math.min(4.0, gdeltZVol));
    logit += zContribution;
    if (gdeltZVol >= 1.25) {
      drivers.push(`GDELT 7d media volume surge (+${gdeltZVol.toFixed(2)}σ above baseline)`);
    }
  }

  if (gdeltTone7d !== null && gdeltTone7d < -2.0) {
    const toneContribution = Math.min(1.4, (-2.0 - gdeltTone7d) * 0.35);
    logit += toneContribution;
    drivers.push(`Negative media tone (${gdeltTone7d.toFixed(1)}) indicating heightened escalation`);
  }

  if (portwatchTransitDeltaPct !== null) {
    if (portwatchTransitDeltaPct < -5.0) {
      const pwContribution = Math.min(1.9, Math.abs(portwatchTransitDeltaPct) * 0.05);
      logit += pwContribution;
      drivers.push(
        `IMF PortWatch transit contraction (${portwatchTransitDeltaPct.toFixed(1)}% YoY, non-commercial R&D)`
      );
    } else if (portwatchTransitDeltaPct > 5.0) {
      logit -= Math.min(0.4, portwatchTransitDeltaPct * 0.015);
    }
  }

  if (activeOfficialAdvisories > 0) {
    logit += Math.min(1.8, activeOfficialAdvisories * 0.9);
    drivers.push(
      `${activeOfficialAdvisories} active official maritime advisories (MARAD / canal notice)`
    );
  }

  if (drivers.length === 0) {
    drivers.push("Within normal historical variability band for this corridor");
  }

  const disruptionProb30d = clampProb(sigmoid(logit));
  const effectiveSampleCount = Math.max(14, maturedLabeled.length || visibleHistory.length);
  const halfWidth = Math.max(0.06, Math.min(0.28, 1.15 / Math.sqrt(effectiveSampleCount)));

  return {
    kind: "statistical_forecast",
    corridorId: params.corridorId,
    asOfDate,
    horizonDays: 30,
    disruptionProb30d,
    confidenceBand: {
      low: clampProb(disruptionProb30d - halfWidth),
      high: clampProb(disruptionProb30d + halfWidth),
    },
    baselineRate30d,
    gdeltZVol,
    gdeltTone7d,
    portwatchTransitDeltaPct,
    activeOfficialAdvisories,
    drivers,
    modelVersion: "grc-corridor-forecast-v1",
    nonCommercialFeaturesUsed: portwatchTransitDeltaPct !== null,
    unknownGaps,
  };
}

/**
 * Rolling walk-forward backtest evaluating strictly point-in-time 30-day predictions
 * vs realized forward disruption outcomes. Never exposes future data to cutoff `t`.
 */
export function runWalkForwardBacktest(
  corridorId: CorridorId | string,
  dailyHistory: CorridorDailyObservation[],
  options?: { minTrainDays?: number; stepDays?: number; includeNonCommercial?: boolean }
): WalkForwardBacktestReport {
  const sorted = [...dailyHistory].sort((a, b) => a.date.localeCompare(b.date));
  const minTrainDays = Math.max(30, options?.minTrainDays ?? 90);
  const stepDays = Math.max(1, options?.stepDays ?? 1);

  const pairs: Array<{ pred: number; base: number; actual: number }> = [];
  for (let t = minTrainDays; t < sorted.length - 30; t += stepDays) {
    const obs = sorted[t];
    if (typeof obs.disruptionOccurredNext30d !== "boolean") continue;
    const pred = forecastCorridor30d({
      corridorId,
      asOfDate: obs.date,
      dailyHistory: sorted.slice(0, t + 1),
      activeOfficialAdvisoriesCount: obs.officialAdvisoryActive ? 1 : 0,
      includeNonCommercial: options?.includeNonCommercial,
    });
    pairs.push({
      pred: pred.disruptionProb30d,
      base: pred.baselineRate30d,
      actual: obs.disruptionOccurredNext30d ? 1 : 0,
    });
  }

  if (pairs.length === 0) {
    return {
      corridorId,
      horizonDays: 30,
      samples: 0,
      brierModel: 0,
      brierBaseline: 0,
      brierSkillScore: 0,
      calibrationBuckets: [],
    };
  }

  const brierModel = Number(
    (pairs.reduce((acc, p) => acc + (p.pred - p.actual) ** 2, 0) / pairs.length).toFixed(4)
  );
  const brierBaseline = Number(
    (pairs.reduce((acc, p) => acc + (p.base - p.actual) ** 2, 0) / pairs.length).toFixed(4)
  );
  const brierSkillScore = Number(
    (1 - brierModel / Math.max(brierBaseline, 1e-6)).toFixed(4)
  );

  const ranges: Array<[string, number, number]> = [
    ["0-25%", 0, 0.25],
    ["25-50%", 0.25, 0.5],
    ["50-75%", 0.5, 0.75],
    ["75-100%", 0.75, 1.01],
  ];
  const calibrationBuckets: WalkForwardCalibrationBucket[] = ranges.map(
    ([label, lo, hi]) => {
      const inBucket = pairs.filter((p) => p.pred >= lo && p.pred < hi);
      if (inBucket.length === 0) {
        return {
          bucketLabel: label,
          count: 0,
          meanPredictedProb: 0,
          observedDisruptionRate: 0,
        };
      }
      return {
        bucketLabel: label,
        count: inBucket.length,
        meanPredictedProb: Number(
          (inBucket.reduce((s, p) => s + p.pred, 0) / inBucket.length).toFixed(4)
        ),
        observedDisruptionRate: Number(
          (inBucket.reduce((s, p) => s + p.actual, 0) / inBucket.length).toFixed(4)
        ),
      };
    }
  );

  return {
    corridorId,
    horizonDays: 30,
    samples: pairs.length,
    brierModel,
    brierBaseline,
    brierSkillScore,
    calibrationBuckets,
  };
}
