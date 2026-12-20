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
  query: string,
  options?: { throttleMs?: number }
): Promise<{
  ok: boolean;
  corridorId: string;
  timelineVol: GdeltTimelinePoint[];
  timelineTone: GdeltTimelinePoint[];
  anomaly: GdeltAnomalyResult | null;
  unknownGap: string | null;
  sourceUrl: string;
}> {
  const throttleMs =
    options?.throttleMs ?? (process.env.NODE_ENV === "test" ? 0 : 5500);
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
              await new Promise((r) => setTimeout(r, Math.max(1200, throttleMs)));
              continue;
            }
          }
        }
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          const retryWait = res.status === 429 ? Math.max(5500, throttleMs) : 1500;
          await new Promise((r) => setTimeout(r, retryWait));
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
    if (throttleMs > 0) {
      await new Promise((r) => setTimeout(r, throttleMs));
    }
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

interface LogisticFeatureVector {
  xZVol: number; // Clamped Z-score volume anomaly
  xNegTone: number; // Negative media escalation magnitude (>= 0)
  xPortWatch: number; // Port transit drop contraction signal
  xAdvisory: number; // Active official maritime advisories
}

interface LogisticWeights {
  biasOffset: number;
  wZVol: number;
  wNegTone: number;
  wPortWatch: number;
  wAdvisory: number;
}

const PRIOR_WEIGHTS: LogisticWeights = {
  biasOffset: 0,
  wZVol: 0.72,
  wNegTone: 0.35,
  wPortWatch: 1.0,
  wAdvisory: 0.9,
};

function computeFeatureVector(params: {
  gdeltZVol: number | null;
  gdeltTone7d: number | null;
  portwatchTransitDeltaPct: number | null;
  activeOfficialAdvisories: number;
}): LogisticFeatureVector {
  const xZVol =
    params.gdeltZVol !== null ? Math.max(-2.0, Math.min(4.0, params.gdeltZVol)) : 0;
  const xNegTone =
    params.gdeltTone7d !== null && params.gdeltTone7d < -2.0
      ? Math.min(4.0, -2.0 - params.gdeltTone7d)
      : 0;
  const pwDelta = params.portwatchTransitDeltaPct;
  const xPortWatch =
    pwDelta === null
      ? 0
      : pwDelta < -5.0
        ? Math.min(1.9, Math.abs(pwDelta) / 20)
        : pwDelta > 5.0
          ? -Math.min(0.4, pwDelta * 0.015)
          : 0;
  const xAdvisory = Math.min(2.0, Math.max(0, params.activeOfficialAdvisories));
  return { xZVol, xNegTone, xPortWatch, xAdvisory };
}

function scoreLogistic(
  baseLogit: number,
  w: LogisticWeights,
  x: LogisticFeatureVector
): number {
  const logit =
    baseLogit +
    w.biasOffset +
    w.wZVol * x.xZVol +
    w.wNegTone * x.xNegTone +
    w.wPortWatch * x.xPortWatch +
    w.wAdvisory * x.xAdvisory;
  return clampProb(sigmoid(logit));
}

/**
 * River-style prequential Online L2-Regularized Logistic Regression trained strictly on
 * matured 30-day delayed outcomes (`addDaysIso(obs.date, 30) <= asOfDate`).
 * Promotes learned weights only when prequential Brier beats or matches the cold-start prior.
 */
