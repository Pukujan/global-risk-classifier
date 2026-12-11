import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Float, Html, Line, QuadraticBezierLine } from "@react-three/drei";
import * as THREE from "three";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { ComponentHubOverride } from "./hubCatalog.js";

export interface CenterpieceStationAnchor {
  id: string;
  accent: string;
  position: [number, number, number];
}

interface CenterpieceHologram3DProps {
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
  const emissiveIntensity = highlighted ? 0.85 : 0.38;
  const wireOpacity = highlighted ? 0.92 : 0.48;

  if (kind === "energy") {
    return (
      <group>
        <mesh>
          <cylinderGeometry args={[0.26, 0.26, 0.56, 18]} />
          <meshStandardMaterial
            color="#0A2432"
            emissive={color}
            emissiveIntensity={emissiveIntensity}
            metalness={0.65}
            roughness={0.25}
            transparent
            opacity={0.86}
          />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <cylinderGeometry args={[0.14, 0.22, 0.08, 16]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.36, 0.016, 8, 32]} />
          <meshBasicMaterial color={color} transparent opacity={wireOpacity} />
        </mesh>
      </group>
    );
  }

  if (kind === "chip") {
    return (
      <group>
        <mesh>
          <boxGeometry args={[0.52, 0.12, 0.52]} />
          <meshStandardMaterial
            color="#0B2234"
            emissive={color}
            emissiveIntensity={emissiveIntensity}
            metalness={0.75}
            roughness={0.2}
            transparent
            opacity={0.88}
          />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[0.28, 0.08, 0.28]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.65} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.58, 0.16, 0.58]} />
          <meshBasicMaterial color={color} wireframe transparent opacity={wireOpacity} />
        </mesh>
      </group>
    );
  }

  if (kind === "motor") {
    return (
      <group rotation={[0, 0, Math.PI / 2]}>
        <mesh>
          <cylinderGeometry args={[0.28, 0.28, 0.44, 16]} />
          <meshStandardMaterial
            color="#0D2536"
            emissive={color}
            emissiveIntensity={emissiveIntensity}
            metalness={0.7}
            roughness={0.22}
            transparent
            opacity={0.88}
          />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.07, 0.07, 0.72, 12]} />
          <meshStandardMaterial color="#EBF4FA" emissive={color} emissiveIntensity={0.45} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.38, 0.018, 8, 28]} />
          <meshBasicMaterial color={color} transparent opacity={wireOpacity} />
        </mesh>
      </group>
    );
  }

  if (kind === "optical") {
    return (
      <group>
        <mesh>
          <sphereGeometry args={[0.26, 20, 16]} />
          <meshStandardMaterial
            color="#092030"
            emissive={color}
            emissiveIntensity={emissiveIntensity}
            metalness={0.55}
            roughness={0.18}
            transparent
            opacity={0.85}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.36, 0.018, 8, 32]} />
          <meshBasicMaterial color={color} transparent opacity={wireOpacity} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.32, 0.012, 8, 28]} />
          <meshBasicMaterial color="#7DD3FC" transparent opacity={wireOpacity * 0.85} />
        </mesh>
      </group>
    );
  }

  if (kind === "panel") {
    return (
      <group rotation={[0.35, 0.2, 0]}>
        <mesh>
          <boxGeometry args={[0.68, 0.06, 0.42]} />
          <meshStandardMaterial
            color="#092132"
            emissive={color}
            emissiveIntensity={emissiveIntensity}
            metalness={0.7}
            roughness={0.2}
            transparent
            opacity={0.88}
          />
        </mesh>
        <mesh>
          <boxGeometry args={[0.72, 0.08, 0.46]} />
          <meshBasicMaterial color={color} wireframe transparent opacity={wireOpacity} />
        </mesh>
      </group>
    );
  }

  // Default mechanical chassis / housing
  return (
    <group>
      <mesh>
        <octahedronGeometry args={[0.3, 1]} />
        <meshStandardMaterial
          color="#0B2335"
          emissive={color}
          emissiveIntensity={emissiveIntensity}
          metalness={0.65}
          roughness={0.24}
          transparent
          opacity={0.82}
        />
      </mesh>
      <mesh>
        <octahedronGeometry args={[0.36, 0]} />
        <meshBasicMaterial color={color} wireframe transparent opacity={wireOpacity} />
      </mesh>
    </group>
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
    const pt = curve.getPoint(t);
    orbRef.current.position.copy(pt);
  });

  return (
    <mesh ref={orbRef}>
      <sphereGeometry args={[0.1, 12, 12]} />
      <meshBasicMaterial color={color} transparent opacity={0.92} />
    </mesh>
  );
}

