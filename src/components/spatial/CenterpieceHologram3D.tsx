import { useEffect, useMemo, useRef, useState } from "react";
import {buildBlueprintModel, lightStudio, renderPart, type Finish} from "./machinery.js";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { RoundedBox, Html, Line, QuadraticBezierLine } from "@react-three/drei";
import * as THREE from "three";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { ComponentHubOverride } from "./hubCatalog.js";

export interface CenterpieceStationAnchor {
  id: string;
  accent: string;
  position: [number, number, number];
}

interface CenterpieceHologram3DProps {
  inspectionFinish?: Finish;
  hasProduct: boolean;
  productName: string;
  supplyChain: SupplyChainAnalysis | null;
  hubOverrides: Record<string, ComponentHubOverride>;
  facingStation: string;
  expandedStations: Set<string>;
  stationAnchors: CenterpieceStationAnchor[];
  onInspectInBlueprint: () => void;
  onAskAboutPart: (question: string) => void;
}

type PartShapeKind =
  | "energy"
  | "chip"
  | "motor"
  | "optical"
  | "panel"
  | "chassis";

function classifyPartShape(name: string): PartShapeKind {
  const n = name.toLowerCase();
  if (/\b(battery|cell|power|pack|fuel|capacitor|storage|reactor)\b/.test(n)) {
    return "energy";
  }
  if (/\b(chip|silicon|processor|cpu|gpu|pcb|board|controller|ecu|logic|ic|compute|cycler|module)\b/.test(n)) {
    return "chip";
  }
  if (/\b(motor|rotor|pump|turbine|actuator|drive|engine|gear|cylinder|pipette|compressor)\b/.test(n)) {
    return "motor";
  }
  if (/\b(sensor|optic|camera|lidar|radar|laser|lens|detector|imaging|scanner)\b/.test(n)) {
    return "optical";
  }
  if (/\b(solar|panel|array|wing|blade|plate|collector|shield)\b/.test(n)) {
    return "panel";
  }
  return "chassis";
}

function ProceduralPartMesh({
  kind,
  color,
  highlighted,
}: {
  kind: PartShapeKind;
  color: string;
  highlighted: boolean;
}) {
  // Keep the body opaque so the silhouette and specular highlights survive rotation.
  const shell = (
    <meshStandardMaterial
      color="#476682"
      metalness={0.52}
      roughness={0.32}
      emissive={color}
      emissiveIntensity={highlighted ? 0.22 : 0.045}
    />
  );
  const alloy = <meshStandardMaterial color="#C0D6E7" metalness={0.66} roughness={0.28} />;
  const accent = <meshStandardMaterial color={color} emissive={color} emissiveIntensity={highlighted ? 0.8 : 0.36} />;

  switch (kind) {
    case "energy":
      return (
        <group>
          <mesh>
            <cylinderGeometry args={[0.22, 0.22, 0.56, 32]} />
            {shell}
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.1, 0.12, 0.06, 24]} />
            {alloy}
          </mesh>
          {[-0.24, 0.24].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <cylinderGeometry args={[0.224, 0.224, 0.038, 32]} />
              {accent}
            </mesh>
          ))}
        </group>
      );
    case "chip":
      return (
        <group>
          <RoundedBox args={[0.52, 0.12, 0.52]} radius={0.025} smoothness={2}>{shell}</RoundedBox>
          <RoundedBox position={[0, 0.08, 0]} args={[0.34, 0.05, 0.34]} radius={0.014} smoothness={2}>{alloy}</RoundedBox>
          <mesh position={[0, 0.11, 0]}>
            <boxGeometry args={[0.22, 0.018, 0.22]} />
            {accent}
          </mesh>
          {[-0.18, -0.06, 0.06, 0.18].map((z) => (
            <mesh key={z} position={[0, 0, z]}>
              <boxGeometry args={[0.62, 0.032, 0.044]} />
              {alloy}
            </mesh>
          ))}
        </group>
      );
    case "motor":
      return (
        <group rotation={[0, 0, Math.PI / 2]}>
          <mesh>
            <cylinderGeometry args={[0.25, 0.25, 0.44, 32]} />
            {shell}
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.065, 0.065, 0.72, 20]} />
            {alloy}
          </mesh>
          {[-0.19, 0.19].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <cylinderGeometry args={[0.265, 0.265, 0.05, 32]} />
              {accent}
            </mesh>
          ))}
        </group>
      );
    case "optical":
      return (
        <group>
          <mesh>
            <cylinderGeometry args={[0.26, 0.22, 0.32, 32]} />
            {shell}
          </mesh>
          <mesh position={[0, 0.16, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.22, 0.024, 8, 40]} />
            {accent}
          </mesh>
          <mesh position={[0, 0.14, 0]} scale={[1, 0.52, 1]}>
            <sphereGeometry args={[0.195, 32, 16]} />
            <meshPhysicalMaterial color="#183866" roughness={0.12} clearcoat={1} />
          </mesh>
        </group>
      );
    case "panel":
      return (
        <group rotation={[0.35, 0.2, 0]}>
          <RoundedBox args={[0.68, 0.06, 0.42]} radius={0.015} smoothness={2}>{alloy}</RoundedBox>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.64, 0.018, 0.38]} />
            {shell}
          </mesh>
          {[-0.16, 0, 0.16].map((x) => (
            <mesh key={x} position={[x, 0.04, 0]}>
              <boxGeometry args={[0.008, 0.004, 0.38]} />
              {accent}
            </mesh>
          ))}
        </group>
      );
    default:
      return (
        <group>
          <RoundedBox args={[0.52, 0.34, 0.48]} radius={0.06} smoothness={2}>{shell}</RoundedBox>
          <RoundedBox args={[0.53, 0.04, 0.49]} radius={0.018} smoothness={2}>{accent}</RoundedBox>
        </group>
      );
  }
}