function fitOnlineLogisticModel(params: {
  visibleHistory: CorridorDailyObservation[];
  asOfDate: string;
  baselineRate30d: number;
  includeNonCommercial: boolean;
}): { weights: LogisticWeights; promoted: boolean } {
  const { visibleHistory, asOfDate, baselineRate30d, includeNonCommercial } = params;
  const baseLogit = Math.log(baselineRate30d / (1 - baselineRate30d));
  const maturedIndices: number[] = [];

  for (let i = 0; i < visibleHistory.length; i += 1) {
    const obs = visibleHistory[i];
    if (
      typeof obs.disruptionOccurredNext30d === "boolean" &&
      addDaysIso(obs.date, 30) <= asOfDate
    ) {
      maturedIndices.push(i);
    }
  }

  const maturedPositives = maturedIndices.filter(
    (idx) => visibleHistory[idx].disruptionOccurredNext30d
  ).length;
  const maturedNegatives = maturedIndices.length - maturedPositives;

  // Require both classes to be well-represented before letting online SGD override the cold-start prior
  if (maturedIndices.length < 45 || maturedPositives < 15 || maturedNegatives < 15) {
    return { weights: PRIOR_WEIGHTS, promoted: false };
  }

  const w: LogisticWeights = { ...PRIOR_WEIGHTS, biasOffset: 0 };
  const l2Lambda = 0.03;
  let onlinePosBrier = 0;
  let priorPosBrier = 0;
  let onlineNegBrier = 0;
  let priorNegBrier = 0;
  let evalPos = 0;
  let evalNeg = 0;

  for (let step = 0; step < maturedIndices.length; step += 1) {
    const idx = maturedIndices[step];
    const obs = visibleHistory[idx];
    const histSlice = visibleHistory.slice(0, idx + 1);
    let gdeltZVol: number | null = null;
    let gdeltTone7d: number | null = null;
    if (histSlice.length >= 14) {
      const anomaly = computeGdeltBaselineAnomaly(
        histSlice.map((o) => ({ date: o.date, value: o.gdeltVolume })),
        histSlice.map((o) => ({ date: o.date, value: o.gdeltTone }))
      );
      gdeltZVol = anomaly.zVol;
      gdeltTone7d = anomaly.meanTone7d;
    }

    const pwRaw = includeNonCommercial ? obs.portwatchTransitDeltaPct : null;
    const x = computeFeatureVector({
      gdeltZVol,
      gdeltTone7d,
      portwatchTransitDeltaPct:
        pwRaw !== null && Number.isFinite(pwRaw) ? Number(pwRaw.toFixed(1)) : null,
      activeOfficialAdvisories: obs.officialAdvisoryActive ? 1 : 0,
    });

    const y = obs.disruptionOccurredNext30d ? 1 : 0;
    const pOnline = scoreLogistic(baseLogit, w, x);
    const pPrior = scoreLogistic(baseLogit, PRIOR_WEIGHTS, x);

    // Dual-class prequential Brier referee after initial warmup
    if (step >= 14) {
      const bOnline = (pOnline - y) ** 2;
      const bPrior = (pPrior - y) ** 2;
      if (y === 1) {
        evalPos += 1;
        onlinePosBrier += bOnline;
        priorPosBrier += bPrior;
      } else {
        evalNeg += 1;
        onlineNegBrier += bOnline;
        priorNegBrier += bPrior;
      }
    }

    // Online L2-regularized gradient updates across normalized signal slopes
    const lr = 0.05 / Math.sqrt(1 + step * 0.015);
    const err = pOnline - y;
    w.wZVol = Math.max(0.0, Math.min(3.0, w.wZVol - lr * (err * x.xZVol + l2Lambda * (w.wZVol - PRIOR_WEIGHTS.wZVol))));
    w.wNegTone = Math.max(0.0, Math.min(3.0, w.wNegTone - lr * (err * x.xNegTone + l2Lambda * (w.wNegTone - PRIOR_WEIGHTS.wNegTone))));
    w.wPortWatch = Math.max(0.0, Math.min(3.0, w.wPortWatch - lr * (err * x.xPortWatch + l2Lambda * (w.wPortWatch - PRIOR_WEIGHTS.wPortWatch))));
    w.wAdvisory = Math.max(0.0, Math.min(3.5, w.wAdvisory - lr * (err * x.xAdvisory + l2Lambda * (w.wAdvisory - PRIOR_WEIGHTS.wAdvisory))));
  }

  const totalEval = evalPos + evalNeg;
  const promoted =
    evalPos >= 25 &&
    evalNeg >= 40 &&
    (onlinePosBrier + onlineNegBrier) / totalEval <= (priorPosBrier + priorNegBrier) / totalEval - 0.012 &&
    onlinePosBrier / evalPos <= priorPosBrier / evalPos + 0.01 &&
    onlineNegBrier / evalNeg <= priorNegBrier / evalNeg + 0.01;
  return { weights: promoted ? w : PRIOR_WEIGHTS, promoted };
}

/**
 * Calibrated 30-day statistical corridor disruption forecaster.
 * Uses River-style online logistic regression on strictly matured 30d delayed labels,
 * falling back to the cold-start logistic prior until learned weights beat it on Brier.
 * Strictly enforces point-in-time filtering (`obs.date <= asOfDate`) to prevent lookahead leakage.
 */
