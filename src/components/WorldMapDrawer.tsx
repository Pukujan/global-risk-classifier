import { useMemo, useState } from "react";
import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { Minus, Plus, Search, Sparkles, X } from "lucide-react";
import type { JurisdictionSummary } from "../../server/types.js";

interface WorldMapDrawerProps {
  open: boolean;
  atlas: JurisdictionSummary[];
  selectedLocations: string[];
  progressByJurisdiction: Record<string, { message: string; progress: number }>;
  isRunning: boolean;
  onClose: () => void;
  onToggleLocation: (id: string) => void;
  onAddLocation: (id: string) => void;
  onDropProductOnMap: (
    productJson: string,
    nearestCandidates: JurisdictionSummary[]
  ) => void;
  onRunResearch?: () => void;
}

type RegionPreset = "world" | "americas" | "europe" | "middle_east" | "asia";

const MAP_WIDTH = 920;
const MAP_HEIGHT = 480;

const REGION_VIEWBOXES: Record<
  RegionPreset,
  { label: string; x: number; y: number; w: number; h: number }
> = {
  world: { label: "World", x: 0, y: 12, w: 920, h: 458 },
  americas: { label: "Americas", x: 105, y: 40, w: 280, h: 250 },
  europe: { label: "Europe", x: 395, y: 42, w: 185, h: 145 },
  middle_east: { label: "Middle East", x: 500, y: 118, w: 210, h: 160 },
  asia: { label: "Asia", x: 605, y: 72, w: 285, h: 245 },
};

const projection = geoNaturalEarth1()
  .scale(168)
  .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 18]);
const pathGen = geoPath(projection);

// Precompute Natural Earth vector geometry once at module load
const topology = worldAtlas as unknown as {
  type: "Topology";
  objects: { countries: unknown };
};
const countriesGeo = feature(
  topology as never,
  topology.objects.countries as never
) as unknown as {
  features: Array<{ id?: string | number; properties?: { name?: string }; geometry: unknown }>;
};
const graticulePath = pathGen(geoGraticule10()) ?? "";

