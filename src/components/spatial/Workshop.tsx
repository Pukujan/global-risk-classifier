import { LabAssistant } from "./LabAssistant.js";
import { SpatialBoard } from "./SpatialBoard.js";
import { adjacentView } from "../../hands/interaction.js";
import { RoomPins } from "../../hands/RoomPins.js";
import { registerTarget } from "../../hands/targets.js";
import { SupplyDisplay } from "./SupplyDisplay.js";
import type { GyroState } from "./useGyroscope.js";
import { useEffect, useState, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import {
  Activity,
  Box,
  Boxes,
  ChevronLeft,
  Compass,
  FolderOpen,
  GitBranch,
  Globe,
  Layers,
  LayoutGrid,
  MessageSquare,
  Network,
  Scan,
  X,
} from "lucide-react";
import { WorkshopScene, type WorkshopStyle } from "./WorkshopScene.js";
import {
  VRAnalyticsDashboard,
  VRBlueprintDashboard,
  VRChatDashboard,
  VRGlobeDashboard,
  VRGraphDashboard,
  VRMultiChainDashboard,
  VRProjectsDashboard,
  type VRLiveDashboardData,
  type VRLiveDashboardCallbacks,
} from "./VRStationDashboards.js";
import type { StationId } from "./VRRoom360.js";

const views = {
  globe: ["Route globe", Globe, VRGlobeDashboard],
  blueprint: ["Blueprint", Box, VRBlueprintDashboard],
  multichain: ["2D chain", GitBranch, VRMultiChainDashboard],
  graph: ["Supply network", Network, SupplyDisplay],
  analytics: ["Analytics", Activity, VRAnalyticsDashboard],
  projects: ["Projects", FolderOpen, VRProjectsDashboard],
  chat: ["Research", MessageSquare, VRChatDashboard],
} as const;

export function Workshop({
  liveData: data,
  callbacks,
  onExit,
  onPanorama,
  focusRequest,

  gyroRef,
  gyroEnabled,
  onToggleGyro,
  requestMotion,
}: {
  liveData: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onExit: () => void;
  onPanorama: () => void;
  focusRequest?: { station: StationId; seq: number } | null;

  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  onToggleGyro?: () => void;
  requestMotion: () => Promise<boolean>;
}) {
  const [panels, setPanels] = useState<StationId[]>([]);
  const panel = panels.at(-1);
  const [direct, directDisplays] = useState(false);
  const [drawing, draw] = useState(false);
  const [layout, arrange] = useState(0);
  const [walking, setWalking] = useState(false);
  const move = useRef("");
  const [expanded, expand] = useState<StationId | null>(null);
  const [reset, recenter] = useState(0);
  const [wide, setWide] = useState(
    () => window.innerWidth >= 1060 && window.innerHeight >= 580,
  );
  const [tilt, setTilt] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const resize = () =>
      setWide(window.innerWidth >= 1060 && window.innerHeight >= 580);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (!wide) setPanels((prev) => prev.slice(-1));
  }, [wide]);
  useEffect(() => {
    if (!gyroEnabled) setTilt(false);
  }, [gyroEnabled]);
  const [menu, setMenu] = useState<"views" | "style" | null>(null);
  const [style, setStyle] = useState<WorkshopStyle>("Projection");
  const [selected, setSelected] = useState<string | null>(null);
  const [exploded, setExploded] = useState(false);
  const [still, setStill] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const chain = data.supplyChain;
  const scope = JSON.stringify([data.activeSessionId, data.productName]);
  useEffect(() => {
    draw(false);
    setSelected(null);
  }, [scope]);
  const part = chain?.components.find((c) => c.id === selected);
  const active = !!chain?.components.length;
  async function toggleMotion() {
    setNotice("");
    if (tilt) {
      setTilt(false);
      return;
    }
    if (!window.isSecureContext)
      return setNotice("Open over HTTPS to use tilt.");
    if (still) return setNotice("Tilt is off while Reduce Motion is on.");
    if (!window.DeviceOrientationEvent || !(await requestMotion()))
      return setNotice("Motion unavailable. Drag to rotate.");
    setTilt(true);
    setMenu(null);
  }
  useEffect(() => {
    if (!tilt) return;
    const timer = window.setTimeout(() => {
      if (!gyroRef.current.isHardware) {
        setTilt(false);
        setNotice("No motion detected. Drag to rotate.");
        setMenu("views");
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, [tilt, gyroRef]);
  useEffect(() => {
    if (focusRequest) open(focusRequest.station);
  }, [focusRequest]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && drawing) {
        e.stopImmediatePropagation();
        draw(false);
        return;
      }
      if (document.querySelector(".lab-tray:not([hidden])")) return;
      if (e.key === "Escape" && (menu || panel || selected)) {
        e.stopImmediatePropagation();
        if (document.querySelector('[aria-label="Node details"]')) {
          document
            .querySelector<HTMLButtonElement>('[aria-label="Close details"]')
            ?.click();
          return;
        }
        if (menu) setMenu(null);
        else if (expanded) expand(null);
        else if (selected) setSelected(null);
        else setPanels((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [menu, panel, selected, expanded, drawing]);
  const open = (id: StationId) => {
    expand(wide && id === "graph" && !panel ? id : null);
    setPanels((prev) =>
      wide ? [...prev.filter((p) => p !== id), id].slice(-2) : [id],
    );
    setMenu(null);
    setSelected(null);
  };
  useEffect(() => {
    const step = (event: Event) => {
      const direction = (event as CustomEvent<number>).detail;
      if (direction !== 1 && direction !== -1) return;
      open(adjacentView(Object.keys(views) as StationId[], panel, direction));
    };
    window.addEventListener("lab-step", step);
    return () => window.removeEventListener("lab-step", step);
  }, [panel, wide]);
  const toggle = () => {
    setExploded((v) => !v);
    setSelected(null);
    setMenu(null);
  };
  const select = (id: string | null) => {
    if (id === "open") toggle();
    else {
      setSelected(id);
      setMenu(null);
    }
  };
  return (
    <main
      data-vr-overview="true"
      className="workshop fixed inset-0 z-40 bg-[#06101a] text-slate-50 isolate"
    >
      <div
        className="absolute inset-0"
        onPointerDown={() => {
          setMenu(null);
          if (!wide) setPanels([]);
        }}
      >
        <Canvas
          shadows
          dpr={[1, 1.65]}
          camera={{ position: [0, 2.7, 6.4], fov: 39, near: 0.035, far: 80 }}
          gl={{ antialias: true }}
          onPointerMissed={() => setSelected(null)}
        >
          <SpatialBoard
            key={"board" + scope}
            visible={drawing}
            part={part}
            close={() => draw(false)}
          />
          <RoomPins
            key={JSON.stringify([data.activeSessionId, data.productName])}
            data={data}
            ask={(q) => {
              open("chat");
              callbacks.onAskQuestion(q);
            }}
          />
          <WorkshopScene
            onHandExplode={(value) => {
              setExploded(value);
              setSelected(null);
            }}
            key={JSON.stringify([
              reset,
              data.activeSessionId,
              data.productName,
            ])}
            navigation={{
              walking,
              move,
              paused: drawing || !!expanded || (!wide && !!panel),
            }}
            terminals={{ data, open }}
            motion={tilt && gyroEnabled && !still ? gyroRef : undefined}
            {...{ chain, style, exploded, select, selected, still }}
          />
        </Canvas>
      </div>
      <div className="absolute inset-0 pointer-events-none workshop-shade" />
      <header className="absolute z-40 max-sm:bg-gradient-to-b max-sm:from-[#020910] max-sm:via-[#020910]/80 max-sm:pb-12 top-0 inset-x-0 flex items-start justify-between gap-3 px-4 py-5 sm:px-8 sm:py-7 pointer-events-none">
        <div className="min-w-0">
          <div className="flex items-center font-mono text-[10px] tracking-[.23em] text-cyan-100/80 uppercase gap-2">
            <span className="size-1.5 rounded-full bg-cyan-200 shadow-[0_0_10px_#71efff]" />
            Workshop
          </div>
          <div className="workshop-title mt-1">{data.productPicker}</div>
          <p className="text-xs text-slate-300/85 mt-1">
            {data.supplyChainLoading
              ? "Building projection…"
              : chain?.unavailable
                ? "Projection unavailable"
                : active
                  ? [
                      data.routeStops.length ? data.routeLabel : null,
                      chain?.components.length + " parts",
                      "Schematic",
                    ]
                      .filter(Boolean)
                      .join("   /   ")
                  : ""}
          </p>
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          {onToggleGyro && (
            <button
              type="button"
              onClick={onToggleGyro}
              aria-label="Toggle motion sensor"
              aria-pressed={gyroEnabled}
              className={`rounded-full px-3 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                gyroEnabled
                  ? "border-[#78D5E3]/60 bg-[#78D5E3]/15 text-[#78D5E3]"
                  : "border-[#1E2936] bg-[#0E141C]/85 text-[#94A3B8] hover:text-[#F1F5F9]"
              }`}
            >
              Motion
            </button>
          )}
          <button type="button" onClick={onPanorama} aria-label="Open 360° workshop"
            className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm text-[#78D5E3] bg-[#0E141C]/85 border border-[#1E2936] hover:border-[#78D5E3]/50 cursor-pointer">
            <Compass size={16}/> 360°<span className="hidden sm:inline">room</span>
          </button>
        <button
          type="button"
          onClick={onExit}
          aria-label="Exit VR Lab"
          className="pointer-events-auto shrink-0 flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9] rounded-full py-2 px-3.5 border border-[#1E2936] bg-[#090D13]/92 hover:border-[#78D5E3]/55 cursor-pointer"
        >
          <ChevronLeft size={15} className="text-[#78D5E3]" />
          <span>Exit VR Lab</span>
        </button>
        </div>
      </header>
      <div hidden={drawing || !!expanded || (!wide && !!panel)}>
        <LabAssistant
          hidden={drawing || !!expanded || (!wide && !!panel)}
          key={scope}
          {...{
            direct,
            directDisplays,
            data,
            wide,
            selected,
            panels,
            style,
            exploded,
          }}
          board={() => {
            setWalking(false);
            recenter((n) => n + 1);
            setMenu(null);
            setPanels([]);
            draw(true);
          }}
          ask={(q) => {
            open("chat");
            callbacks.onAskQuestion(q);
          }}
          apply={(a) => {
            if (a.screens) {
              setPanels(a.screens);
              arrange((n) => n + 1);
              expand(null);
              setMenu(null);
            }
            if (a.model || a.partId) {
              setExploded(!!a.partId || a.model === "explode");
              setSelected(a.partId ?? null);
            }
          }}
        />
      </div>
      {!data.hasProduct && !panel && !drawing && (
        <button
          type="button"
          className="workshop-glass absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full px-5 py-3 whitespace-nowrap"
          onClick={() => open("chat")}
        >
          Research a product
        </button>
      )}
      {panels.map((id, i) => (
        <LabDisplay
          key={layout + id}
          id={id}
          wide={wide && expanded !== id}
          left={panels.length === 2 && i === 0}
          data={data}
          callbacks={{
            ...callbacks,
            onFocusStation: open,
            onEnterFullScreen: () => expand(expanded === id ? null : id),
            onEnterFocusPanel: () => expand(expanded === id ? null : id),
          }}
          close={() => {
            expand(null);
            setPanels((prev) => prev.filter((p) => p !== id));
          }}
        />
      ))}
      {(!panel || wide) && !expanded && !drawing && (
        <div className="vr-tool-dock absolute z-40 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3">
          {part && !menu && (
            <div className="workshop-glass rounded-2xl w-[min(320px,90vw)] p-4">
              <button
                className="float-right p-1"
                aria-label="Close part"
                onClick={() => setSelected(null)}
              >
                <X size={16} />
              </button>
              <button
                className="text-xs text-cyan-200 mb-1"
                onClick={() => {
                  setWalking(false);
                  recenter((n) => n + 1);
                  setPanels([]);
                  draw(true);
                }}
              >
                Sketch on this part
              </button>
              <h3 className="text-base font-medium">{part.component}</h3>
              <p className="text-sky-100/75 text-xs my-2">
                {data.hubOverrides[part.id]?.hubName ?? part.primaryOriginName}{" "}
                · {part.shareNote}
              </p>
              <button
                type="button"
                className="text-sm text-cyan-200"
                onClick={() => {
                  open("chat");
                  callbacks.onAskQuestion(
                    "Explain sourcing for " +
                      part.component +
                      " in " +
                      data.productName,
                  );
                }}
              >
                Ask about this part →
              </button>
            </div>
          )}
          {menu === "views" && (
            <div className="workshop-glass workshop-menu rounded-2xl grid grid-cols-2 p-2 gap-1">
              {(Object.keys(views) as StationId[])
                .filter((k) => k !== "chat")
                .map((k) => {
                  const [name, Icon] = views[k];
                  return (
                    <button type="button" key={k} onClick={() => open(k)}>
                      <Icon size={16} />
                      {name}
                    </button>
                  );
                })}
              <button
                type="button"
                onClick={() => {
                  recenter((n) => n + 1);
                  setWalking(false);
                  setMenu(null);
                }}
              >
                <Compass size={16} />
                Reset view
              </button>
              {wide && (
                <button
                  type="button"
                  onClick={() => {
                    setPanels(["graph", "analytics"]);
                    setMenu(null);
                  }}
                >
                  Compare risk
                </button>
              )}
              {navigator.maxTouchPoints > 0 && (
                <button
                  type="button"
                  aria-pressed={tilt}
                  onClick={toggleMotion}
                >
                  Phone tilt {tilt ? "on" : "off"}
                </button>
              )}
              {notice && (
                <p role="status" className="col-span-2 px-2 text-xs">
                  {notice}
                </p>
              )}
            </div>
          )}
          {menu === "style" && (
            <div className="workshop-menu workshop-glass rounded-2xl p-1.5 flex">
              {(["Projection", "Metal", "Wireframe"] as const).map((s) => (
                <button
                  type="button"
                  key={s}
                  aria-pressed={style === s}
                  onClick={() => {
                    setStyle(s);
                    setMenu(null);
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {walking && !menu && !part && (
            <div className="workshop-glass rounded-xl p-2 text-center text-xs">
              <p>Drag to look · WASD to walk</p>
              <div className="flex justify-center">
                {[
                  ["KeyA", "←"],
                  ["KeyW", "↑"],
                  ["KeyS", "↓"],
                  ["KeyD", "→"],
                ].map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    aria-label={"Walk " + label}
                    className="touch-none p-3 text-base"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      move.current = code;
                    }}
                    onLostPointerCapture={() => (move.current = "")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <nav
            aria-label="Workshop tools"
            className="workshop-glass workshop-menu rounded-full flex gap-1 p-1.5"
          >
            <button
              type="button"
              aria-expanded={menu === "views"}
              onClick={() => setMenu(menu === "views" ? null : "views")}
            >
              <LayoutGrid size={17} />
              Views
            </button>
            <button
              type="button"
              aria-pressed={walking}
              onClick={() => {
                setWalking(!walking);
                setMenu(null);
              }}
            >
              {walking ? "Bench" : "Walk"}
            </button>
            {active && (
              <>
                <button type="button" aria-pressed={exploded} onClick={toggle}>
                  {exploded ? <Boxes size={17} /> : <Layers size={17} />}
                  {exploded ? "Assemble" : "Explode"}
                </button>
                <button
                  type="button"
                  aria-label="Render style"
                  title="Render style"
                  aria-expanded={menu === "style"}
                  onClick={() => setMenu(menu === "style" ? null : "style")}
                >
                  <Scan size={17} />
                  <span className="hidden sm:inline">{style}</span>
                </button>
              </>
            )}
            <button
              type="button"
              aria-label="Research chat"
              onClick={() => open("chat")}
            >
              <MessageSquare size={17} />
              <span className="hidden sm:inline">Chat</span>
            </button>
          </nav>
        </div>
      )}
    </main>
  );
}

function LabDisplay({
  id,
  wide,
  left,
  data,
  callbacks,
  close,
}: {
  id: StationId;
  wide: boolean;
  left: boolean;
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  close: () => void;
}) {
  const Dashboard = views[id][2];
  const surface = useRef<HTMLElement>(null);
  const [position, place] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    place(null);
  }, [wide, left]);
  const [zoom, setZoom] = useState(1);
  const [docked, dock] = useState<string | null>(null);
  const attached = data.supplyChain?.components.find((p) => p.id === docked);
  useEffect(() => dock(null), [data.productName, data.activeSessionId]);
  useEffect(() => {
    const panel = surface.current;
    if (!panel) return;
    const accept = (event: Event) =>
      dock((event as CustomEvent<string>).detail);
    panel.addEventListener("lab-dock", accept);
    const unregister = registerTarget({
      id: "display-" + id,
      label: views[id][0],
      hit(_x, y, el) {
        return (
          wide &&
          panel.contains(el) &&
          y < panel.getBoundingClientRect().top + 74
        );
      },
      move({ dx, dy, scale, depth }) {
        if (!wide) return;
        panel.focus({ preventScroll: true });
        const rect = panel.getBoundingClientRect();
        const factor = Math.max(
          0.78,
          Math.min(
            1.4,
            (rect.width / panel.offsetWidth) * scale * Math.exp(depth),
          ),
        );
        setZoom(factor);
        place({
          x: Math.max(
            8,
            Math.min(
              innerWidth - panel.offsetWidth * factor - 8,
              rect.left + dx,
            ),
          ),
          y: Math.max(
            8,
            Math.min(
              innerHeight - panel.offsetHeight * factor - 8,
              rect.top + dy,
            ),
          ),
        });
      },
      reset() {
        place(null);
        setZoom(1);
        dock(null);
      },
    });
    return () => {
      unregister();
      panel.removeEventListener("lab-dock", accept);
    };
  }, [wide, id]);
  const drag = (dx: number, dy: number) => {
    const r = surface.current?.getBoundingClientRect();
    if (!r) return;
    place({
      x: Math.max(12, Math.min(window.innerWidth - r.width - 12, r.x + dx)),
      y: Math.max(104, Math.min(window.innerHeight - r.height - 98, r.y + dy)),
    });
  };
  return (
    <section
      ref={surface}
      data-hand-screen={id}
      tabIndex={-1}
      onPointerDownCapture={(event) => {
        if (
          !(event.target as Element).closest(
            "button,input,textarea,a,summary,select",
          )
        )
          event.currentTarget.focus({ preventScroll: true });
      }}
      aria-label={views[id][0]}
      className={
        "workshop-glass absolute rounded-2xl p-4 flex flex-col overflow-hidden " +
        (wide
          ? "z-30 focus-within:z-[35]"
          : "inset-0 z-50 !rounded-none !bg-[#071420]")
      }
      style={
        wide
          ? {
              transformOrigin: "top left",
              transform: position ? "scale(" + zoom + ")" : undefined,
              width: "min(410px,32vw)",
              height: "min(620px,calc(100% - 212px))",
              left: position
                ? "clamp(8px," +
                  position.x +
                  "px,calc(100% - min(410px,32vw) * " +
                  zoom +
                  " - 8px))"
                : left
                  ? 18
                  : undefined,
              right: !position && !left ? 18 : undefined,
              top: position
                ? "clamp(8px," +
                  position.y +
                  "px,calc(100% - min(620px,100% - 212px) * " +
                  zoom +
                  " - 8px))"
                : "max(108px,calc(50% - 310px))",
            }
          : undefined
      }
    >
      {attached && (
        <div className="mb-2 flex items-center gap-2 border-b border-sky-200/20 pb-2 text-xs text-cyan-100">
          <button
            type="button"
            className="truncate text-left flex-1"
            data-hand-part={attached.id}
            onClick={() =>
              callbacks.onAskQuestion(
                "Explain " +
                  attached.component +
                  " in " +
                  data.productName +
                  " in the context of " +
                  views[id][0],
              )
            }
          >
            Ask about {attached.component}
          </button>
          <button
            type="button"
            aria-label="Detach part"
            onClick={() => dock(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <Dashboard
        data={data}
        callbacks={callbacks}
        fillHeight
        onCollapse={close}
        onDragMove={wide ? drag : undefined}
      />
    </section>
  );
}
