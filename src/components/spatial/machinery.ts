import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ComponentOriginItem } from "../../../server/supplyChainEngine.js";

export const finishes = ["Technical", "Wireframe", "Studio"] as const;
export type Finish = (typeof finishes)[number];

export function lightStudio(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const room = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  const map = generator.fromScene(room, 0.025);
  generator.dispose();
  room.dispose();
  const previous = scene.environment;
  scene.environment = map.texture;
  return () => {
    scene.environment = previous;
    map.dispose();
  };
}

// Illustrative surface detail only. Batch repeated features by alloy so bolts,
// fins and contacts don't each require an extra pair of draw calls.
export function machineLayer(
  part: Pick<ComponentOriginItem, "shape" | "component" | "family" | "solids">,
) {
  const steel = "#adc4d4",
    dark = "#243e55",
    graphite = "#102135",
    copper = "#ec9650";
  const batches = new Map<string, THREE.BufferGeometry[]>();
  function place(
    g: THREE.BufferGeometry,
    color: string,
    x = 0,
    y = 0,
    z = 0,
    yaw = 0,
    rot?: [number, number, number],
  ) {
    if (rot) {
      g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    } else if (yaw) {
      g.rotateY(yaw);
    }
    g.translate(x, y, z);
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color)!.push(g.index ? g.toNonIndexed() : g);
  }
  function slab(
    w: number,
    h: number,
    d: number,
    c: string,
    x = 0,
    y = 0,
    z = 0,
    yaw = 0,
    rot?: [number, number, number],
  ) {
    place(
      new RoundedBoxGeometry(w, h, d, 1, Math.min(0.035, h / 4, d / 4)),
      c,
      x,
      y,
      z,
      yaw,
      rot,
    );
  }
  function disk(r: number, h: number, c: string, y = 0, x = 0, z = 0, n = 64) {
    place(new THREE.CylinderGeometry(r, r, h, n), c, x, y, z);
  }
  function hoop(r: number, t: number, c: string, y: number, x = 0, z = 0) {
    place(new THREE.TorusGeometry(r, t, 8, 64).rotateX(Math.PI / 2), c, x, y, z);
  }
  function radial(
    n: number,
    r: number,
    fn: (x: number, z: number, a: number) => void,
  ) {
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n;
      fn(Math.sin(a) * r, Math.cos(a) * r, a);
    }
  }
  function flange(r: number, y: number) {
    disk(r, 0.065, steel, y);
    disk(r - 0.09, 0.075, dark, y);
    radial(16, r - 0.047, (x, z) => disk(0.026, 0.093, graphite, y, x, z, 6));
  }
  const lowDetailCustom = (part.solids?.length ?? 0) < 4;
  const isDroneFrame = /drone|uav|quadcopter|hexacopter|airframe chassis/i.test(part.component);
  const isDroneRotors = /propeller|lift rotor|rotor array|brushless motor/i.test(part.component);
  const isSpraySystem = /spray|nozzle|liquid tank|hopper|atomizer/i.test(part.component);
  const simpleLink = /linkage|arm segment|connecting rod/i.test(part.component);
  const singlePrimitive = (part.solids?.length ?? 0) <= 1;
  if (
    part.family === "custom" &&
    part.solids?.length &&
    !(lowDetailCustom && (isDroneFrame || isDroneRotors || isSpraySystem || simpleLink || /motor|servo|pump|drum|gear/i.test(part.component)))
  ) {
    const colors = { steel, graphite, copper, blue: dark };
    for (const solid of part.solids) {
      const [w, h, d] = solid.size;
      const color = colors[solid.finish];
      if (solid.form === "box") slab(w, h, d, color, ...solid.center, 0, solid.rot);
      else {
        const g =
          solid.form === "sphere"
            ? new THREE.SphereGeometry(0.5, 24, 16)
            : solid.form === "cone"
              ? new THREE.ConeGeometry(0.5, 1, 24)
              : solid.form === "ring"
                ? new THREE.TorusGeometry(0.4, 0.1, 10, 48)
                    .rotateX(Math.PI / 2)
                    .scale(1, 5, 1)
                : new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
        place(g.scale(w, h, d), color, ...solid.center, 0, solid.rot);
      }
    }
    return Array.from(batches, ([color, items]) => ({
      color,
      geometry: mergeGeometries(items),
    }));
  }
  const name =
    part.family && part.family !== "custom"
      ? part.family
      : part.component.toLowerCase();
  // Distinct aerial drone, spray tank/boom, and rotating-machinery silhouettes
  if (isDroneFrame && lowDetailCustom) {
    // Central avionics fuselage & canopy + 4 diagonal X-arms + motor pods + twin landing skids
    slab(0.52, 0.15, 0.86, graphite, 0, 0.04, 0);
    slab(0.36, 0.09, 0.56, dark, 0, 0.14, 0);
    for (const yaw of [Math.PI / 4, -Math.PI / 4]) {
      slab(2.1, 0.065, 0.085, steel, 0, 0.03, 0, yaw);
    }
    for (const [cx, cz] of [
      [-0.72, -0.72],
      [0.72, -0.72],
      [-0.72, 0.72],
      [0.72, 0.72],
    ]) {
      disk(0.14, 0.11, dark, 0.05, cx, cz, 24);
      hoop(0.16, 0.018, copper, 0.08, cx, cz);
    }
    for (const sx of [-0.34, 0.34]) {
      slab(0.055, 0.05, 1.05, steel, sx, -0.22, 0);
      slab(0.045, 0.24, 0.055, dark, sx, -0.09, -0.24, 0, [0.22, 0, 0]);
      slab(0.045, 0.24, 0.055, dark, sx, -0.09, 0.24, 0, [-0.22, 0, 0]);
    }
  } else if (isDroneRotors && (lowDetailCustom || singlePrimitive)) {
    // Quadcopter 4-corner brushless motor bells + twin-blade propellers + protective duct rings
    for (const [cx, cz] of [
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
      [0.7, 0.7],
    ]) {
      disk(0.125, 0.13, dark, -0.02, cx, cz, 28);
      disk(0.085, 0.16, copper, 0, cx, cz, 18);
      slab(0.76, 0.022, 0.075, steel, cx, 0.08, cz, cx * cz > 0 ? 0.42 : -0.42);
      hoop(0.41, 0.014, dark, 0.075, cx, cz);
    }
    slab(0.32, 0.04, 0.32, graphite, 0, -0.04, 0);
  } else if (isSpraySystem && lowDetailCustom) {
    // Translucent-tone agricultural spray tank + pump block + horizontal boom + 4 conical atomizing nozzles
    slab(0.76, 0.34, 0.62, dark, 0, 0.07, 0);
    disk(0.13, 0.06, steel, 0.26, 0, 0.12, 24);
    slab(0.28, 0.12, 0.26, copper, 0, -0.14, 0);
    slab(1.96, 0.055, 0.06, steel, 0, -0.22, 0.2);
    for (const nx of [-0.82, -0.32, 0.32, 0.82]) {
      disk(0.04, 0.08, copper, -0.27, nx, 0.2, 16);
      place(
        new THREE.ConeGeometry(0.085, 0.14, 20).rotateX(Math.PI),
        steel,
        nx,
        -0.37,
        0.2,
      );
    }
  } else if (simpleLink) {
    for(const sign of [-1,1]){
      slab(1.56,.125,.39,steel,0,.099*sign);
      slab(1.16,.04,.19,graphite,0,.166*sign);
      slab(.85,.02,.044,copper,0,.19*sign);
      const x=.81*sign;
      disk(.312,.35,dark,0,x);
      disk(.26,.387,steel,0,x);
      disk(.194,.41,graphite,0,x);
      disk(.118,.454,steel,0,x,0,12);
      radial(10,.224,(dx,dz)=>disk(.018,.408,dark,0,x+dx,dz,6));
    }
  } else if (/gear|transmission|gearbox/i.test(part.component)) {
    function gear(
      x: number,
      z: number,
      r: number,
      teeth: number,
      phase: number,
    ) {
      disk(r, 0.17, dark, 0, x, z);
      disk(r - 0.05, 0.195, steel, 0, x, z);
      disk(r * 0.63, 0.21, graphite, 0, x, z);
      disk(r * 0.33, 0.27, steel, 0, x, z);
      disk(r * 0.19, 0.32, dark, 0, x, z, 8);
      radial(teeth, r, (dx, dz, a) => {
        slab(
          0.083,
          0.15,
          0.12,
          steel,
          x + dx * Math.cos(phase) + dz * Math.sin(phase),
          0,
          z + dz * Math.cos(phase) - dx * Math.sin(phase),
          a + phase,
        );
      });
      radial(6, r * 0.49, (dx, dz) =>
        disk(0.036, 0.22, steel, 0, x + dx, z + dz, 6),
      );
    }
    gear(-0.38, 0, 0.61, 24, 0);
    gear(0.61, 0, 0.36, 14, Math.PI / 14);
  } else if (/engine block|diesel engine/i.test(part.component)) {
    slab(1.98, 0.38, 0.87, dark);
    slab(2.04, 0.06, 0.94, steel, 0, 0.21);
    for (const x of [-0.72, -0.24, 0.24, 0.72]) {
      disk(0.208, 0.054, graphite, 0.24, x);
      disk(0.175, 0.056, steel, 0.245, x);
      disk(0.15, 0.058, dark, 0.25, x);
      for (const z of [-0.36, 0.36]) disk(0.042, 0.08, graphite, 0.24, x, z, 6);
    }
    for (let i = -7; i <= 7; i++) slab(0.047, 0.34, 0.94, steel, i * 0.126);
  } else if (/airflow|exhaust|fan|turbine|impeller/.test(name)) {
    hoop(0.94, 0.054, steel, 0);
    hoop(0.94, 0.032, dark, 0.095);
    radial(18, 0.55, (x, z, a) =>
      slab(0.052, 0.19, 0.7, steel, x, 0, z, a + 0.37),
    );
    disk(0.255, 0.29, dark);
    disk(0.17, 0.32, steel);
    disk(0.092, 0.36, graphite, 0, 0, 0, 8);
  } else if (/heat|thermal|coil/.test(name)) {
    flange(0.96, -0.09);
    for (let i = 0; i < 6; i++) hoop(0.25 + i * 0.108, 0.04, copper, 0.025);
    radial(4, 0.54, (x, z, a) =>
      slab(0.075, 0.04, 0.78, steel, x, 0.084, z, a),
    );
    disk(0.16, 0.24, graphite);
  } else if (
    /drum|motor|engine|rotor|pump|boiler|compressor/.test(name) ||
    (!part.family && part.shape === "cylinder")
  ) {
    disk(0.79, 0.45, dark);
    radial(40, 0.797, (x, z, a) => slab(0.033, 0.36, 0.046, steel, x, 0, z, a));
    for (const s of [-1, 1]) {
      flange(0.92, 0.224 * s);
      hoop(0.81, 0.024, copper, 0.165 * s);
    }
    for (const r of [0.35, 0.42, 0.73]) hoop(r, 0.018, steel, 0.27);
    radial(24, 0.58, (x, z, a) =>
      slab(0.056, 0.024, 0.22, graphite, x, 0.266, z, a),
    );
    disk(0.28, 0.11, steel, 0.3);
    disk(0.21, 0.13, graphite, 0.31);
    disk(0.133, 0.16, steel, 0.33, 0, 0, 12);
  } else if (
    /chip|control|circuit|pcb|processor|electronics|sensor|interface/.test(
      name,
    ) ||
    (!part.family && part.shape === "core")
  ) {
    slab(2.06, 0.13, 1.48, dark);
    slab(1.94, 0.044, 1.36, graphite, 0, 0.08);
    slab(0.8, 0.1, 0.8, steel, 0, 0.145);
    slab(0.65, 0.05, 0.65, dark, 0, 0.215);
    for (const s of [-1, 1]) {
      for (let i = -6; i <= 6; i++) {
        slab(0.19, 0.033, 0.026, copper, s * 0.48, 0.13, i * 0.053);
        slab(0.027, 0.032, 0.17, copper, i * 0.053, 0.13, s * 0.48);
      }
      for (let i = -2; i <= 2; i++)
        slab(0.18, 0.113, 0.13, steel, s * 0.73, 0.156, i * 0.22);
    }
  } else if (name === "bearing" || part.shape === "ring") {
    for (const r of [0.67, 0.74, 0.94, 1.01]) hoop(r, 0.034, steel, 0);
    radial(24, 0.84, (x, z) => disk(0.083, 0.126, dark, 0, x, z, 12));
  } else {
    const h = part.shape === "box" ? 0.36 : 0.19;
    slab(2.12, h, 1.46, dark);
    slab(2.16, 0.048, 1.5, steel, 0, -h / 2);
    slab(1.93, 0.044, 1.28, graphite, 0, h / 2);
    for (let i = -8; i <= 8; i++)
      slab(0.052, 0.06, 0.91, steel, i * 0.09, h / 2 + 0.028);
    for (const x of [-0.89, 0.89])
      for (const z of [-0.57, 0.57])
        disk(0.042, 0.05, steel, h / 2 + 0.03, x, z, 6);
  }
  return Array.from(batches, ([color, items]) => ({
    color,
    geometry: mergeGeometries(items),
  }));
}