const forward = new THREE.Vector3(0, 0, 1);

function PartOrbit({
  position,
  color,
  active,
  reducedMotion,
  children,
}: {
  position: [number, number, number];
  color: string;
  active: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const part = useRef<THREE.Group>(null);
  const leader = useRef<THREE.Group>(null);
  const target = useMemo(() => new THREE.Vector3(...position), [position]);
  const current = useRef(target.clone());
  const direction = useRef(new THREE.Vector3());
  useFrame((_, dt) => {
    if (!part.current || !leader.current) return;
    const point = current.current.lerp(target, reducedMotion ? 1 : 1 - Math.exp(-9 * dt));
    part.current.position.copy(point);
    leader.current.scale.setScalar(point.length());
    leader.current.quaternion.setFromUnitVectors(forward, direction.current.copy(point).normalize());
  });
  return (
    <>
      <group ref={leader}>
        <Line points={[[0, 0, 0], [0, 0, 1]]} color={color} transparent
          opacity={active ? 0.85 : 0.28} lineWidth={active ? 1.8 : 0.9} />
      </group>
      <group ref={part}>{children}</group>
    </>
  );
}

/**
 * Animated energy pulse orb gliding smoothly along a quadratic bezier beam
 * from the center hologram to the currently focused station.
 */
function BeamEnergyPulse({
  start,
  mid,
  end,
  color,
}: {
  start: [number, number, number];
  mid: [number, number, number];
  end: [number, number, number];
  color: string;
}) {
  const orbRef = useRef<THREE.Mesh>(null);
  const curve = useMemo(
    () =>
      new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...start),
        new THREE.Vector3(...mid),
        new THREE.Vector3(...end)
      ),
    [start, mid, end]
  );

  useFrame(({ clock }) => {
    if (!orbRef.current) return;
    const t = (clock.getElapsedTime() * 0.42) % 1;
    curve.getPoint(t, orbRef.current.position);
  });

  return (
    <mesh ref={orbRef}>
      <sphereGeometry args={[0.054, 12, 12]} />
      <meshBasicMaterial color={color} transparent opacity={0.92} />
    </mesh>
  );
}