export function CenterpieceHologram3D({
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
  const ringOuterRef = useRef<THREE.Mesh>(null);
  const ringInnerRef = useRef<THREE.Mesh>(null);
  const [exploded, setExploded] = useState(true);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);

  const parts = useMemo(
    () => (hasProduct ? (supplyChain?.components ?? []).slice(0, 8) : []),
    [hasProduct, supplyChain?.components]
  );

  useFrame((_, delta) => {
    if (assemblyRef.current && !selectedPartId) {
      assemblyRef.current.rotation.y += delta * 0.24;
    }
    if (ringOuterRef.current) {
      ringOuterRef.current.rotation.z -= delta * 0.35;
    }
    if (ringInnerRef.current) {
      ringInnerRef.current.rotation.z += delta * 0.52;
    }
  });

  const primaryColor = hasProduct ? "#00F59B" : "#38BDF8";
  const centerY = -1.75;

  const partNodes = useMemo(() => {
    const count = Math.max(1, parts.length);
    const orbitR = exploded ? 1.55 : 0.72;
    return parts.map((part, idx) => {
      const angle = (idx / count) * Math.PI * 2;
      const yLift = exploded ? ((idx % 3) - 1) * 0.44 : ((idx % 2) - 0.5) * 0.22;
      const pos: [number, number, number] = [
        Math.cos(angle) * orbitR,
        yLift,
        Math.sin(angle) * orbitR,
      ];
      const override = hubOverrides[part.id];
      const tariff = override ? override.tariffPct : part.primaryTariffPct ?? 10;
      const hubName = override ? override.hubName : part.primaryOriginName;
      const toneColor =
        tariff >= 20 ? "#F87171" : tariff >= 12 ? "#F59E0B" : "#00F59B";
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
      {/* Subtle ambient & key lights so metallic 3D hologram parts catch real specular depth */}
      <ambientLight intensity={0.75} />
      <pointLight position={[0, 3.5, 0]} intensity={1.8} color={primaryColor} distance={18} />
      <pointLight position={[4, -1, 4]} intensity={1.1} color="#38BDF8" distance={16} />

      {/* Volumetric 3D Curved Energy Beams + Floor Tethers linking the Center Hologram to every Station */}
      {volumetricBeams.map((beam) => {
        const isFacing = facingStation === beam.id;
        const isExpanded = expandedStations.has(beam.id);
        const active = isFacing || isExpanded;
        return (
          <group key={beam.id}>
            <Line
              points={beam.floorPts}
              color={active ? "#00F59B" : beam.accent}
              transparent
              opacity={active ? 0.58 : 0.12}
              lineWidth={active ? 1.6 : 0.8}
            />
            {active && (
              <QuadraticBezierLine
                start={beam.start}
                mid={beam.mid}
                end={beam.end}
                color={isFacing ? "#00F59B" : beam.accent}
                lineWidth={isFacing ? 2.0 : 1.15}
                transparent
                opacity={isFacing ? 0.68 : 0.34}
              />
            )}
            {isFacing && (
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
      <Float speed={1.25} rotationIntensity={0.06} floatIntensity={0.18}>
        <group position={[0, centerY, 0]}>
          {/* Gyroscopic Equatorial Rings */}
          <mesh ref={ringOuterRef} rotation={[Math.PI / 2.25, 0.2, 0]}>
            <torusGeometry args={[2.05, 0.018, 10, 84]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={0.42} />
          </mesh>
          <mesh ref={ringInnerRef} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.15, 0.014, 8, 64]} />
            <meshBasicMaterial color={primaryColor} transparent opacity={0.48} />
          </mesh>

          <group ref={assemblyRef}>
            {/* Core Beacon / Chassis */}
            <mesh
              onClick={(e) => {
                e.stopPropagation();
                if (hasProduct) setExploded((v) => !v);
              }}
            >
              <icosahedronGeometry args={[hasProduct ? 0.44 : 0.72, 1]} />
              <meshStandardMaterial
                color="#071B28"
                emissive={primaryColor}
                emissiveIntensity={hasProduct ? 0.65 : 0.35}
                wireframe={!hasProduct}
                metalness={0.65}
                roughness={0.22}
                transparent
                opacity={hasProduct ? 0.88 : 0.42}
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
                <group key={node.part.id}>
                  {/* Radial laser leader line from product core to exploded 3D part */}
                  <Line
                    points={[
                      [0, 0, 0],
                      node.pos,
                    ]}
                    color={active ? "#00F59B" : node.color}
                    transparent
                    opacity={active ? 0.85 : 0.34}
                    lineWidth={active ? 1.8 : 0.9}
                  />
                  <group
                    position={node.pos}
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
                      setSelectedPartId((prev) =>
                        prev === node.part.id ? null : node.part.id
                      );
                    }}
                  >
                    <ProceduralPartMesh
                      kind={node.shape}
                      color={active ? "#00F59B" : node.color}
                      highlighted={active}
                    />
                  </group>
                </group>
              );
            })}
          </group>

          {/* Selected 3D Part Inspector Popover right beside the hologram */}
          {selectedNode && (
            <Html
              position={[0, 1.35, 0]}
              center
              distanceFactor={11}
              zIndexRange={[60, 0]}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-[240px] rounded-[10px] border border-[#00F59B]/60 bg-[#05121B]/95 backdrop-blur-md p-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.75)] grid gap-1.5 text-left select-none"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#EBF4FA] leading-snug">
                    {selectedNode.part.component}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPartId(null)}
                    className="text-[10px] text-[#90A8BC] hover:text-[#EBF4FA] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <div className="font-mono-code text-[10px] text-[#7DD3FC]">
                  {selectedNode.hubName} · ~{selectedNode.tariff}% duty
                </div>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPartId(null);
                      onInspectInBlueprint();
                    }}
                    className="flex-1 px-2 py-1 rounded-[6px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#00F59B] text-[10px] font-semibold cursor-pointer"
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
                    className="flex-1 px-2 py-1 rounded-[6px] border border-[#00F59B]/55 bg-[#00F59B]/16 text-[#00F59B] hover:bg-[#00F59B]/26 text-[10px] font-semibold cursor-pointer"
                  >
                    Ask Chat
                  </button>
                </div>
              </div>
            </Html>
          )}

          {/* Subtle Hologram Label + Explode Toggle floating under the centerpiece */}
          <Html
            position={[0, -1.65, 0]}
            center
            distanceFactor={12}
            zIndexRange={[30, 0]}
          >
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[#94C5E8]/28 bg-[#05111A]/88 backdrop-blur-sm whitespace-nowrap select-none">
              <span className="h-1.5 w-1.5 rounded-full bg-[#00F59B]" />
              <span className="text-[10px] font-semibold text-[#EBF4FA] max-w-[180px] truncate">
                {hasProduct
                  ? `${productName}${parts.length > 0 ? ` · ${parts.length} 3D parts` : ""}`
                  : "Standby core · Drop PDF / ZIP or ask Chat"}
              </span>
              {hasProduct && parts.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExploded((v) => !v);
                  }}
                  className="ml-1 px-1.5 py-0.5 rounded-full border border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/25 text-[9px] font-bold uppercase tracking-wider cursor-pointer"
                >
                  {exploded ? "Assemble" : "Explode"}
                </button>
              )}
            </div>
          </Html>
        </group>
      </Float>
    </group>
  );
}
