import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { MapPin, RotateCw } from "lucide-react";
import type { SupplyChainAnalysis } from "../../server/supplyChainEngine.js";

interface LatticeNode {
  id: string;
  label: string;
  kind: "core" | "component" | "material" | "hub";
  originId?: string;
  detail: string;
  pos: THREE.Vector3;
  color: string;
}

export function GraphLattice3D({
  supplyChain,
  onFocusOrigin,
}: {
  supplyChain: SupplyChainAnalysis | null;
  onFocusOrigin: (jurisdictionId: string) => void;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const { nodes, edges } = useMemo(() => {
    const list: LatticeNode[] = [];
    const links: Array<[string, string]> = [];
    const prodName = supplyChain?.productCategory ?? "Product";

    list.push({
      id: "node-core",
      label: prodName,
      kind: "core",
      detail: supplyChain?.recommendedSummary ?? "Central product core",
      pos: new THREE.Vector3(0, 0, 0),
      color: "#E0F2FE",
    });

    const comps = supplyChain?.components ?? [];
    comps.forEach((c, i) => {
      const angle = (i / Math.max(1, comps.length)) * Math.PI * 2;
      const cPos = new THREE.Vector3(
        Math.cos(angle) * 1.45,
        0.35 * Math.sin(angle * 2),
        Math.sin(angle) * 1.45
      );
      list.push({
        id: c.id,
        label: c.component,
        kind: "component",
        originId: c.primaryOriginId,
        detail: `${c.primaryOriginName} — ${c.tariffNote}`,
        pos: cPos,
        color: "#38BDF8",
      });
      links.push(["node-core", c.id]);

      c.rawMaterials.slice(0, 2).forEach((m, mIdx) => {
        const mAngle = angle + (mIdx === 0 ? -0.35 : 0.35);
        const mPos = new THREE.Vector3(
          Math.cos(mAngle) * 2.55,
          mIdx === 0 ? 0.72 : -0.68,
          Math.sin(mAngle) * 2.55
        );
        const mId = `${c.id}-m-${mIdx}`;
        list.push({
          id: mId,
          label: m.name,
          kind: "material",
          originId: m.originId,
          detail: `Origin: ${m.origin} (${m.riskLevel} supply risk)`,
          pos: mPos,
          color: m.riskLevel === "high" ? "#F59E0B" : "#34D399",
        });
        links.push([c.id, mId]);
      });
    });

    const hubs = supplyChain?.hubComparisons ?? [];
    hubs.slice(0, 3).forEach((h, hIdx) => {
      const hAngle = (hIdx / 3) * Math.PI * 2 + 0.55;
      const hPos = new THREE.Vector3(
        Math.cos(hAngle) * 2.15,
        -1.15,
        Math.sin(hAngle) * 2.15
      );
      list.push({
        id: h.id,
        label: h.name,
        kind: "hub",
        originId: h.jurisdictionId,
        detail: `Score ${h.overallScore}/100, ~${h.estimatedTariffPct}% tariff, ~${h.transitDaysToDestination ?? h.transitDaysToUs}d to ${h.destinationName ?? "market"}`,
        pos: hPos,
        color: "#34D399",
      });
      links.push(["node-core", h.id]);
    });

    return { nodes: list, edges: links };
  }, [supplyChain]);

  const activeNode =
    nodes.find((n) => n.id === selectedNodeId) ?? nodes[0] ?? null;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(240, container.clientWidth || 340);
    const height = Math.max(180, container.clientHeight || 220);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.6, 6.2);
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

    const byNodeId = new Map(nodes.map((n) => [n.id, n]));

    // Render glowing lattice nodes
    for (const node of nodes) {
      const radius =
        node.kind === "core"
          ? 0.34
          : node.kind === "component"
          ? 0.21
          : node.kind === "hub"
          ? 0.19
          : 0.13;
      const geo = new THREE.IcosahedronGeometry(radius, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: node.color,
        wireframe: node.kind === "core",
        transparent: true,
        opacity: node.kind === "core" ? 0.9 : 0.88,
      });
      geos.push(geo);
      mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(node.pos);
      root.add(mesh);

      // Subtle outer halo ring for components and hubs
      if (node.kind === "component" || node.kind === "hub") {
        const ringGeo = new THREE.TorusGeometry(radius * 1.48, 0.014, 6, 24);
        const ringMat = new THREE.MeshBasicMaterial({
          color: node.color,
          transparent: true,
          opacity: 0.45,
        });
        geos.push(ringGeo);
        mats.push(ringMat);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(node.pos);
        ring.rotation.x = Math.PI / 2;
        root.add(ring);
      }
    }

    // Render glowing connecting beams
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
      opacity: 0.42,
    });
    geos.push(lineGeo);
    mats.push(lineMat);
    root.add(new THREE.LineSegments(lineGeo, lineMat));

    scene.add(root);

    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    let rotY = 0.4;
    let rotX = 0.2;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - prevX) * 0.012;
      rotX = Math.max(-0.9, Math.min(0.9, rotX + (e.clientY - prevY) * 0.01));
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let raf = 0;
    const animate = () => {
      if (!dragging) rotY += 0.004;
      root.rotation.y = rotY;
      root.rotation.x = rotX;
      renderer.render(scene, camera);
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
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [nodes, edges]);

  return (
    <div className="flex flex-col gap-2.5 h-full">
      <div className="relative h-[210px] w-full rounded-[8px] border border-[#38BDF8]/30 bg-[#050E17]/95 overflow-hidden shrink-0">
        <div ref={mountRef} className="w-full h-full" />
        <div className="pointer-events-none absolute bottom-1.5 left-2 flex items-center gap-1 text-[10px] text-[#7DD3FC]/80">
          <RotateCw size={10} />
          <span>Drag to orbit 3D lattice</span>
        </div>
      </div>

      {/* Node pills */}
      <div className="flex flex-wrap gap-1 max-h-[84px] overflow-y-auto shrink-0">
        {nodes.map((n) => {
          const active = activeNode?.id === n.id;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => setSelectedNodeId(n.id)}
              className={`px-2 py-1 rounded-[6px] border text-[11px] font-medium cursor-pointer transition-colors ${
                active
                  ? "border-[#38BDF8] bg-[#0E2B40] text-[#E6F4F8]"
                  : "border-[#38BDF8]/25 bg-[#0A1A28]/80 text-[#94B8CD] hover:border-[#38BDF8]/50"
              }`}
            >
              {n.label}
            </button>
          );
        })}
      </div>

      {activeNode && (
        <div className="rounded-[8px] border border-[#38BDF8]/25 bg-[#0A1A28]/85 p-2.5 grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#E6F4F8]">
              {activeNode.label}
            </span>
            {activeNode.originId && (
              <button
                type="button"
                onClick={() => onFocusOrigin(activeNode.originId!)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[10px] font-semibold text-[#BAE6FD] hover:bg-[#133C57] cursor-pointer"
              >
                <MapPin size={10} />
                <span>Locate</span>
              </button>
            )}
          </div>
          <span className="text-[11px] text-[#94B8CD] leading-relaxed">
            {activeNode.detail}
          </span>
        </div>
      )}
    </div>
  );
}
