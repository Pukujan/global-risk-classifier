# Global Risk Classifier — Scale, Storage & Forecasting Benchmark Report

Generated live on `2026-12-17T20:20:32.322Z` via `npm run benchmark`.

## 1. 100k+ Passage & Multi-Feed Scale Summary

| Metric | Measured Value |
| --- | --- |
| Total Medallion Records + Structured Passages | **168,162** |
| Sanctions Corpus (`Trade.gov CSL + EU FSF + UK FCDO + DHS UFLPA`) | **32,343** entities |
| Customs Tariff Lines (`USITC HTS + Chapter 99 Overlays`) | **35,819** rows |
| Section-Chunked Statutory RAG Passages | **100,000** passages |

## 2. DuckLake ZSTD Parquet Compression & Incremental Skip Savings

| Metric | Measured Result |
| --- | --- |
| Uncompressed Logical Size | **83.84 MB** |
| ZSTD Parquet Compressed Size | **0.26 MB** |
| Measured Compression Ratio | **319.4x** |
| Cloudflare R2 Permanent 10 GB Free-Tier Usage | **0.003%** ($0/month storage cost) |
| Compression Throughput Time | **1223 ms** |
| SHA-256 Unchanged Re-Sync Upload Reduction | **100%** skipped |

## 3. Selective Prose RAG vs. Brute-Force Indexing + Scalar Quantization

| Architecture Choice | Vectors / RAM Footprints |
| --- | --- |
| Brute-Force All Tables (`float32`, 1024-d) | `168,162` vectors · **656.9 MB** |
| Selective Prose-Only RAG + Qdrant `int8` Quantization | `100,000` vectors · **97.7 MB** |
| Vector Memory Reduction Factor | **6.72x smaller** |

## 4. Live In-Process Serving Latency (`p50 / p95 / p99`)

| Operation | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | --- | --- | --- |
| Entity Screening (32,343 rows, IDF + JW) | 735.537 | 1316.398 | 1814.514 |
| Tariff Lane Stack Lookup | 0.332 | 1.735 | 3.535 |
| Point-in-Time 30-Day Corridor Forecast (360d history) | 1.332 | 2.796 | 4.236 |

## 5. Walk-Forward 30-Day Corridor Disruption Backtest (Zero Future Lookahead)

| Metric | Measured Value |
| --- | --- |
| Rolling Out-of-Sample Checkpoints | **240** days |
| Baseline Brier Score (Trailing Historical Rate) | **0.2703** |
| Cold-Start Logistic Prior Brier / BSS | **0.1219** (BSS **0.549**) |
| Walk-Forward Online Logistic Regression Brier / BSS | **0.1033** (BSS **0.6178**) |
| Active Promoted Model | **online_logistic_regression** |

```json
{
  "generatedAt": "2026-12-17T20:20:32.322Z",
  "totalDocsAndRecords": 168162,
  "sanctionsRows": 32343,
  "tariffRows": 35819,
  "ragPassages": 100000,
  "compression": {
    "rawMb": 83.84,
    "zstdMb": 0.26,
    "ratio": 319.4,
    "r2FreePct": 0.003,
    "durationMs": 1223
  },
  "incrementalSkipSavingsPct": 100,
  "ragQuantization": {
    "bruteForceVectors": 168162,
    "selectiveVectors": 100000,
    "bruteForceFloat32Mb": 656.9,
    "selectiveInt8Mb": 97.7,
    "vectorMemorySavingsFactor": 6.72
  },
  "latencyMs": {
    "entityScreening32k": {
      "p50Ms": 735.537,
      "p95Ms": 1316.398,
      "p99Ms": 1814.514
    },
    "tariffLookup5kWindow": {
      "p50Ms": 0.332,
      "p95Ms": 1.735,
      "p99Ms": 3.535
    },
    "corridorForecast360d": {
      "p50Ms": 1.332,
      "p95Ms": 2.796,
      "p99Ms": 4.236
    }
  },
  "walkForwardBacktest": {
    "corridorId": "red_sea_suez",
    "horizonDays": 30,
    "samples": 240,
    "brierModel": 0.1033,
    "brierBaseline": 0.2703,
    "brierSkillScore": 0.6178,
    "brierPrior": 0.1219,
    "brierSkillPrior": 0.549,
    "modelKind": "online_logistic_regression",
    "calibrationBuckets": [
      {
        "bucketLabel": "0-25%",
        "count": 59,
        "meanPredictedProb": 0.2242,
        "observedDisruptionRate": 0
      },
      {
        "bucketLabel": "25-50%",
        "count": 46,
        "meanPredictedProb": 0.3307,
        "observedDisruptionRate": 0
      },
      {
        "bucketLabel": "50-75%",
        "count": 43,
        "meanPredictedProb": 0.6128,
        "observedDisruptionRate": 0
      },
      {
        "bucketLabel": "75-100%",
        "count": 92,
        "meanPredictedProb": 0.9532,
        "observedDisruptionRate": 1
      }
    ]
  }
}
```
