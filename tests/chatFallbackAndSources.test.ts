import { describe, expect, it } from "vitest";
import {
  extractDirectivesAndChoices,
  resolveAssistantAnswerText,
} from "../server/tanstackAiStream.js";
import {
  CORRIDOR_SOURCE_LINKS,
  FEED_PORTAL_MAP,
  SANCTIONS_REGISTRY_PORTALS,
  getCorridorSourceLinks,
  getJurisdictionPortals,
} from "../src/lib/sourceCatalog.js";
import { formatForecastGap } from "../src/components/spatial/EvidenceDrawer.js";

const FALLBACK = "### Live research model is momentarily unreachable";

const ALL_FEED_IDS = [
  "grc-regulatory-inventory",
  "grc-feed-observations",
  "grc-sanctions-csl",
  "grc-sanctions-eu-fsf",
  "grc-sanctions-uk-fcdo",
  "grc-sanctions-dhs-uflpa",
  "grc-sanctions-gleif",
  "grc-tariffs-usitc",
  "grc-tariffs-us-ch99-overlays",
  "grc-tariffs-uk-v2",
  "grc-tariffs-eu-taric",
  "grc-tariffs-in-cbic",
  "grc-corridors-advisories",
  "grc-corridors-gdelt-90d",
  "grc-corridors-portwatch-nc",
];

describe("resolveAssistantAnswerText", () => {
  it("keeps non-empty conversational prose verbatim", () => {
    const parsed = extractDirectivesAndChoices(
      'Short answer here. [[AGENT_UI: {"takeaway":{"title":"Headline","body":"Takeaway body","tone":"info"}}]]'
    );
    expect(resolveAssistantAnswerText(parsed, FALLBACK)).toBe("Short answer here.");
  });

  it("derives answer text from AGENT_UI takeaway when prose outside tags is empty", () => {
    const parsed = extractDirectivesAndChoices(
      '[[AGENT_UI: {"takeaway":{"title":"China to India","body":"BIS registration and IEC code are required.","tone":"warn"},"metrics":[{"label":"Est. Duty","value":"~7.5%","source":"estimate"}]}]]'
    );
    const out = resolveAssistantAnswerText(parsed, FALLBACK);
    expect(out).toBe("BIS registration and IEC code are required.");
    expect(out).not.toContain("unreachable");
  });

  it("never shows unreachable when AGENT_UI has metrics/checklist without takeaway or prose", () => {
    const parsed = extractDirectivesAndChoices(
      '[[AGENT_UI: {"metrics":[{"label":"Route","value":"CN → IN","source":"estimate"}]}]]'
    );
    const out = resolveAssistantAnswerText(parsed, FALLBACK);
    expect(out.length).toBeGreaterThan(10);
    expect(out).not.toContain("unreachable");
  });

  it("never shows unreachable when only A2UI_CHOICES are returned", () => {
    const parsed = extractDirectivesAndChoices(
      '[[A2UI_CHOICES: [{"title":"Seed Drill","tag":"Agri","summary":"Precision sowing","keyAngle":"High gap","productName":"Precision Seed Drill"}]]]'
    );
    const out = resolveAssistantAnswerText(parsed, FALLBACK);
    expect(out.length).toBeGreaterThan(10);
    expect(out).not.toContain("unreachable");
  });

  it("never shows unreachable when only WORKSPACE_ACTION is returned", () => {
    const parsed = extractDirectivesAndChoices(
      '[[WORKSPACE_ACTION: {"switchWorkspace":"analytics","hubTab":"tariffs"}]]'
    );
    const out = resolveAssistantAnswerText(parsed, FALLBACK);
    expect(out.length).toBeGreaterThan(10);
    expect(out).not.toContain("unreachable");
  });

  it("returns fallback only when the model truly returned nothing", () => {
    const parsed = extractDirectivesAndChoices("");
    expect(resolveAssistantAnswerText(parsed, FALLBACK)).toBe(FALLBACK);
  });
});

describe("sourceCatalog official URLs", () => {
  it("provides valid https:// portals for all 13 benchmark data feeds", () => {
    for (const id of ALL_FEED_IDS) {
      const entry = FEED_PORTAL_MAP[id];
      expect(entry, `missing FEED_PORTAL_MAP entry for ${id}`).toBeDefined();
      expect(entry.url).toMatch(/^https:\/\//);
      expect(entry.agency.length).toBeGreaterThan(2);
      expect(entry.summary.length).toBeGreaterThan(10);
    }
  });

  it("provides valid corridor monitoring URLs including regional advisories", () => {
    for (const link of CORRIDOR_SOURCE_LINKS) {
      expect(link.url).toMatch(/^https:\/\//);
    }
    const redSea = getCorridorSourceLinks("red_sea_suez");
    expect(redSea.some((l) => l.url.includes("ukmto.org"))).toBe(true);
    const panama = getCorridorSourceLinks("panama_canal");
    expect(panama.some((l) => l.url.includes("pancanal.com"))).toBe(true);
    const malacca = getCorridorSourceLinks("strait_of_malacca");
    expect(malacca.some((l) => l.url.includes("portwatch.imf.org"))).toBe(true);
    expect(malacca.some((l) => l.url.includes("gdeltproject.org"))).toBe(true);
  });

  it("provides valid sanctions registries and major jurisdiction portals", () => {
    expect(SANCTIONS_REGISTRY_PORTALS.length).toBeGreaterThanOrEqual(5);
    for (const p of SANCTIONS_REGISTRY_PORTALS) {
      expect(p.url).toMatch(/^https:\/\//);
    }

    const majorIds = ["cn", "in", "us", "eu", "uk", "jp", "tw", "vn", "de"];
    for (const id of majorIds) {
      const portals = getJurisdictionPortals([id], 2);
      expect(portals.length, `expected official portals for ${id}`).toBeGreaterThanOrEqual(1);
      expect(portals[0].url).toMatch(/^https:\/\//);
    }
  });
});

describe("formatForecastGap", () => {
  it("translates known corridor gap codes into plain English", () => {
    expect(formatForecastGap("insufficient_gdelt_history_for_90d_zscore")).toBe(
      "Not enough 90-day news history collected yet to measure news spikes — relying on ship traffic and historical baseline for now."
    );
    expect(formatForecastGap("gdelt_media_signal_unavailable")).toBe(
      "Global news signal feed is temporarily unavailable for this shipping lane."
    );
    expect(formatForecastGap("non_commercial_portwatch_disabled")).toBe(
      "Research ship-traffic trend feed is turned off in commercial-only mode."
    );
  });

  it("humanizes unknown snake_case gap tokens and preserves normal prose", () => {
    expect(formatForecastGap("missing_canal_draft_data")).toBe(
      "Missing canal draft data."
    );
    expect(formatForecastGap("Official advisory page timed out today.")).toBe(
      "Official advisory page timed out today."
    );
  });
});
