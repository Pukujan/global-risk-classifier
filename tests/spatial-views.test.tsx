import { VRGlobeRouteMap } from "../src/components/spatial/VRStationVisuals.js";
import { JURISDICTION_ATLAS } from "../server/catalog.js";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BlueprintWorkspace } from "../src/components/spatial/BlueprintWorkspace.js";
import { GraphWorkspace } from "../src/components/spatial/GraphWorkspace.js";
import { MeterBar } from "../src/components/spatial/Instruments.js";

describe("Spatial workspace presentation", () => {
  it("offers research without displaying an invented network or submitting a prompt", () => {
    const action = vi.fn();
    const views = [
      <BlueprintWorkspace supplyChain={null} onLocateOrigin={action} onOpenResearch={action} onAskAboutPart={action} />,
      <GraphWorkspace supplyChain={null} routeStops={[]} previewStops={null} byId={new Map()}
        onLocateOrigin={action} onOpenResearch={action} onAskAboutNode={action} />,
    ];
    for (const view of views) {
      const html = renderToStaticMarkup(view);
      expect(html).toContain("Open Research Chat");
      expect(html).not.toMatch(/Complete E-bike|UL 2849|NYC|NaN/);
    }
    expect(action).not.toHaveBeenCalled();
  });

  it("shows no fill for zero or unavailable duty and scales a known rate", () => {
    for (const value of [null, 0, 12]) {
      const html = renderToStaticMarkup(<MeterBar label="Duty" value={value} />);
      expect(html).toContain(`width:${value ?? 0}%`);
    }
  });
});

it("separates neighboring VR route labels", () => {
  const html = renderToStaticMarkup(
    <VRGlobeRouteMap
      routeStops={[{ id: "my", role: "origin" }, { id: "sg", role: "sell" }]}
      byId={new Map(JURISDICTION_ATLAS.map((loc) => [loc.id, loc]))}
      metricsById={new Map()}
      selectedStopId={null}
      onSelectStop={vi.fn()}
    />
  );
  const labels = [...html.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>(MY|SG)<\/text>/g)];
  expect(labels).toHaveLength(2);
  const [a, b] = labels;
  expect(Math.abs(+a[1] - +b[1]) >= 32 || Math.abs(+a[2] - +b[2]) >= 14).toBe(true);
});