interface PartRig {
  id: string;
  group: THREE.Group;
  restPos: THREE.Vector3;
  explodePos: THREE.Vector3;
  lineMats: THREE.LineBasicMaterial[];
  hitMeshes: THREE.Mesh[];
}

function addWirePart(
  geo: THREE.BufferGeometry,
  color: string,
  partId: string,
  parent: THREE.Group,
  lineMats: THREE.LineBasicMaterial[],
  hitMeshes: THREE.Mesh[],
  geos: THREE.BufferGeometry[],
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
) {
  geos.push(geo);
  const edges = new THREE.EdgesGeometry(geo, 12);
  geos.push(edges);
  const mat = new THREE.LineBasicMaterial({
    color: "#83d9ff",
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  lineMats.push(mat);
  const wire = new THREE.LineSegments(edges, mat);
  wire.renderOrder = 1;
  wire.position.set(pos[0], pos[1], pos[2]);
  wire.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(wire);

  // Use the picking surface for the lit shell, keeping technical edges visible.
  const hitMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: color,
    emissiveIntensity: 0.035,
    metalness: 0.78,
    roughness: 0.29,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  const hit = new THREE.Mesh(geo, hitMat);
  hit.position.set(pos[0], pos[1], pos[2]);
  hit.rotation.set(rot[0], rot[1], rot[2]);
  hit.userData.partId = partId;
  hitMeshes.push(hit);
  parent.add(hit);
}

export function buildBlueprintModel(
  preset: "ebike" | "semiconductor" | "procedural",
  components: ComponentOriginItem[],
): {
  root: THREE.Group;
  parts: PartRig[];
  hitObjects: THREE.Object3D[];
  dispose: () => void;
} {
  const root = new THREE.Group();
  const parts: PartRig[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];

  if (preset === "ebike") {
    const frameGroup = new THREE.Group();
    const frameMats: THREE.LineBasicMaterial[] = [];
    const frameHits: THREE.Mesh[] = [];
    const wheelGeo = new THREE.TorusGeometry(0.95, 0.12, 10, 32);
    addWirePart(
      wheelGeo,
      "#38BDF8",
      "comp-frame",
      frameGroup,
      frameMats,
      frameHits,
      geos,
      [-1.5, -0.45, 0],
    );
    addWirePart(
      wheelGeo.clone(),
      "#38BDF8",
      "comp-frame",
      frameGroup,
      frameMats,
      frameHits,
      geos,
      [1.5, -0.45, 0],
    );
    for (const x of [-1.5, 1.5]) {
      const spokes = [];
      for (let i = 0; i < 14; i++) {
        spokes.push(
          new THREE.CylinderGeometry(0.009, 0.009, 1.8, 6).rotateZ(
            (i * Math.PI) / 14,
          ),
        );
      }
      addWirePart(
        mergeGeometries(spokes),
        "#afc7d5",
        "comp-frame",
        frameGroup,
        frameMats,
        frameHits,
        geos,
        [x, -0.45, 0],
      );
      addWirePart(
        new THREE.TorusGeometry(0.84, 0.028, 8, 64),
        "#afc7d5",
        "comp-frame",
        frameGroup,
        frameMats,
        frameHits,
        geos,
        [x, -0.45, 0],
      );
    }
    const tubes: Array<[number, [number, number, number], number]> = [
      [1.6, [-0.08, 0.45, 0], -0.06],
      [1.72, [0.16, -0.02, 0], 0.62],
      [1.38, [-0.56, 0.05, 0], 0.22],
      [1.28, [-1.05, -0.45, 0], Math.PI / 2],
      [1.42, [-1.08, 0.02, 0], -0.78],
      [1.52, [1.18, 0.14, 0], 0.34],
    ];
    for (const [len, pos, rz] of tubes) {
      addWirePart(
        new THREE.CylinderGeometry(0.06, 0.06, len, 8),
        "#7DD3FC",
        "comp-frame",
        frameGroup,
        frameMats,
        frameHits,
        geos,
        pos,
        [0, 0, rz],
      );
    }
    addWirePart(
      new THREE.CylinderGeometry(0.045, 0.045, 1.0, 8),
      "#7DD3FC",
      "comp-frame",
      frameGroup,
      frameMats,
      frameHits,
      geos,
      [0.88, 0.88, 0],
      [Math.PI / 2, 0, 0],
    );
    root.add(frameGroup);
    parts.push({
      id: "comp-frame",
      group: frameGroup,
      restPos: new THREE.Vector3(0, 0, 0),
      explodePos: new THREE.Vector3(0, 0.85, 0),
      lineMats: frameMats,
      hitMeshes: frameHits,
    });

    const batGroup = new THREE.Group();
    const batMats: THREE.LineBasicMaterial[] = [];
    const batHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(1.0, 0.34, 0.3),
      "#00F59B",
      "comp-cells",
      batGroup,
      batMats,
      batHits,
      geos,
      [0, 0, 0],
      [0, 0, 0.62],
    );
    for (let i = -2; i <= 2; i++) {
      addWirePart(
        new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8),
        "#7CFFC9",
        "comp-cells",
        batGroup,
        batMats,
        batHits,
        geos,
        [i * 0.14, i * 0.095, 0],
        [Math.PI / 2, 0, 0],
      );
    }
    batGroup.position.set(0.18, 0.04, 0);
    root.add(batGroup);
    parts.push({
      id: "comp-cells",
      group: batGroup,
      restPos: new THREE.Vector3(0.18, 0.04, 0),
      explodePos: new THREE.Vector3(0.82, -0.78, 0.72),
      lineMats: batMats,
      hitMeshes: batHits,
    });

    const motorGroup = new THREE.Group();
    const motorMats: THREE.LineBasicMaterial[] = [];
    const motorHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.CylinderGeometry(0.38, 0.38, 0.36, 16),
      "#F59E0B",
      "comp-motor",
      motorGroup,
      motorMats,
      motorHits,
      geos,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );
    addWirePart(
      new THREE.BoxGeometry(0.45, 0.24, 0.26),
      "#FBBF24",
      "comp-motor",
      motorGroup,
      motorMats,
      motorHits,
      geos,
      [0.64, 0.16, 0],
    );
    motorGroup.position.set(-1.5, -0.45, 0);
    root.add(motorGroup);
    parts.push({
      id: "comp-motor",
      group: motorGroup,
      restPos: new THREE.Vector3(-1.5, -0.45, 0),
      explodePos: new THREE.Vector3(-2.35, -0.95, 0.6),
      lineMats: motorMats,
      hitMeshes: motorHits,
    });
  } else if (preset === "semiconductor") {
    const pcbGroup = new THREE.Group();
    const pcbMats: THREE.LineBasicMaterial[] = [];
    const pcbHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(2.9, 0.16, 2.1),
      "#F59E0B",
      "comp-pcb",
      pcbGroup,
      pcbMats,
      pcbHits,
      geos,
    );
    for (let i = -3; i <= 3; i++) {
      addWirePart(
        new THREE.BoxGeometry(2.5, 0.24, 0.07),
        "#FBBF24",
        "comp-pcb",
        pcbGroup,
        pcbMats,
        pcbHits,
        geos,
        [0, -0.22, i * 0.26],
      );
    }
    pcbGroup.position.set(0, -0.58, 0);
    root.add(pcbGroup);
    parts.push({
      id: "comp-pcb",
      group: pcbGroup,
      restPos: new THREE.Vector3(0, -0.58, 0),
      explodePos: new THREE.Vector3(0, -1.35, 0),
      lineMats: pcbMats,
      hitMeshes: pcbHits,
    });

    const osatGroup = new THREE.Group();
    const osatMats: THREE.LineBasicMaterial[] = [];
    const osatHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(1.9, 0.14, 1.5),
      "#00F59B",
      "comp-osat",
      osatGroup,
      osatMats,
      osatHits,
      geos,
    );
    for (const x of [-0.64, 0.64]) {
      for (const z of [-0.36, 0.36]) {
        addWirePart(
          new THREE.BoxGeometry(0.3, 0.24, 0.48),
          "#7CFFC9",
          "comp-osat",
          osatGroup,
          osatMats,
          osatHits,
          geos,
          [x, 0.18, z],
        );
      }
    }
    osatGroup.position.set(0, -0.1, 0);
    root.add(osatGroup);
    parts.push({
      id: "comp-osat",
      group: osatGroup,
      restPos: new THREE.Vector3(0, -0.1, 0),
      explodePos: new THREE.Vector3(0, 0.05, 0),
      lineMats: osatMats,
      hitMeshes: osatHits,
    });

    const dieGroup = new THREE.Group();
    const dieMats: THREE.LineBasicMaterial[] = [];
    const dieHits: THREE.Mesh[] = [];
    addWirePart(
      new THREE.BoxGeometry(0.95, 0.18, 0.95),
      "#38BDF8",
      "comp-wafer",
      dieGroup,
      dieMats,
      dieHits,
      geos,
    );
    const contacts = [];
    for (let i = -9; i <= 9; i++) {
      for (const sign of [-1, 1]) {
        contacts.push(
          new THREE.BoxGeometry(0.022, 0.04, 0.18).translate(
            i * 0.046,
            0,
            sign * 0.55,
          ),
        );
        contacts.push(
          new THREE.BoxGeometry(0.18, 0.04, 0.022).translate(
            sign * 0.55,
            0,
            i * 0.046,
          ),
        );
      }
    }
    addWirePart(
      mergeGeometries(contacts),
      "#efab68",
      "comp-wafer",
      dieGroup,
      dieMats,
      dieHits,
      geos,
    );
    for (const x of [-0.24, 0.24]) {
      for (const z of [-0.24, 0.24]) {
        addWirePart(
          new THREE.BoxGeometry(0.24, 0.2, 0.24),
          "#BAE6FD",
          "comp-wafer",
          dieGroup,
          dieMats,
          dieHits,
          geos,
          [x, 0.05, z],
        );
      }
    }
    dieGroup.position.set(0, 0.24, 0);
    root.add(dieGroup);
    parts.push({
      id: "comp-wafer",
      group: dieGroup,
      restPos: new THREE.Vector3(0, 0.24, 0),
      explodePos: new THREE.Vector3(0, 1.2, 0),
      lineMats: dieMats,
      hitMeshes: dieHits,
    });
  } else {
    // Live Procedural 3D Layered Blueprint for ANY unseen custom product!

    const count = Math.max(1, components.length);
    components.forEach((comp, idx) => {
      const grp = new THREE.Group();
      const lMats: THREE.LineBasicMaterial[] = [];
      const hits: THREE.Mesh[] = [];
      for (const { geometry, color } of machineLayer(comp)) {
        addWirePart(geometry, color, comp.id, grp, lMats, hits, geos);
      }

      const norm = count === 1 ? 0 : idx / (count - 1) - 0.5;
      const restY = norm * (count - 1) * 0.45;
      const expY = norm * Math.max(2.45, (count - 1) * 0.7);
      grp.position.set(0, restY, 0);
      root.add(grp);
      parts.push({
        id: comp.id,
        group: grp,
        restPos: new THREE.Vector3(0, restY, 0),
        explodePos: new THREE.Vector3(0, expY, 0),
        lineMats: lMats,
        hitMeshes: hits,
      });
    });
  }

  // Holographic circular emitter rings underneath
  for (const [r, op] of [
    [2.35, 0.42],
    [1.85, 0.24],
    [2.85, 0.16],
  ]) {
    const ringGeo = new THREE.TorusGeometry(r * 0.72, 0.004, 4, 112);
    const ringMat = new THREE.MeshBasicMaterial({
      color: "#38BDF8",
      transparent: true,
      opacity: op,
    });
    geos.push(ringGeo);
    extraMats.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -Math.max(1.85, (parts.length - 1) * 0.35 + 0.55);
    root.add(ring);
  }

  const hitObjects = parts.flatMap((p) => p.hitMeshes);

  return {
    root,
    parts,
    hitObjects,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      parts.forEach((p) => {
        p.lineMats.forEach((m) => m.dispose());
        p.hitMeshes.forEach((h) => (h.material as THREE.Material).dispose());
      });
    },
  };
}

export function renderPart(
  part: PartRig,
  finish: Finish,
  focused: string | null,
) {
  const active = focused === part.id;
  const dim = Boolean(focused && !active);
  const wire = finish === "Wireframe";
  for (const mesh of part.hitMeshes) {
    const surface = mesh.material as THREE.MeshStandardMaterial;
    surface.opacity = dim ? 0.09 : wire ? 0.12 : 1;
    surface.depthWrite = !dim && !wire;
    surface.emissiveIntensity = active ? 0.24 : 0.015;
  }
  for (const line of part.lineMats) {
    line.color.set(active ? "#67ffd7" : "#9ee1ff");
    line.opacity = dim
      ? 0.09
      : active
        ? 0.86
        : wire
          ? 0.72
          : finish === "Studio"
            ? 0
            : 0.32;
    line.visible = line.opacity > 0;
  }
}
