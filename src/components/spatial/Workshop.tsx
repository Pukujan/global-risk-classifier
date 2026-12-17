import { LabAssistant } from "./LabAssistant.js";
import { SpatialBoard } from "./SpatialBoard.js";
import { adjacentView } from "../../hands/interaction.js";
import { RoomPins } from "../../hands/RoomPins.js";
import { registerTarget } from "../../hands/targets.js";
import { SupplyDisplay } from "./SupplyDisplay.js";
import type { GyroState } from "./useGyroscope.js";
import { useEffect, useState, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import { BackSide } from "three";
import {
  Activity,
  ArrowLeft,
  Box,
  Boxes,
  Compass,
  FolderOpen,
  Footprints,
  GitBranch,
  Globe,
  Layers,
  LayoutGrid,
  MessageSquare,
  Network,
  Orbit,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { WorkshopScene, type WorkshopStyle } from "./WorkshopScene.js";
import {
  VRAnalyticsDashboard,
  VRBlueprintDashboard,
  VRChatDashboard,
  VRGlobeDashboard,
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

// The workshop shell masks the skyline. In free flight, draw it as a
// backdrop so its floor and ceiling cannot obscure distant stations.
export function ShowroomWall({ radius, floor, height, freeFlight = false }: {
  radius: number;
  floor: number;
  height: number;
  freeFlight?: boolean;
}) {
  return (
    <mesh position={[0, floor + height / 2, 0]} renderOrder={-1}>
      <cylinderGeometry args={[radius, radius, height, 128]} />
      <shaderMaterial
        side={BackSide}
        depthWrite={!freeFlight}
        vertexShader={`
          varying vec2 wall;
          varying float cap;
          void main() {
            wall = uv;
            cap = normal.y;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }
        `}
        fragmentShader={`
          varying vec2 wall;
          varying float cap;
          void main() {
            float panel = wall.x * 32.;
            float seam = abs(fract(panel) - .5);
            float pixel = max(fwidth(panel), .001);
            float h = wall.y;
            vec3 slate = mix(vec3(.003, .005, .010), vec3(.012, .022, .040), h);
            vec3 cove = vec3(.085, .135, .205) * exp(-15. * (1. - h));
            vec3 paint = (slate + cove) * (.92 + .08 * cos(panel * 6.283185));
            paint *= .32 + .68 * smoothstep(.002, .002 + pixel, seam);
            paint *= .12 + .88 * smoothstep(.012, .044, h);
            if (abs(cap) > .5) {
              float r = length(wall - .5) * 2.;
              vec3 ceiling = mix(vec3(.002, .004, .008), vec3(.014, .027, .048), r * r);
              vec3 floorTint = vec3(.005, .009, .015) +
                vec3(.022, .033, .052) * (1. - smoothstep(.25, 1., r));
              paint = cap > 0. ? ceiling : floorTint;
            }
            gl_FragColor = vec4(paint, 1.);
            #include <colorspace_fragment>
          }
        `}
      />
    </mesh>
  );
}

const labGlass = "border border-[#1E2936] bg-[#090D13]/92 text-[#F1F5F9] backdrop-blur-xl shadow-[0_12px_36px_#0006,inset_0_1px_0_#ffffff0a]";
export const labButton = labGlass + " pointer-events-auto inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors hover:border-[#78D5E3]/50 focus-visible:outline-[#78D5E3]";
export const labDrawer = labGlass + " grid w-[min(344px,calc(100vw-24px))] max-h-[min(60dvh,calc(100dvh-180px))] overflow-y-auto rounded-2xl p-2 gap-1";
export const labAction = "flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-medium cursor-pointer hover:bg-[#1E2936] aria-pressed:bg-[#78D5E3]/10 aria-pressed:text-[#78D5E3] aria-[current=location]:text-[#78D5E3] focus-visible:outline-[#78D5E3]";
export const labHeader = "pointer-events-none absolute inset-x-0 top-[max(16px,env(safe-area-inset-top))] z-[90] flex flex-wrap px-4 sm:top-[max(28px,env(safe-area-inset-top))] sm:px-8";
export const labSheetPadding = "pt-[calc(max(16px,env(safe-area-inset-top))+56px)] sm:pt-[calc(max(28px,env(safe-area-inset-top))+56px)]";
export const labTitle = "workshop-title min-w-0 max-w-full [&_button[aria-expanded]]:!text-base [&_button[aria-expanded]>span:first-child]:truncate [&_.absolute]:!bg-[#090D13] [&_.absolute]:!border-[#1E2936] [&_.absolute]:max-w-[calc(100vw-32px)]";

export type LabMenu = "tools" | "stations" | null;

export function LabDock({ menu, setMenu, gyroEnabled, onToggleGyro }: {
  menu: LabMenu;
  setMenu: (menu: LabMenu) => void;
  gyroEnabled: boolean;
  onToggleGyro?: () => void;
}) {
  const control = "inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 sm:px-4 text-xs sm:text-[13px] font-medium cursor-pointer transition-colors hover:bg-[#1E2936] aria-expanded:bg-[#78D5E3]/10 aria-expanded:text-[#78D5E3] aria-pressed:text-[#78D5E3] focus-visible:outline-[#78D5E3] max-[350px]:[&_svg]:hidden";
  return (
    <nav aria-label="VR Lab controls" className={labGlass + " flex items-center rounded-full p-1 gap-0.5 sm:gap-1"}>
      {onToggleGyro && (
        <>
          <button type="button" aria-pressed={gyroEnabled} className={control}
            onClick={() => { setMenu(null); onToggleGyro(); }}>
            <Orbit size={16} /> Motion Sensor
            <span className={`size-1.5 rounded-full ${gyroEnabled ? "bg-[#78D5E3]" : "border border-[#94A3B8]"}`} />
          </button>
          <span className="h-4 w-px bg-[#1E2936]" />
        </>
      )}
      <button type="button" className={control} aria-expanded={menu === "tools"}
        onClick={() => setMenu(menu === "tools" ? null : "tools")}>
        <SlidersHorizontal size={16} /> Tools
      </button>
      <span className="h-4 w-px bg-[#1E2936]" />
      <button type="button" className={control} aria-expanded={menu === "stations"}
        onClick={() => setMenu(menu === "stations" ? null : "stations")}>
        <LayoutGrid size={16} /> Stations
      </button>
    </nav>
  );
}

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
  const [menu, setMenu] = useState<LabMenu>(null);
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
        setMenu("tools");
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
      className="workshop fixed inset-0 z-40 isolate overflow-hidden bg-[#05080D] text-[#F1F5F9] [&_.lab-assist]:!top-[calc(max(24px,env(safe-area-inset-top))+56px)] [&_.lab-assist_button]:!border-[#1E2936] [&_.lab-assist_button]:!bg-[#0E141C]/90 [&_.lab-assist_button]:!text-[#F1F5F9] [&_.lab-assist_button:is(:hover,[aria-pressed=true],[aria-expanded=true])]:!text-[#78D5E3] [&_.lab-tray]:!bg-[#090D13]/95 [&_.lab-tray]:!border-[#1E2936]"
    >
      <div
        className="absolute inset-0 [&_canvas]:saturate-[.62]"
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
          <ShowroomWall radius={7.2} floor={-1.16} height={5.51} />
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
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_42%,transparent_28%,#05080D66_82%,#05080Dcc),linear-gradient(0deg,#05080D99,transparent_35%)]" />
      <header className={labHeader + " items-start justify-between gap-3"}>
        <button type="button" aria-label="Exit VR Lab" onClick={onExit} className={labButton}>
          <ArrowLeft size={16} /> Exit VR Lab
        </button>
        <div hidden={!!expanded || (!wide && !!panel)} className={labTitle + " order-last w-[calc(100%-132px)] sm:order-none sm:w-auto sm:flex-1 sm:max-w-[42vw] sm:pt-1"}>
          {data.productPicker}
          <p className="mt-1 truncate text-xs text-[#94A3B8]">
            {data.supplyChainLoading
              ? "Building projection…"
              : chain?.unavailable
                ? "Projection unavailable"
                : active
                  ? [data.routeStops.length ? data.routeLabel : null, chain.components.length + " parts", "Schematic"].filter(Boolean).join("   /   ")
                  : ""}
          </p>
        </div>
        <button type="button" onClick={onPanorama} aria-label="Open 360° workshop" className={labButton}>
          <Compass size={16} className="text-[#78D5E3]" /> 360° room
        </button>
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
          className={labButton + " absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 !px-5"}
          onClick={() => open("chat")}
        >
          <MessageSquare size={16} className="text-[#78D5E3]" /> Research a product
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
            <div className={labGlass + " rounded-2xl w-[min(320px,90vw)] p-4 break-words"}>
              <button
                className="float-right p-1"
                aria-label="Close part"
                onClick={() => setSelected(null)}
              >
                <X size={16} />
              </button>
              <button
                className="text-xs text-[#78D5E3] mb-1"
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
              <p className="text-[#94A3B8] text-xs my-2">
                {data.hubOverrides[part.id]?.hubName ?? part.primaryOriginName}{" "}
                · {part.shareNote}
              </p>
              <button
                type="button"
                className="text-sm text-[#78D5E3]"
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
          {menu === "stations" && (
            <div className={labDrawer + " grid-cols-2"}>
              {(Object.keys(views) as StationId[]).map((id) => {
                const [name, Icon] = views[id];
                return (
                  <button type="button" key={id} className={labAction} aria-pressed={panels.includes(id)} onClick={() => open(id)}>
                    <Icon size={16} /> {name}
                  </button>
                );
              })}
              {wide && (
                <button type="button" className={labAction} onClick={() => {
                  setPanels(["graph", "analytics"]);
                  setMenu(null);
                }}>
                  <Layers size={16} /> Compare risk
                </button>
              )}
            </div>
          )}
          {menu === "tools" && (
            <div className={labDrawer + " grid-cols-2"}>
              <button type="button" className={labAction} onClick={() => {
                recenter((n) => n + 1);
                setWalking(false);
                setMenu(null);
              }}>
                <RotateCcw size={16} /> Reset view
              </button>
              <button type="button" className={labAction} aria-pressed={walking} onClick={() => {
                setWalking(!walking);
                setMenu(null);
              }}>
                <Footprints size={16} /> {walking ? "Bench" : "Walk"}
              </button>
              {active && (
                <button type="button" className={labAction} aria-pressed={exploded} onClick={toggle}>
                  {exploded ? <Boxes size={16} /> : <Layers size={16} />}
                  {exploded ? "Assemble" : "Explode"}
                </button>
              )}
              {navigator.maxTouchPoints > 0 && (
                <button type="button" className={labAction} aria-pressed={tilt} onClick={toggleMotion}>
                  <Orbit size={16} /> Phone tilt {tilt ? "on" : "off"}
                </button>
              )}
              {notice && <p role="status" className="col-span-2 px-2 text-xs">{notice}</p>}
              {active && (
                <div role="group" aria-label="Render style" className="col-span-2 flex justify-between border-t border-[#1E2936] pt-1">
                  {(["Projection", "Metal", "Wireframe"] as const).map((s) => (
                    <button type="button" className={labAction} key={s} aria-pressed={style === s}
                      onClick={() => { setStyle(s); setMenu(null); }}>
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {walking && !menu && !part && (
            <div className={labGlass + " rounded-xl p-2 text-center text-xs"}>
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
          <LabDock {...{ menu, setMenu, gyroEnabled, onToggleGyro }} />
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
        labGlass + " absolute rounded-2xl p-4 flex flex-col overflow-hidden " +
        (wide
          ? "z-30 focus-within:z-[35]"
          : "inset-0 z-50 !rounded-none !bg-[#070A0E] " + labSheetPadding)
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
        <div className="mb-2 flex items-center gap-2 border-b border-[#1E2936] pb-2 text-xs text-[#78D5E3]">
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
