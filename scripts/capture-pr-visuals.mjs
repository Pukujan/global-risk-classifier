import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const outDir = path.resolve(process.env.PR_VISUALS_DIR || "pr-visuals");
fs.mkdirSync(outDir, { recursive: true });

// Preserve baseline screenshots when available so PR visuals render before/after pairs.
const baselinePairs = [
  ["docs/visual-checks/baseline-home-desktop.png", "before-home-desktop.png"],
  ["docs/visual-checks/baseline-home-mobile.png", "before-home-mobile.png"],
];
for (const [srcRel, destName] of baselinePairs) {
  const srcPath = path.resolve(srcRel);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, path.join(outDir, destName));
  }
}

const { chromium } = await import("playwright");

const preview = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], {
  stdio: "ignore",
  detached: false,
});

async function waitForServer(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry until preview server listens
    }
    await delay(250);
  }
  throw new Error(`Preview server did not respond at ${url}`);
}

let browser;
try {
  await waitForServer("http://127.0.0.1:4173");
  browser = await chromium.launch({ headless: true });

  const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await desktopCtx.newPage();
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, "after-home-desktop.png") });

  const analyticsTab = page.locator('a:has-text("Analytics"), button:has-text("Analytics")').first();
  if ((await analyticsTab.count()) > 0 && (await analyticsTab.isVisible())) {
    await analyticsTab.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(outDir, "after-analytics-desktop.png") });
  }
  await desktopCtx.close();

  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mobileCtx.newPage();
  await mPage.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await mPage.waitForTimeout(1500);
  await mPage.screenshot({ path: path.join(outDir, "after-home-mobile.png") });
  await mobileCtx.close();
} finally {
  if (browser) await browser.close();
  preview.kill("SIGTERM");
}
