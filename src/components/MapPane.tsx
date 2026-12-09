import { useMemo, useState } from "react";
import type { JurisdictionSummary } from "../../server/types.js";

interface MapPaneProps {
  atlas: JurisdictionSummary[];
  selectedLocations: string[];
  progressByJurisdiction: Record<string, { message: string; progress: number }>;
  isRunning: boolean;
  onToggleLocation: (id: string) => void;
  onAddLocation: (id: string) => void;
  onDropProductOnMap: (productJson: string, nearestCandidates: JurisdictionSummary[]) => void;
}

export function MapPane({
  atlas,
  selectedLocations,
  progressByJurisdiction,
  isRunning,
  onToggleLocation,
  onAddLocation,
  onDropProductOnMap,
}: MapPaneProps) {
  const [search, setSearch] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return atlas.slice(0, 6);
    return atlas.filter(
      (j) =>
        j.name.toLowerCase().includes(q) ||
        j.id.toLowerCase().includes(q) ||
        j.code.toLowerCase().includes(q)
    );
  }, [atlas, search]);

  const byId = useMemo(
    () => new Map(atlas.map((j) => [j.id, j])),
    [atlas]
  );

  return (
    <aside className="map-pane" aria-label="Location map and research progress">
      <header className="pane-head">
        <div>
          <div className="pane-title">Research map</div>
          <small style={{ color: "var(--muted)", fontSize: 12 }}>
            Drop a product or search for locations
          </small>
        </div>
      </header>

      <div className="map-scroll">
        <div className="map-search">
          <input
            aria-label="Search country, state, city, or district"
            placeholder="Search country, state, city or district..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="suggestions" role="group" aria-label="Location choices">
            {suggestions.map((loc) => {
              const selected = selectedLocations.includes(loc.id);
              return (
                <button
                  key={loc.id}
                  type="button"
                  className="suggestion-btn"
                  onClick={() => {
                    onAddLocation(loc.id);
                    setSearch("");
                  }}
                >
                  <span>
                    {loc.name}{" "}
                    <small style={{ color: "var(--muted)" }}>
                      {loc.reviewedChecklist ? "· Reviewed" : "· Preview"}
                    </small>
                  </span>
                  <span style={{ color: "var(--mint)" }}>
                    {selected ? "Added" : "+ Add"}
                  </span>
                </button>
              );
            })}
            {search.trim().length > 1 && suggestions.length === 0 && (
              <button
                type="button"
                className="suggestion-btn"
                onClick={() => {
                  onAddLocation(search.trim());
                  setSearch("");
                }}
              >
                <span>Research "{search.trim()}" (Live preview)</span>
                <span style={{ color: "var(--mint)" }}>+ Add</span>
              </button>
            )}
          </div>
        </div>

        <div
          className={`map-canvas${dragOver ? " drag-over" : ""}`}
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
            const px = ((e.clientX - rect.left) / rect.width) * 100;
            const py = ((e.clientY - rect.top) / rect.height) * 100;
            const nearest = [...atlas]
              .map((loc) => ({
                loc,
                dist: Math.hypot(loc.x - px, loc.y - py),
              }))
              .sort((a, b) => a.dist - b.dist)
              .slice(0, 3)
              .map((x) => x.loc);
            onDropProductOnMap(raw, nearest);
          }}
        >
          <svg viewBox="0 0 640 372" preserveAspectRatio="none" role="img" aria-label="Interactive world map">
            <defs>
              <pattern id="grc-grid" width="32" height="31" patternUnits="userSpaceOnUse">
                <path d="M32 0H0v31" stroke="#6b9eb9" strokeOpacity="0.16" fill="none" />
              </pattern>
            </defs>
            <rect width="640" height="372" fill="url(#grc-grid)" />
            <g className="land">
              <path d="M19 77 41 57 72 51 99 33 124 38 139 32 166 40 188 52 216 55 205 68 215 86 202 95 197 113 181 123 169 141 154 144 145 163 135 164 125 156 114 152 102 136 88 127 79 114 59 105 41 106 32 93 20 93Z" />
              <path d="M150 173 168 169 180 179 198 183 219 199 217 218 204 237 199 254 185 270 186 289 172 321 159 309 151 285 153 264 141 245 133 228 131 207 140 188Z" />
              <path d="M205 38 230 17 263 19 279 34 266 54 249 60 236 78 220 66Z" />
              <path d="M286 100 302 89 307 72 314 72 319 53 336 46 352 56 353 67 378 59 395 53 430 56 446 46 471 49 484 42 522 53 541 45 561 56 587 55 614 68 607 83 584 88 573 102 557 112 551 128 541 144 524 150 515 170 508 174 502 193 490 189 479 165 461 154 451 156 440 180 425 200 415 175 405 161 390 158 382 172 369 163 362 147 345 134 326 136 316 124 302 126 286 115Z" />
              <path d="M289 135 316 130 335 142 356 150 370 174 391 190 383 205 367 210 361 236 351 258 340 282 323 280 310 255 304 228 292 206 282 175Z" />
              <path d="M495 256 522 243 548 242 574 256 588 278 575 302 549 309 523 302 499 286Z" />
            </g>
          </svg>
          {atlas
            .filter((loc) => !["nys", "us", "eu"].includes(loc.id))
            .map((loc) => {
              const selected = selectedLocations.includes(loc.id);
              const prog = progressByJurisdiction[loc.id];
              const researching = isRunning && selected && (!prog || prog.progress < 100);
              return (
                <button
                  key={loc.id}
                  type="button"
                  title={loc.name}
                  className={`pin${selected ? " selected" : ""}${researching ? " researching" : ""}`}
                  style={{ left: `${loc.x}%`, top: `${loc.y}%` }}
                  onClick={() => onToggleLocation(loc.id)}
                >
                  {loc.code}
                </button>
              );
            })}
        </div>

        <div>
          <div className="side-label">Selected jurisdictions ({selectedLocations.length})</div>
          <div className="selected-list">
            {selectedLocations.length === 0 && (
              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                Click a map pin, drag a product card onto the map, or search above.
              </div>
            )}
            {selectedLocations.map((locId) => {
              const loc = byId.get(locId);
              const prog = progressByJurisdiction[locId];
              return (
                <div key={locId} className="selected-row">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{loc?.name ?? locId}</strong>
                    {prog && (
                      <>
                        <div style={{ fontSize: 11, color: "var(--muted)" }}>{prog.message}</div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${prog.progress}%` }} />
                        </div>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => onToggleLocation(locId)}
                    aria-label={`Remove ${loc?.name ?? locId}`}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
