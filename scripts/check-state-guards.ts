import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

interface Violation {
  file: string;
  line: number;
  rule: string;
  message: string;
}

const ROOT = process.cwd();
const violations: Violation[] = [];

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function lineOf(sf: ts.SourceFile, pos: number): number {
  return sf.getLineAndCharacterOfPosition(pos).line + 1;
}

function checkFile(filePath: string) {
  const rel = path.relative(ROOT, filePath).replace(/\\/g, "/");
  const code = fs.readFileSync(filePath, "utf8");
  const sf = ts.createSourceFile(
    filePath,
    code,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  const FORBIDDEN_EFFECT_SETTERS = new Set([
    "setActiveSessionId",
    "setHubOverrides",
    "setSelectedProducts",
    "setRouteStops",
    "setWorkspace",
    "setOverviewOpen",
  ]);

  function visit(node: ts.Node, insideUseEffect: boolean) {
    // Rule 1: useMachine(appMachine) may ONLY be instantiated at the root shell (src/App.tsx)
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "useMachine" &&
      rel.startsWith("src/") &&
      rel !== "src/App.tsx"
    ) {
      violations.push({
        file: rel,
        line: lineOf(sf, node.getStart(sf)),
        rule: "no-orphaned-actors",
        message: "useMachine() is forbidden outside root src/App.tsx (prevents orphaned actor resets on navigation).",
      });
    }

    // Rule 2: Leaf components (src/components/**) may NEVER call queryClient.setQueryData directly
    if (
      rel.startsWith("src/components/") &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "setQueryData"
    ) {
      violations.push({
        file: rel,
        line: lineOf(sf, node.getStart(sf)),
        rule: "no-leaf-cache-mutation",
        message: "Direct setQueryData() inside src/components/** is forbidden; mutate via server/XState boundaries.",
      });
    }

    // Rule 3: Ban useEffect state-syncing loops for XState/URL-owned fields
    const isUseEffectCall =
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "useEffect";

    if (
      insideUseEffect &&
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      FORBIDDEN_EFFECT_SETTERS.has(node.expression.text)
    ) {
      violations.push({
        file: rel,
        line: lineOf(sf, node.getStart(sf)),
        rule: "no-useeffect-state-sync",
        message: `Forbidden state-sync call ${node.expression.text}() inside useEffect; XState or TanStack Router owns this field.`,
      });
    }

    ts.forEachChild(node, (child) => visit(child, insideUseEffect || isUseEffectCall));
  }

  visit(sf, false);

  // Rule 4: Zero fake lithium-battery fallback for custom products in server/supplyChainEngine.ts
  if (rel === "server/supplyChainEngine.ts") {
    const customBlockMatch = code.match(/if\s*\(\s*primary\.type\s*===\s*"custom"\s*\)\s*\{[\s\S]*?\n\s*\}/);
    if (customBlockMatch) {
      const block = customBlockMatch[0];
      if (/Lithium Cells|Power Pack & Actuation|EBIKE_HUBS|Structural Chassis/.test(block)) {
        violations.push({
          file: rel,
          line: 1,
          rule: "no-fake-custom-fallback",
          message: "Custom product branch in supplyChainEngine.ts must NEVER fabricate generic lithium/e-bike fallback parts.",
        });
      }
    }
  }

  // Rule 5: Zero fake E-bike / NYC starter data inside appMachine.ts createInitialContext or dedupeStops
  if (rel === "src/state/appMachine.ts") {
    const initMatch = code.match(/function createInitialContext[\s\S]*?\n\}/);
    if (initMatch && /STARTER_PRODUCTS|prod-ebike|"nyc"/.test(initMatch[0])) {
      violations.push({
        file: rel,
        line: 1,
        rule: "no-fake-initial-state",
        message: "appMachine createInitialContext() must start truly blank (empty products & routeStops).",
      });
    }
    const dedupeMatch = code.match(/export function dedupeStops[\s\S]*?\n\}/);
    if (dedupeMatch && /"nyc"|"cn"/.test(dedupeMatch[0])) {
      violations.push({
        file: rel,
        line: 1,
        rule: "no-fake-dedupe-default",
        message: "dedupeStops() must preserve empty arrays instead of injecting fake CN -> NYC routes.",
      });
    }
  }

  // Rule 6: No swallowed DB/Graph/RAG/Epistemic write errors via .catch(() => {})
  if (rel.startsWith("server/")) {
    const swallowedPattern =
      /octoClient\.(?:upsertGraph|recordEpistemic|ingestRagDocument)\([\s\S]{0,240}?\.catch\(\s*\(\)\s*=>\s*\{\s*\}\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = swallowedPattern.exec(code)) !== null) {
      violations.push({
        file: rel,
        line: lineOf(sf, m.index),
        rule: "no-swallowed-db-writes",
        message: "Swallowing OctoDB graph/epistemic/RAG write failures with .catch(() => {}) is forbidden.",
      });
    }
  }

  // Rule 7: Hardcoded baseline ELT serving caches must stay strictly gated behind NODE_ENV === "test"
  if (rel === "server/prefetchPipeline.ts") {
    const directBootCall = code.match(/\ninitBaselineEltCaches\(\);/);
    if (directBootCall) {
      violations.push({
        file: rel,
        line: lineOf(sf, directBootCall.index ?? 0),
        rule: "no-hardcoded-serving-caches",
        message: "initBaselineEltCaches() must be gated behind NODE_ENV === 'test' at module top-level.",
      });
    }
  }

  // Rule 8 & Rule 9 in server/index.ts
  if (rel === "server/index.ts") {
    const evalStart = code.indexOf("async function executeV1RouteEvaluate");
    if (evalStart !== -1) {
      const evalSlice = code.slice(evalStart, evalStart + 7000);
      if (
        evalSlice.includes('"verified_clear"') &&
        (!evalSlice.includes("sanctionsCoverage.verifiedFull") ||
          !evalSlice.includes("tariffCoverage.verifiedFull") ||
          !evalSlice.includes("unverified_coverage"))
      ) {
        violations.push({
          file: rel,
          line: lineOf(sf, evalStart),
          rule: "no-unverified-clear",
          message: "executeV1RouteEvaluate must verify sanctions/tariff dataset coverage before emitting verified_clear.",
        });
      }
    }

    const adminRoutes = [
      "/api/elt/run",
      "/api/pipeline/prefetch",
      "/api/ontology/promote/:id",
      "/api/review-queue/:id/decision",
    ];
    for (const route of adminRoutes) {
      const idx = code.indexOf(`"${route}"`);
      if (idx === -1) continue;
      const lineSnippet = code.slice(idx, idx + 120);
      if (!lineSnippet.includes("requireAdminAuth")) {
        violations.push({
          file: rel,
          line: lineOf(sf, idx),
          rule: "no-unauthenticated-admin-mutations",
          message: `Mutating admin route ${route} must require requireAdminAuth middleware.`,
        });
      }
    }
  }

  // Rule 10: Ban hardcoded state-prefixed light hex backgrounds in themed spatial UI (enforce semantic CSS tokens)
  if (rel.startsWith("src/components/spatial/")) {
    const statefulLightHexRe =
      /(?:data-\[state=(?:on|active|checked)\]|aria-pressed):bg-\[#(?:fff(?:fff)?|e[0-9a-f]{5}|f[0-9a-f]{5})/gi;
    let m: RegExpExecArray | null;
    while ((m = statefulLightHexRe.exec(code)) !== null) {
      violations.push({
        file: rel,
        line: lineOf(sf, m.index),
        rule: "no-raw-stateful-light-hex",
        message: `Found "${m[0]}" — use semantic theme tokens (bg-secondary, bg-card, text-[var(--accent)]) so Friendly and Technical modes stay readable.`,
      });
    }
  }
}

const files = [
  ...walkFiles(path.join(ROOT, "src")),
  ...walkFiles(path.join(ROOT, "server")),
];

for (const file of files) {
  checkFile(file);
}

if (violations.length > 0) {
  console.error(`\n[check:guards] FAILED with ${violations.length} architectural violation(s):\n`);
  for (const v of violations) {
    console.error(`  ✗ ${v.file}:${v.line} [${v.rule}] ${v.message}`);
  }
  process.exit(1);
}

console.log(`[check:guards] PASS — Verified ${files.length} source files against all 10 architectural guardrails.`);