export function forecastCorridor30d(params: {
  corridorId: CorridorId | string;
  asOfDate: string;
  dailyHistory: CorridorDailyObservation[];
  activeOfficialAdvisoriesCount?: number;
  includeNonCommercial?: boolean;
  mode?: "auto" | "prior_only";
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

  // Only labels whose 30-day evaluation window has already matured by `asOfDate` can train/calibrate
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
  const gdeltObs = visibleHistory.filter((o) => o.gdeltVolume > 0);
  if (gdeltObs.length >= 14) {
    const anomaly = computeGdeltBaselineAnomaly(
      gdeltObs.map((o) => ({ date: o.date, value: o.gdeltVolume })),
      gdeltObs.map((o) => ({ date: o.date, value: o.gdeltTone }))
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

  const drivers: string[] = [];
  if (gdeltZVol !== null && gdeltZVol >= 1.25) {
    drivers.push(`GDELT 7d media volume surge (+${gdeltZVol.toFixed(2)}σ above baseline)`);
  }
  if (gdeltTone7d !== null && gdeltTone7d < -2.0) {
    drivers.push(`Negative media tone (${gdeltTone7d.toFixed(1)}) indicating heightened escalation`);
  }
  if (portwatchTransitDeltaPct !== null && portwatchTransitDeltaPct < -5.0) {
    drivers.push(
      `IMF PortWatch transit contraction (${portwatchTransitDeltaPct.toFixed(1)}% YoY, non-commercial R&D)`
    );
  }
  if (activeOfficialAdvisories > 0) {
    drivers.push(
      `${activeOfficialAdvisories} active official maritime advisories (MARAD / canal notice)`
    );
  }

  if (drivers.length === 0) {
    drivers.push("Within normal historical variability band for this corridor");
  }

  const features = computeFeatureVector({
    gdeltZVol,
    gdeltTone7d,
    portwatchTransitDeltaPct,
    activeOfficialAdvisories,
  });
  const baseLogit = Math.log(baselineRate30d / (1 - baselineRate30d));
  const useOnline = params.mode !== "prior_only";
  const fitted = useOnline
    ? fitOnlineLogisticModel({
        visibleHistory,
        asOfDate,
        baselineRate30d,
        includeNonCommercial,
      })
    : { weights: PRIOR_WEIGHTS, promoted: false };

  const disruptionProb30d = scoreLogistic(baseLogit, fitted.weights, features);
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
    modelVersion: fitted.promoted
      ? "grc-corridor-online-logreg-v2"
      : "grc-corridor-prior-v1",
    nonCommercialFeaturesUsed: portwatchTransitDeltaPct !== null,
    unknownGaps,
  };
}

/**
 * Rolling walk-forward backtest evaluating strictly point-in-time 30-day predictions
 * vs realized forward disruption outcomes. Benchmarks online logistic regression against
 * both the trailing historical base rate and the hand-weighted cold-start prior.
 */
export function runWalkForwardBacktest(
  corridorId: CorridorId | string,
  dailyHistory: CorridorDailyObservation[],
  options?: { minTrainDays?: number; stepDays?: number; includeNonCommercial?: boolean }
): WalkForwardBacktestReport {
  const sorted = [...dailyHistory].sort((a, b) => a.date.localeCompare(b.date));
  const minTrainDays = Math.max(30, options?.minTrainDays ?? 90);
  const stepDays = Math.max(1, options?.stepDays ?? 1);

  const pairs: Array<{ pred: number; prior: number; base: number; actual: number; onlineActive: boolean }> = [];
  for (let t = minTrainDays; t < sorted.length - 30; t += stepDays) {
    const obs = sorted[t];
    if (typeof obs.disruptionOccurredNext30d !== "boolean") continue;
    const prefix = sorted.slice(0, t + 1);
    const pred = forecastCorridor30d({
      corridorId,
      asOfDate: obs.date,
      dailyHistory: prefix,
      activeOfficialAdvisoriesCount: obs.officialAdvisoryActive ? 1 : 0,
      includeNonCommercial: options?.includeNonCommercial,
      mode: "auto",
    });
    const prior = forecastCorridor30d({
      corridorId,
      asOfDate: obs.date,
      dailyHistory: prefix,
      activeOfficialAdvisoriesCount: obs.officialAdvisoryActive ? 1 : 0,
      includeNonCommercial: options?.includeNonCommercial,
      mode: "prior_only",
    });
    pairs.push({
      pred: pred.disruptionProb30d,
      prior: prior.disruptionProb30d,
      base: pred.baselineRate30d,
      actual: obs.disruptionOccurredNext30d ? 1 : 0,
      onlineActive: pred.modelVersion === "grc-corridor-online-logreg-v2",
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
      brierPrior: 0,
      brierSkillPrior: 0,
      modelKind: "cold_start_prior",
      calibrationBuckets: [],
    };
  }

  const brierModel = Number(
    (pairs.reduce((acc, p) => acc + (p.pred - p.actual) ** 2, 0) / pairs.length).toFixed(4)
  );
  const brierPrior = Number(
    (pairs.reduce((acc, p) => acc + (p.prior - p.actual) ** 2, 0) / pairs.length).toFixed(4)
  );
  const brierBaseline = Number(
    (pairs.reduce((acc, p) => acc + (p.base - p.actual) ** 2, 0) / pairs.length).toFixed(4)
  );
  const brierSkillScore = Number(
    (1 - brierModel / Math.max(brierBaseline, 1e-6)).toFixed(4)
  );
  const brierSkillPrior = Number(
    (1 - brierPrior / Math.max(brierBaseline, 1e-6)).toFixed(4)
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
    brierPrior,
    brierSkillPrior,
    modelKind: pairs.some((p) => p.onlineActive)
      ? "online_logistic_regression"
      : "cold_start_prior",
    calibrationBuckets,
  };
}