function InspectionModel({chain, finish, exploded, focused, onHover, onSelect}: {
  chain: SupplyChainAnalysis;
  finish: Finish;
  exploded: boolean;
  focused: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  const {scene,gl} = useThree();
  const model = useMemo(()=>buildBlueprintModel(chain.modelPreset,chain.components),[chain]);
  useEffect(()=>lightStudio(scene,gl),[scene,gl]);
  useEffect(()=>()=>model.dispose(),[model]);
  useFrame((_,dt)=>{
    for (const part of model.parts) {
      part.group.position.lerp(exploded ? part.explodePos : part.restPos,1-Math.exp(-9*dt));
      renderPart(part,finish,focused);
    }
  });
  const hit = (e:ThreeEvent<PointerEvent | MouseEvent>) => e.intersections.find(i=>i.object.userData.partId)?.object.userData.partId;
  return <primitive object={model.root} scale={chain.modelPreset==="ebike" ? .7 : .97}
    onPointerMove={(e:ThreeEvent<PointerEvent>)=>onHover(hit(e) ?? null)}
    onPointerOut={()=>onHover(null)}
    onClick={(e:ThreeEvent<MouseEvent>)=>{const id=hit(e); if(id && e.delta<6){e.stopPropagation();onSelect(id)}}}/>;
}

export function CenterpieceHologram3D({
  inspectionFinish,
  hasProduct,
  productName,
  supplyChain,
  hubOverrides,
  facingStation,
  expandedStations,
  stationAnchors,
  onInspectInBlueprint,
  onAskAboutPart,
}: CenterpieceHologram3DProps) {
  const assemblyRef = useRef<THREE.Group>(null);
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const [exploded, setExploded] = useState(true);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);

  const parts = useMemo(
    () => (hasProduct ? (supplyChain?.components ?? []).slice(0, 8) : []),
    [hasProduct, supplyChain?.components]
  );

  useFrame((_, delta) => {
    if (!reducedMotion && assemblyRef.current && !selectedPartId && !hoveredPartId && !expandedStations.size) {
      assemblyRef.current.rotation.y += Math.min(delta, 0.05) * 0.12;
    }
  });

  const primaryColor = hasProduct ? "#58EAC3" : "#97D4FE";
  const centerY = -1.75;

  const partNodes = useMemo(() => {
    const count = Math.max(1, parts.length);
    const orbitR = exploded ? 1.55 : 0.91;
    return parts.map((part, idx) => {
      const angle = (idx / count) * Math.PI * 2;
      const yLift = exploded ? ((idx % 3) - 1) * 0.44 : ((idx % 2) - 0.5) * 0.22;
      const pos: [number, number, number] = [
        Math.cos(angle) * orbitR,
        yLift,
        Math.sin(angle) * orbitR,
      ];
      const override = hubOverrides[part.id];
      const rate = override ? override.tariffPct : part.primaryTariffPct;
      const tariff = Number.isFinite(rate) ? rate : null;
      const hubName = override ? override.hubName : part.primaryOriginName;
      const toneColor =
        tariff === null ? "#A7BDD1" : tariff >= 20 ? "#FF817D" : tariff >= 12 ? "#FFC471" : "#58EAC3";
      return {
        part,
        pos,
        shape: classifyPartShape(part.component),
        tariff,
        hubName,
        color: toneColor,
      };
    });
  }, [parts, exploded, hubOverrides]);

  const selectedNode = useMemo(
    () => partNodes.find((n) => n.part.id === selectedPartId) ?? null,
    [partNodes, selectedPartId]
  );

  const volumetricBeams = useMemo(
    () =>
      stationAnchors.map((anchor) => {
        const start: [number, number, number] = [0, centerY, 0];
        const end: [number, number, number] = [
          anchor.position[0] * 0.88,
          anchor.position[1] - 0.9,
          anchor.position[2] * 0.88,
        ];
        const mid: [number, number, number] = [
          end[0] * 0.45,
          Math.max(centerY + 0.8, (centerY + end[1]) * 0.5 + 1.15),
          end[2] * 0.45,
        ];
        const floorEnd: [number, number, number] = [
          anchor.position[0] * 0.86,
          -4.34,
          anchor.position[2] * 0.86,
        ];
        return {
          ...anchor,
          start,
          mid,
          end,
          floorPts: [
            [0, -4.34, 0] as [number, number, number],
            floorEnd,
          ],
        };
      }),
    [stationAnchors]
  );

  return (
    <group>
      <hemisphereLight args={["#C3E6FF", "#204066", 1.3]} />
      <directionalLight position={[4, 6, 3]} intensity={2.2} color="#F2FAFF" />
      <directionalLight position={[-3, 1, -4]} intensity={2.6} color="#6EBEFF" />

      {/* Volumetric 3D Curved Energy Beams + Floor Tethers linking the Center Hologram to every Station */}
      {volumetricBeams.map((beam) => {
        const isFacing = facingStation === beam.id;
        const isExpanded = expandedStations.has(beam.id);
        const active = isFacing || isExpanded;
        return (
          <group key={beam.id}>
            <Line
              points={beam.floorPts}
              color={active ? "#58EAC3" : beam.accent}
              transparent
              opacity={active ? 0.58 : 0.12}
              lineWidth={active ? 1.6 : 0.8}
            />
            {active && (
              <QuadraticBezierLine
                start={beam.start}
                mid={beam.mid}
                end={beam.end}
                color={isFacing ? "#58EAC3" : beam.accent}
                lineWidth={isFacing ? 2.0 : 1.15}
                transparent
                opacity={isFacing ? 0.4 : 0.18}
              />
            )}
            {isFacing && !reducedMotion && !expandedStations.size && (
              <BeamEnergyPulse
                start={beam.start}
                mid={beam.mid}
                end={beam.end}
                color="#7CFFC9"
              />
            )}
          </group>
        );
      })}

      {/* Floor Projection Emitter Rings */}
      <group position={[0, -4.34, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.6, 1.72, 64]} />
          <meshBasicMaterial
            color={primaryColor}
            transparent
            opacity={0.48}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <circleGeometry args={[1.55, 48]} />
          <meshBasicMaterial
            color={primaryColor}
            transparent
            opacity={0.07}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Subtle vertical light cone rising from emitter to the floating 3D object */}
        <mesh position={[0, 1.25, 0]}>
          <cylinderGeometry args={[1.25, 1.65, 2.5, 32, 1, true]} />
          <meshBasicMaterial
            color={primaryColor}
            transparent
            opacity={0.045}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Main Floating 3D Centerpiece Assembly */}
      <group position={[0, centerY, 0]}>
        {!inspectionFinish && <>
        {/* Gyroscopic Equatorial Rings */}
        <mesh rotation={[Math.PI / 2.25, 0.2, 0]}>
          <torusGeometry args={[2.05, 0.009, 10, 84]} />
          <meshBasicMaterial color="#38BDF8" transparent opacity={0.42} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.15, 0.007, 8, 64]} />
          <meshBasicMaterial color={primaryColor} transparent opacity={0.48} />
        </mesh>

        </>}
        <group ref={assemblyRef}>
          {inspectionFinish && supplyChain && parts.length ? (
            <InspectionModel chain={supplyChain} finish={inspectionFinish} exploded={exploded}
              focused={selectedPartId ?? hoveredPartId} onHover={setHoveredPartId}
              onSelect={id=>setSelectedPartId(prev=>prev===id ? null : id)}/>
          ) : <>
          {/* Core Beacon / Chassis */}
          <mesh
            onClick={(e) => {
              e.stopPropagation();
              if (parts.length && e.delta < 6) setExploded((v) => !v);
            }}
          >
            <icosahedronGeometry args={[hasProduct ? 0.44 : 0.72, 1]} />
            <meshStandardMaterial
              color="#376285"
              emissive={primaryColor}
              emissiveIntensity={hasProduct ? 0.18 : 0.23}
              wireframe={!hasProduct}
              metalness={0.65}
              roughness={0.22}
              transparent
              opacity={hasProduct ? 1 : 0.42}
            />
          </mesh>
          <mesh>
            <octahedronGeometry args={[hasProduct ? 0.56 : 0.36, 0]} />
            <meshBasicMaterial
              color={hasProduct ? "#7CFFC9" : "#7DD3FC"}
              wireframe
              transparent
              opacity={0.55}
            />
          </mesh>

          {/* Real 3D Exploded Component Sub-Assemblies (ONLY when an actual product is active) */}
          {partNodes.map((node) => {
            const isSelected = selectedPartId === node.part.id;
            const isHovered = hoveredPartId === node.part.id;
            const active = isSelected || isHovered;
            return (
              <PartOrbit key={node.part.id} position={node.pos} color={node.color} active={active} reducedMotion={reducedMotion}>
                <group
                  scale={active ? 1.18 : 1}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    setHoveredPartId(node.part.id);
                  }}
                  onPointerOut={() =>
                    setHoveredPartId((prev) =>
                      prev === node.part.id ? null : prev
                    )
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    if (e.delta >= 6) return;
                    setSelectedPartId((prev) =>
                      prev === node.part.id ? null : node.part.id
                    );
                  }}
                >
                  <ProceduralPartMesh
                    kind={node.shape}
                    color={node.color}
                    highlighted={active}
                  />
                </group>
              </PartOrbit>
            );
          })}
          </>}
        </group>

        {/* Selected 3D Part Inspector Popover right beside the hologram */}
        {selectedNode && (
          <Html
            position={[0, 0.54, 0]}
            center
            zIndexRange={[60, 0]}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-vr-card="true"
              onPointerDown={(e) => e.stopPropagation()}
              className="w-[280px] max-w-[85vw] rounded-2xl border border-sky-200/25 bg-[#071523]/95 backdrop-blur-xl p-4 shadow-2xl grid gap-3 text-left select-none"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm break-words min-w-0 font-semibold text-[#EBF4FA] leading-snug">
                  {selectedNode.part.component}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPartId(null)}
                  aria-label="Close part details"
                  className="size-8 shrink-0 rounded-full bg-white/5 text-sm text-[#B7CDDF] hover:text-[#EBF4FA] cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="text-xs text-sky-200">
                {selectedNode.hubName || "Origin unavailable"} ·{" "}
                <span style={{ color: selectedNode.color }}>
                  {selectedNode.tariff === null ? "Duty unavailable" : `~${selectedNode.tariff}% duty`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPartId(null);
                    onInspectInBlueprint();
                  }}
                  className="flex-1 px-2 py-1 rounded-[6px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#58EAC3] min-h-9 text-xs font-semibold cursor-pointer"
                >
                  Blueprint
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const q = `Compare alternative sourcing hubs and duties for ${selectedNode.part.component} (${productName})`;
                    setSelectedPartId(null);
                    onAskAboutPart(q);
                  }}
                  className="flex-1 px-2 py-1 rounded-[6px] border border-[#58EAC3]/55 bg-[#58EAC3]/16 text-[#58EAC3] hover:bg-[#58EAC3]/26 min-h-9 text-xs font-semibold cursor-pointer"
                >
                  Compare hubs
                </button>
              </div>
            </div>
          </Html>
        )}

        {/* Subtle Hologram Label + Explode Toggle floating under the centerpiece */}
        {!selectedNode && <Html
          position={[0, inspectionFinish ? -2.18 : -1.65, 0]}
          center
          zIndexRange={[30, 0]}
        >
          <div data-vr-card="true" onPointerDown={(e) => e.stopPropagation()} className="flex max-w-[90vw] items-center gap-2 px-3 py-2 rounded-full border border-[#94C5E8]/28 bg-[#05111A]/88 backdrop-blur-sm whitespace-nowrap select-none">
            <span className="h-1.5 w-1.5 rounded-full bg-[#58EAC3]" />
            <span className="text-xs font-semibold text-[#EBF4FA] truncate">
              {hasProduct
                ? `${productName}${parts.length > 0 ? ` · ${parts.length} schematic part${parts.length === 1 ? "" : "s"}` : ""}`
                : "Drop a PDF or ZIP, or ask Chat"}
            </span>
            {hasProduct && parts.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExploded((v) => !v);
                }}
                className="ml-1 px-1.5 py-0.5 rounded-full border border-[#58EAC3]/50 bg-[#58EAC3]/14 text-[#58EAC3] hover:bg-[#58EAC3]/25 min-h-8 text-xs font-semibold cursor-pointer"
              >
                {exploded ? "Assemble" : "Explode"}
              </button>
            )}
          </div>
        </Html>}
      </group>
    </group>
  );
}
