import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

interface MutantSpec {
  id: string;
  description: string;
  file: string;
  target: string;
  replacement: string;
  testFiles: string[];
}

const MUTANTS: MutantSpec[] = [
  {
    id: "M1_USITC_INDENT_INHERITANCE",
    description: "Break USITC 10-digit indent-stack duty inheritance",
    file: "server/feeds/tariffFeeds.ts",
    target: '    const effectiveGeneral = (row.general ?? "").trim() || nearestWith("general");',
    replacement: '    const effectiveGeneral = (row.general ?? "").trim();',
    testFiles: ["tests/synthetic-pdf-and-medallion.test.ts"],
  },
  {
    id: "M2_SHORT_TOKEN_SUBSTRING",
    description: "Re-enable <5-char substring matching in entity resolution",
    file: "server/feeds/entityResolution.ts",
    target: "  if (q.length < 5 || c.length < 5) return false;",
    replacement: "  if (c.includes(q) || q.includes(c)) return true;",
    testFiles: ["tests/synthetic-pdf-and-medallion.test.ts"],
  },
  {
    id: "M3_TEMPORAL_WINDOW_FILTER",
    description: "Bypass corridor pulse temporal window check",
    file: "server/prefetchPipeline.ts",
    target: "    const inRollingWindow = occurredMs >= windowStartMs && occurredMs <= asOfEndMs;",
    replacement: "    const inRollingWindow = true;",
    testFiles: ["tests/data-integrity-red.test.ts"],
  },
  {
    id: "M4_WAP_THIN_CONTENT_GATE",
    description: "Weaken WAP thin-content minimum length threshold",
    file: "server/verifiedPortals.ts",
    target: "    cleanPassage.length < 400 ||",
    replacement: "    cleanPassage.length < 10 ||",
    testFiles: ["tests/rag-and-forecast-evals.test.ts"],
  },
  {
    id: "M5_FORECAST_ZERO_LOOKAHEAD",
    description: "Break point-in-time asOfDate lookahead guard in forecaster",
    file: "server/feeds/corridorForecaster.ts",
    target: "    .filter((obs) => obs.date <= asOfDate)",
    replacement: "    .filter((_obs) => true)",
    testFiles: ["tests/rag-and-forecast-evals.test.ts"],
  },
  {
    id: "M6_NC_PORTWATCH_LICENSE_GATE",
    description: "Bypass commercial-clean license gate for IMF PortWatch",
    file: "server/feeds/maritimeAndStatutes.ts",
    target: "  if (!allowed) {",
    replacement: "  if (false && !allowed) {",
    testFiles: ["tests/synthetic-pdf-and-medallion.test.ts"],
  },
];

function runVitest(testFiles: string[]): number {
  const res = spawnSync(
    process.execPath,
    ["node_modules/.bin/vitest", "run", ...testFiles],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, NODE_ENV: "test" },
      timeout: 45_000,
    }
  );
  return res.status ?? 1;
}

function main() {
  let killed = 0;
  const results: Array<{ id: string; killed: boolean; exitCode: number }> = [];

  for (const mutant of MUTANTS) {
    const absPath = path.resolve(process.cwd(), mutant.file);
    const original = fs.readFileSync(absPath, "utf8");
    const count = original.split(mutant.target).length - 1;
    if (count !== 1) {
      throw new Error(
        `Mutant ${mutant.id} target count in ${mutant.file} is ${count} (expected 1)`
      );
    }

    const mutated = original.replace(mutant.target, mutant.replacement);
    let status = 0;
    try {
      fs.writeFileSync(absPath, mutated, "utf8");
      status = runVitest(mutant.testFiles);
    } finally {
      fs.writeFileSync(absPath, original, "utf8");
      if (fs.readFileSync(absPath, "utf8") !== original) {
        throw new Error(`CRITICAL: Failed to restore ${mutant.file} after ${mutant.id}`);
      }
    }

    const isKilled = status !== 0;
    if (isKilled) killed += 1;
    results.push({ id: mutant.id, killed: isKilled, exitCode: status });
    console.log(
      `[${isKilled ? "KILLED" : "SURVIVED"}] ${mutant.id} — ${mutant.description} (vitest exit ${status})`
    );
  }

  const pct = ((killed / MUTANTS.length) * 100).toFixed(1);
  console.log(`\nMutation Score: ${killed}/${MUTANTS.length} (${pct}%)`);
  if (killed !== MUTANTS.length) {
    console.error("FAIL: One or more mutants survived!");
    process.exit(1);
  }
}

main();
