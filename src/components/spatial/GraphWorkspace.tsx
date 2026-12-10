import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { MapPin, MessageSquare, Network } from "lucide-react";
import type { JurisdictionSummary, RouteStop } from "../../../server/types.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import {
  Disclosure,
  MeterBar,
  MetricGauge,
  Readout,
  SpatialPanelHost,
  type PanelPlacement,
} from "./Instruments.js";

interface GraphNode {
  id: string;
  label: string;
  kind: "core" | "component" | "material" | "route" | "preview";
  originId?: string;
  originName?: string;
  roleLabel?: string;
  score: number;
  tariffPct: number;
  riskScore: number;
  transitDays?: number;
  note: string;
  pos: THREE.Vector3;
  color: string;
}

export function GraphWorkspace({
  supplyChain,
  routeStops,
  previewStops,
  byId,
  isCompact = false,
  externalPanelOpen = false,
  externalPanelSide = "left",
  onLocateOrigin,
  onAskAboutNode,
}: {
  supplyChain: SupplyChainAnalysis | null;
  routeStops: RouteStop[];
  previewStops: RouteStop[] | null;
  byId: Map<string, JurisdictionSummary>;
  isCompact?: boolean;
  externalPanelOpen?: boolean;
  externalPanelSide?: "left" | "right";
  onLocateOrigin: (jurisdictionId: string) => void;
  onAskAboutNode: (question: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelsLayerRef = useRef<HTMLDivElement | null>(null);
  const [selectedId, setSelectedId] = useState<string>("node-core");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorSide, setInspectorSide] = useState<"left" | "right">("right");
  const [mobileEdge, setMobileEdge] = useState<"bottom" | "top">("bottom");
  const selectedIdRef = useRef<string | null>(
    inspectorOpen ? selectedId : null
  );
  selectedIdRef.current = inspectorOpen ? selectedId : null;

  useEffect(() => {
    if (!externalPanelOpen) return;
    if (isCompact) {
      setInspectorOpen(false);
    } else if (inspectorSide === externalPanelSide) {
      setInspectorSide(externalPanelSide === "left" ? "right" : "left");
    }
  }, [externalPanelOpen, externalPanelSide, isCompact, inspectorSide]);

  useEffect(() => {
    if (!inspectorOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInspectorOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectorOpen]);

  const { nodes, edges } = useMemo(() => {
    const list: GraphNode[] = [];
    const links: Array<[string, string]> = [];
    const prodName = supplyChain?.productCategory ?? "Product";
    const bestHub = supplyChain?.hubComparisons[0];

    list.push({
      id: "node-core",
      label: prodName,
      kind: "core",
      score: bestHub?.overallScore ?? 82,
      tariffPct: bestHub?.estimatedTariffPct ?? 11,
      riskScore: 48,
      transitDays: bestHub?.transitDaysToUs ?? 21,
      note: supplyChain?.recommendedSummary ?? "Central product supply network",
      pos: new THREE.Vector3(0, 0, 0),
      color: "#EBF4FA",
    });

    // Ring 1: Live Parts & Ring 2: Raw Materials
    const comps = supplyChain?.components ?? [];
    comps.forEach((c, i) => {
      const angle = (i / Math.max(1, comps.length)) * Math.PI * 2;
      const highCount = c.rawMaterials.filter((m) => m.riskLevel === "high").length;
      const risk = Math.round(
        (highCount / Math.max(1, c.rawMaterials.length)) * 100
      );
      list.push({
        id: c.id,
        label: c.component,
        kind: "component",
        originId: c.primaryOriginId,
        originName: c.whereToSource,
        score: Math.max(40, 100 - Math.round(risk * 0.4)),
        tariffPct: c.primaryOriginId === "cn" ? 25 : 8,
        riskScore: risk,
        note: `${c.whereToSource}. ${c.tariffNote}.`,
        pos: new THREE.Vector3(
          Math.cos(angle) * 1.95,
          0.55 + 0.3 * Math.sin(angle * 2),
          Math.sin(angle) * 1.95
        ),
        color: "#38BDF8",
      });
      links.push(["node-core", c.id]);

      c.rawMaterials.slice(0, 2).forEach((m, mIdx) => {
        const mAngle = angle + (mIdx === 0 ? -0.36 : 0.36);
        const mId = `${c.id}-m-${mIdx}`;
        const rVal =
          m.riskLevel === "high" ? 86 : m.riskLevel === "medium" ? 54 : 24;
        list.push({
          id: mId,
          label: m.name,
          kind: "material",
          originId: m.originId,
          originName: m.origin,
          score: 100 - rVal,
          tariffPct: m.originId === "cn" ? 25 : 5,
          riskScore: rVal,
          note: `Raw input sourced primarily from ${m.origin} (${m.riskLevel} concentration risk).`,
          pos: new THREE.Vector3(
            Math.cos(mAngle) * 3.35,
            mIdx === 0 ? 1.25 : 0.15,
            Math.sin(mAngle) * 3.35
          ),
          color: m.riskLevel === "high" ? "#F87171" : "#F59E0B",
        });
        links.push([c.id, mId]);
      });
    });

    // Ring 3 (Lower Orbital Plane): LIVE Active Route Stops (and Golden Preview Stops if active!)
    const activeSet = previewStops && previewStops.length > 0 ? previewStops : routeStops;
    const isPreviewMode = Boolean(previewStops && previewStops.length > 0);
    const hubByJurisdiction = new Map(
      (supplyChain?.hubComparisons ?? []).map((h) => [h.jurisdictionId, h])
    );

    activeSet.forEach((stop, idx) => {
      const loc = byId.get(stop.id);
      const hub = hubByJurisdiction.get(stop.id);
      const shortName = loc?.name.split(",")[0] ?? stop.id.toUpperCase();
      const angle = (idx / Math.max(1, activeSet.length)) * Math.PI * 2 + 0.45;
      const roleLabel =
        stop.role === "origin"
          ? "Made here"
          : stop.role === "transit"
          ? "Transit hub"
          : "Sell market";
      const nodeId = `route-${stop.id}-${idx}`;
      list.push({
        id: nodeId,
        label: `${shortName} (${stop.role === "origin" ? "Made" : stop.role === "transit" ? "Transit" : "Sell"})`,
        kind: isPreviewMode ? "preview" : "route",
        originId: stop.id,
        originName: loc?.name ?? shortName,
        roleLabel,
        score: hub?.overallScore ?? (stop.role === "sell" ? 80 : 78),
        tariffPct: hub?.estimatedTariffPct ?? (stop.id === "cn" ? 25 : 8),
        riskScore: hub ? 100 - hub.regulatoryEase : 35,
        transitDays: hub?.transitDaysToUs,
        note:
          hub?.tradeoff ??
          `${shortName} is active in your ${isPreviewMode ? "previewed" : "current"} route as ${roleLabel}.`,
        pos: new THREE.Vector3(
          Math.cos(angle) * 2.6,
          -1.45,
          Math.sin(angle) * 2.6
        ),
        color: isPreviewMode
          ? "#F59E0B"
          : stop.role === "origin"
          ? "#38BDF8"
          : stop.role === "transit"
          ? "#F59E0B"
          : "#00F59B",
      });
      links.push(["node-core", nodeId]);
      if (idx > 0) {
        links.push([`route-${activeSet[idx - 1].id}-${idx - 1}`, nodeId]);
      }
    });

    return { nodes: list, edges: links };
  }, [supplyChain, routeStops, previewStops, byId]);

  useEffect(() => {
    if (!nodes.some((n) => n.id === selectedId)) {
      setSelectedId("node-core");
    }
  }, [nodes, selectedId]);

  const activeNode =
    nodes.find((n) => n.id === selectedId) ?? nodes[0] ?? null;

  const connectedNodes = useMemo(() => {
    if (!activeNode) return [];
    const byNode = new Map(nodes.map((n) => [n.id, n]));
    const neighborIds = new Set<string>();
    for (const [a, b] of edges) {
      if (a === activeNode.id) neighborIds.add(b);
      if (b === activeNode.id) neighborIds.add(a);
    }
    return Array.from(neighborIds)
      .map((id) => byNode.get(id))
      .filter((n): n is GraphNode => Boolean(n));
  }, [activeNode, nodes, edges]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(300, container.clientWidth || 760);
    const height = Math.max(260, container.clientHeight || 560);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    camera.position.set(0, 0.9, 8.4);
    camera.lookAt(0, 0, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
    } catch {
      return;
    }

    const root = new THREE.Group();
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const hitMeshes: THREE.Mesh[] = [];
    const nodeMeshes = new Map<
      string,
      { mesh: THREE.Mesh; halo?: THREE.Mesh }
    >();
    const byNodeId = new Map(nodes.map((n) => [n.id, n]));

    for (const [r, y] of [
      [1.95, 0.55],
      [3.35, 0.7],
      [2.6, -1.45],
    ]) {
      const rg = new THREE.TorusGeometry(r, 0.012, 6, 84);
      const rm = new THREE.MeshBasicMaterial({
        color: y < 0 ? "#00F59B" : "#38BDF8",
        transparent: true,
        opacity: 0.16,
      });
      geos.push(rg);
      mats.push(rm);
      const ring = new THREE.Mesh(rg, rm);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      root.add(ring);
    }

    for (const node of nodes) {
      const radius =
        node.kind === "core"
          ? 0.42
          : node.kind === "component" || node.kind === "route" || node.kind === "preview"
          ? 0.26
          : 0.17;
      const geo = new THREE.IcosahedronGeometry(radius, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: node.color,
        wireframe: node.kind === "core",
        transparent: true,
        opacity: 0.92,
      });
      geos.push(geo);
      mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(node.pos);
      root.add(mesh);

      const hitGeo = new THREE.SphereGeometry(radius * 2.0, 10, 10);
      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      geos.push(hitGeo);
      mats.push(hitMat);
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.position.copy(node.pos);
      hit.userData.nodeId = node.id;
      hitMeshes.push(hit);
      root.add(hit);

      const ringGeo = new THREE.TorusGeometry(radius * 1.5, 0.018, 6, 28);
      const ringMat = new THREE.MeshBasicMaterial({
        color: node.color,
        transparent: true,
        opacity: 0.45,
      });
      geos.push(ringGeo);
      mats.push(ringMat);
      const halo = new THREE.Mesh(ringGeo, ringMat);
      halo.position.copy(node.pos);
      halo.rotation.x = Math.PI / 2;
      root.add(halo);

      nodeMeshes.set(node.id, { mesh, halo });
    }

    const lineCoords: number[] = [];
    for (const [aId, bId] of edges) {
      const a = byNodeId.get(aId);
      const b = byNodeId.get(bId);
      if (!a || !b) continue;
      lineCoords.push(a.pos.x, a.pos.y, a.pos.z, b.pos.x, b.pos.y, b.pos.z);
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(lineCoords, 3)
    );
    const lineMat = new THREE.LineBasicMaterial({
      color: "#38BDF8",
      transparent: true,
      opacity: 0.36,
    });
    geos.push(lineGeo);
    mats.push(lineMat);
    root.add(new THREE.LineSegments(lineGeo, lineMat));

    scene.add(root);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    let dragging = false;
    let moved = 0;
    let prevX = 0;
    let prevY = 0;
    let rotY = 0.4;
    let rotX = 0.22;
    let camZ = 8.4;

    const pickNode = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      return hits[0]?.object?.userData?.nodeId ?? null;
    };

    const onDown = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        moved += Math.hypot(dx, dy);
        rotY += dx * 0.009;
        rotX = Math.max(-1.05, Math.min(1.05, rotX + dy * 0.008));
        prevX = e.clientX;
        prevY = e.clientY;
      } else {
        const hit = pickNode(e.clientX, e.clientY);
        renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      }
    };
    const onUp = (e: PointerEvent) => {
      if (dragging && moved < 6) {
        const hit = pickNode(e.clientX, e.clientY);
        if (hit) {
          setSelectedId(hit);
          setInspectorOpen(true);
        } else {
          setInspectorOpen(false);
        }
      }
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camZ = Math.max(4.5, Math.min(13.5, camZ + e.deltaY * 0.005));
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const worldPos = new THREE.Vector3();

    const animate = () => {
      if (!dragging) rotY += 0.0028;
      root.rotation.y = rotY;
      root.rotation.x = rotX;
      camera.position.z += (camZ - camera.position.z) * 0.1;

      for (const [id, objs] of nodeMeshes.entries()) {
        const isSel = id === selectedIdRef.current;
        const s = isSel ? 1.38 : 1.0;
        objs.mesh.scale.setScalar(
          objs.mesh.scale.x + (s - objs.mesh.scale.x) * 0.12
        );
        if (objs.halo) {
          objs.halo.rotation.z += isSel ? 0.03 : 0.008;
          (objs.halo.material as THREE.MeshBasicMaterial).opacity = isSel
            ? 0.95
            : 0.3;
        }
      }

      renderer.render(scene, camera);

      const layer = labelsLayerRef.current;
      if (layer) {
        const w = container.clientWidth;
        const h = container.clientHeight;
        for (const node of nodes) {
          const el = layer.querySelector(
            `[data-graph-label="${node.id}"]`
          ) as HTMLElement | null;
          if (!el) continue;
          const obj = nodeMeshes.get(node.id)?.mesh;
          if (!obj) continue;
          obj.getWorldPosition(worldPos);
          worldPos.project(camera);
          const x = (worldPos.x * 0.5 + 0.5) * w;
          const y = (-worldPos.y * 0.5 + 0.5) * h;
          const visible =
            worldPos.z < 1 && x > 10 && x < w - 10 && y > 10 && y < h - 10;
          el.style.opacity = visible
            ? node.id === selectedIdRef.current
              ? "1"
              : "0.8"
            : "0";
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 18).toFixed(1)}px, 0) translate(-50%, -100%)`;
        }
      }

      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e || e.contentRect.width < 40 || e.contentRect.height < 40) return;
      const w = Math.round(e.contentRect.width);
      const h = Math.round(e.contentRect.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [nodes, edges]);

  const panelPlacement: PanelPlacement = isCompact ? mobileEdge : inspectorSide;
  const pushLeft =
    !isCompact &&
    ((inspectorOpen && inspectorSide === "left") ||
      (externalPanelOpen && externalPanelSide === "left"));
  const pushRight =
    !isCompact &&
    ((inspectorOpen && inspectorSide === "right") ||
      (externalPanelOpen && externalPanelSide === "right"));
  const pushCompactBottom = isCompact && inspectorOpen && mobileEdge === "bottom";
  const pushCompactTop = isCompact && inspectorOpen && mobileEdge === "top";

  return (
    <div className="fixed inset-0 bg-[#04080B] pt-[54px] overflow-hidden">
      {/* Full-Screen Clickable 3D Node Constellation — Smoothly Pushes Aside When Inspector Opens */}
      <div
        className={`relative h-full bg-[#050C14] overflow-hidden transition-all duration-300 ease-out ${
          pushLeft ? "ml-[456px] xl:ml-[496px]" : ""
        } ${pushRight ? "mr-[456px] xl:mr-[496px]" : ""} ${
          pushCompactBottom ? "pb-[min(54vh,456px)]" : ""
        } ${pushCompactTop ? "pt-[min(54vh,456px)]" : ""}`}
      >
        <div ref={mountRef} className="w-full h-full" />

        {/* Live 3D-tracked Clickable Labels hovering over every glowing 3D sphere */}
        <div
          ref={labelsLayerRef}
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {nodes.map((n) => {
            const isSel = inspectorOpen && activeNode?.id === n.id;
            return (
              <button
                key={n.id}
                data-graph-label={n.id}
                type="button"
                onClick={() => {
                  setSelectedId(n.id);
                  setInspectorOpen(true);
                }}
                className={`pointer-events-auto absolute top-0 left-0 px-2.5 py-1 rounded-[7px] border text-[11px] font-medium whitespace-nowrap cursor-pointer backdrop-blur-md transition-colors ${
                  isSel
                    ? "border-[#00F59B] bg-[#00F59B]/18 text-[#00F59B] font-semibold"
                    : n.kind === "preview"
                    ? "border-[#F59E0B]/60 bg-[#3B2609]/85 text-[#FDE68A]"
                    : "border-[#94C5E8]/28 bg-[#081118]/85 text-[#EBF4FA] hover:border-[#00F59B]"
                }`}
              >
                {n.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Click-To-Open Node Telemetry Panel */}
      {inspectorOpen && activeNode && (
        <SpatialPanelHost
          title={activeNode.label}
          icon={<Network size={15} />}
          placement={panelPlacement}
          headerExtra={
            activeNode.originId ? (
              <button
                type="button"
                onClick={() => onLocateOrigin(activeNode.originId!)}
                className="h-8 px-2.5 rounded-[7px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#00F59B]/20 shrink-0"
              >
                <MapPin size={12} />
                <span>Locate</span>
              </button>
            ) : undefined
          }
          onFlip={() => {
            if (isCompact) {
              setMobileEdge((e) => (e === "bottom" ? "top" : "bottom"));
            } else {
              setInspectorSide((s) => (s === "left" ? "right" : "left"));
            }
          }}
          onClose={() => setInspectorOpen(false)}
        >
          <div className="flex-1 overflow-y-auto p-4 grid gap-4 content-start">
            <div className="flex items-start justify-around gap-2">
              <MetricGauge
                value={activeNode.score}
                max={100}
                displayValue={`${activeNode.score}`}
                label="Viability"
                tone={activeNode.score >= 75 ? "accent" : "warn"}
                size={88}
              />
              <MetricGauge
                value={activeNode.tariffPct}
                max={35}
                displayValue={`~${activeNode.tariffPct}%`}
                label="Est. tariff"
                tone={activeNode.tariffPct >= 20 ? "warn" : "accent"}
                size={88}
              />
              <MetricGauge
                value={activeNode.riskScore}
                max={100}
                displayValue={`${activeNode.riskScore}%`}
                label="Risk load"
                tone={
                  activeNode.riskScore >= 65
                    ? "danger"
                    : activeNode.riskScore >= 40
                    ? "warn"
                    : "cyan"
                }
                size={88}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Readout
                label="Layer"
                value={
                  activeNode.kind === "core"
                    ? "Product core"
                    : activeNode.kind === "component"
                    ? "Sub-assembly"
                    : activeNode.kind === "material"
                    ? "Raw material"
                    : activeNode.kind === "preview"
                    ? "Preview route"
                    : activeNode.roleLabel ?? "Active route"
                }
                accent
              />
              <Readout
                label={activeNode.transitDays ? "Transit to U.S." : "Location"}
                value={
                  activeNode.transitDays
                    ? `~${activeNode.transitDays} days`
                    : activeNode.originName ?? "Global"
                }
              />
            </div>

            {connectedNodes.length > 0 && (
              <div className="grid gap-2">
                <span className="text-xs font-semibold text-[#EBF4FA]">
                  Connected nodes ({connectedNodes.length})
                </span>
                {connectedNodes.map((cn) => (
                  <MeterBar
                    key={cn.id}
                    label={cn.label}
                    value={cn.score}
                    detail={`${cn.score}/100`}
                    tone={
                      cn.kind === "route" || cn.kind === "preview"
                        ? "accent"
                        : cn.kind === "material"
                        ? "warn"
                        : "cyan"
                    }
                    onClick={() => setSelectedId(cn.id)}
                  />
                ))}
              </div>
            )}

            <Disclosure label="Supply note">{activeNode.note}</Disclosure>

            <button
              type="button"
              onClick={() =>
                onAskAboutNode(
                  `Explain regulations, tariffs, and risks for ${activeNode.label} in my supply chain`
                )
              }
              className="w-full py-2.5 px-3 rounded-[8px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] hover:bg-[#00F59B]/20 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <MessageSquare size={14} />
              <span>Deep dive in Chat</span>
            </button>
          </div>
        </SpatialPanelHost>
      )}
    </div>
  );
}