export function WorldMapDrawer({
  open,
  atlas,
  selectedLocations,
  progressByJurisdiction,
  isRunning,
  onClose,
  onToggleLocation,
  onAddLocation,
  onDropProductOnMap,
  onRunResearch,
}: WorldMapDrawerProps) {
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [region, setRegion] = useState<RegionPreset>("world");
  const [zoomFactor, setZoomFactor] = useState(1);
  const [dragOver, setDragOver] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const countryPaths = useMemo(
    () =>
      countriesGeo.features.map((f, idx) => ({
        key: String(f.id ?? idx),
        d: pathGen(f as never) ?? "",
      })),
    []
  );

  const projectedPins = useMemo(() => {
    return atlas
      .filter((loc) => !["nys", "us", "eu"].includes(loc.id))
      .map((loc) => {
        const pt = projection([loc.lon, loc.lat]) ?? [MAP_WIDTH / 2, MAP_HEIGHT / 2];
        return { loc, cx: pt[0], cy: pt[1] };
      });
  }, [atlas]);

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return atlas.slice(0, 6);
    return atlas
      .filter(
        (j) =>
          j.name.toLowerCase().includes(q) ||
          j.id.toLowerCase().includes(q) ||
          j.code.toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [atlas, search]);

  const viewBox = useMemo(() => {
    const base = REGION_VIEWBOXES[region];
    const w = base.w / zoomFactor;
    const h = base.h / zoomFactor;
    const x = base.x + (base.w - w) / 2;
    const y = base.y + (base.h - h) / 2;
    return { x, y, w, h, text: `${x} ${y} ${w} ${h}` };
  }, [region, zoomFactor]);

  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);
  const pinScale = Math.max(0.45, Math.min(1, viewBox.w / MAP_WIDTH));

  return (
    <aside
      className={`map-drawer${open ? " open" : ""}`}
      aria-label="Interactive compliance map"
      aria-hidden={!open}
    >
      <div className="map-drawer-inner">
        <header className="map-drawer-head">
          <div>
            <h3>Global Coverage Map</h3>
            <p>Click pins, zoom a region, or drop a product here</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close map"
          >
            <X size={16} />
          </button>
        </header>

        <div className="map-search-wrap">
          <div className="map-search-box">
            <Search size={14} className="search-ico" />
            <input
              aria-label="Search country, state, or city"
              placeholder="Search city, state, or country (e.g., Tokyo, California, UAE)..."
              value={search}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
              onChange={(e) => {
                setSearch(e.target.value);
                setSearchFocused(true);
              }}
            />
          </div>

          {searchFocused && (
            <div className="search-dropdown" role="listbox">
              {suggestions.map((loc) => {
                const added = selectedLocations.includes(loc.id);
                return (
                  <button
                    key={loc.id}
                    type="button"
                    className="dropdown-item"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onAddLocation(loc.id);
                      setRegion(loc.region);
                      setSearch("");
                      setSearchFocused(false);
                    }}
                  >
                    <span>
                      {loc.name}
                      <small>
                        {loc.reviewedChecklist ? " · Verified rules" : " · Early preview"}
                      </small>
                    </span>
                    <span className={added ? "tag-added" : "tag-add"}>
                      {added ? "Selected" : "+ Add"}
                    </span>
                  </button>
                );
              })}
              {search.trim().length > 1 && suggestions.length === 0 && (
                <button
                  type="button"
                  className="dropdown-item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onAddLocation(search.trim());
                    setSearch("");
                    setSearchFocused(false);
                  }}
                >
                  <span>Search "{search.trim()}" as early preview</span>
                  <span className="tag-add">+ Add</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="region-bar">
          <div className="region-pills">
            {(Object.keys(REGION_VIEWBOXES) as RegionPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`region-pill${region === key ? " active" : ""}`}
                onClick={() => {
                  setRegion(key);
                  setZoomFactor(1);
                }}
              >
                {REGION_VIEWBOXES[key].label}
              </button>
            ))}
          </div>
          <div className="zoom-btns">
            <button
              type="button"
              className="icon-btn-sm"
              aria-label="Zoom out"
              onClick={() => setZoomFactor((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              aria-label="Zoom in"
              onClick={() => setZoomFactor((z) => Math.min(2.6, Number((z + 0.35).toFixed(2))))}
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

        <div
          className={`vector-map-box${dragOver ? " drag-over" : ""}`}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("application/x-grc-product")) {
              e.preventDefault();
              setDragOver(true);
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            const raw = e.dataTransfer.getData("application/x-grc-product");
            setDragOver(false);
            if (!raw) return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const svgX = viewBox.x + ((e.clientX - rect.left) / rect.width) * viewBox.w;
            const svgY = viewBox.y + ((e.clientY - rect.top) / rect.height) * viewBox.h;
            const nearest = [...projectedPins]
              .map((p) => ({
                loc: p.loc,
                dist: Math.hypot(p.cx - svgX, p.cy - svgY),
              }))
              .sort((a, b) => a.dist - b.dist)
              .slice(0, 3)
              .map((x) => x.loc);
            onDropProductOnMap(raw, nearest);
          }}
        >
          <svg
            viewBox={viewBox.text}
            className="vector-svg"
            role="img"
            aria-label="Natural Earth interactive world map"
          >
            <path d={graticulePath} className="map-graticule" />
            <g>
              {countryPaths.map((c) => (
                <path key={c.key} d={c.d} className="map-country" />
              ))}
            </g>

            {projectedPins.map(({ loc, cx, cy }) => {
              const selected = selectedLocations.includes(loc.id);
              const prog = progressByJurisdiction[loc.id];
              const researching = isRunning && selected && (!prog || prog.progress < 100);
              const hovered = hoveredId === loc.id;
              const r = (selected ? 7.5 : 5.5) * pinScale;

              return (
                <g
                  key={loc.id}
                  transform={`translate(${cx}, ${cy})`}
                  className="svg-pin-group"
                  onMouseEnter={() => setHoveredId(loc.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onToggleLocation(loc.id)}
                >
                  {researching && (
                    <circle
                      r={r * 2.1}
                      className="svg-pin-pulse"
                    />
                  )}
                  <circle
                    r={r}
                    className={`svg-pin-dot${selected ? " selected" : ""}${
                      !loc.reviewedChecklist ? " preview" : ""
                    }`}
                    strokeWidth={1.6 * pinScale}
                  />
                  {(selected || hovered || region !== "world") && (
                    <text
                      y={-r - 4 * pinScale}
                      textAnchor="middle"
                      fontSize={10 * pinScale}
                      className="svg-pin-label"
                    >
                      {loc.code}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {hoveredId && (
            <div className="map-tooltip">
              <strong>{byId.get(hoveredId)?.name}</strong>
              <span>
                {byId.get(hoveredId)?.reviewedChecklist
                  ? "Verified rules ready"
                  : "Early preview (live lookup)"}
              </span>
            </div>
          )}
        </div>

        <div className="map-footer-panel">
          <div className="map-selected-head">
            <span>Selected markets ({selectedLocations.length})</span>
            {selectedLocations.length > 0 && onRunResearch && (
              <button
                type="button"
                className="btn-run-mini"
                disabled={isRunning}
                onClick={onRunResearch}
              >
                <Sparkles size={12} />
                {isRunning ? "Checking..." : "Run check"}
              </button>
            )}
          </div>

          <div className="selected-pills">
            {selectedLocations.length === 0 ? (
              <span className="muted-hint">
                Click any pin on the map or search above to choose markets.
              </span>
            ) : (
              selectedLocations.map((id) => {
                const loc = byId.get(id);
                const prog = progressByJurisdiction[id];
                return (
                  <span key={id} className="loc-pill">
                    <span>{loc?.name ?? id}</span>
                    {prog && prog.progress < 100 && (
                      <small className="pill-prog">{prog.progress}%</small>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleLocation(id)}
                      aria-label={`Remove ${loc?.name ?? id}`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                );
              })
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
