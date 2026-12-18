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

const lensGlass = "#194966";
const reservoir = "#2c4050";
const clarityTank = "#e2edf8";

export function dronePartVerticalRank(label: string): number {
  const s = label.toLowerCase();
  if (/airframe|chassis|fuselage|canopy|\bframe\b/i.test(s) && !/\b(nozzle|atomizer|pump)\b/i.test(s)) return 2;
  if (/propeller|rotor|brushless|propulsion|motor/i.test(s)) return 3;
  if (/flight controller|avionics|pcb|circuit|battery|power|sensor|gimbal|camera|lidar/i.test(s)) return 1;
  if (/spray|nozzle|tank|hopper|boom|atomizer|skid|landing/i.test(s)) return 0;
  return 1;
}

// Illustrative surface detail only. Batch repeated features by alloy so bolts,
// fins and contacts don't each require an extra pair of draw calls.
export function machineLayer(
  part: Pick<ComponentOriginItem, "shape" | "component" | "family" | "solids">,
  options?: { isDroneAssembly?: boolean; hasSeparatePropulsion?: boolean; clarityPalette?: boolean },
) {
  const clarity = Boolean(options?.clarityPalette);
  const steel = clarity ? "#94a3b8" : "#7f93a6",
    dark = clarity ? "#2b52b0" : "#18202b",
    graphite = clarity ? "#1e3a8a" : "#0f151d",
    propBlade = clarity ? "#334155" : graphite,
    tankShell = clarity ? clarityTank : reservoir,
    boomRod = clarity ? "#c8a35a" : graphite,
    copper = "#c47d44";
  type Point = [number, number, number];
  const quarterTurn = Math.PI / 2;
  const sides = [-1, 1];
  const brass = "#c8a35a";
  const rubber = "#0b0f14";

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
    if (g.index) g.dispose();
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
      new RoundedBoxGeometry(w, h, d, 1, Math.min(0.035, w / 4, h / 4, d / 4)),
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

  // A turned annulus with a real bore and bevels on both lips. Local axis is Y.
  function collar(outer: number, inner: number, height: number, segments = 40) {
    const b = Math.min(0.012, height / 4, (outer - inner) / 4);
    const h = height / 2;
    const profile = [
      [outer - b, -h],
      [outer, b - h],
      [outer, h - b],
      [outer - b, h],
      [inner + b, h],
      [inner, h - b],
      [inner, b - h],
      [inner + b, -h],
      [outer - b, -h],
    ];
    return new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      segments,
    );
  }

  function rod(a: Point, b: Point, r: number, color: string) {
    const start = new THREE.Vector3(...a);
    const delta = new THREE.Vector3(...b).sub(start);
    const mid = start.addScaledVector(delta, 0.5);
    const tube = new THREE.CylinderGeometry(r, r, delta.length(), 12);
    tube.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()),
    );
    place(tube, color, mid.x, mid.y, mid.z);
  }

  function pipe(points: Point[], r: number, color: string) {
    const bend = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    place(new THREE.TubeGeometry(bend, 24, r, 8), color);
  }

  function studs(x: number, y: number, z: number, n: number, pitch: number, r: number) {
    radial(n, pitch, (dx, dz) => {
      disk(r * 1.38, r * 0.4, graphite, y, x + dx, z + dz, 12);
      disk(r, r, steel, y + r * 0.5, x + dx, z + dz, 6);
    });
  }

  // Front-facing turned parts share a Z axis, including the gimbal and gauge.
  function face(r: number, depth: number, color: string, x: number, y: number, z: number, n = 40) {
    place(new THREE.CylinderGeometry(r, r, depth, n).rotateX(quarterTurn), color, x, y, z);
  }

  function objective(y: number, z: number, scale: number) {
    const lip = collar(0.36, 0.278, 0.15).rotateX(quarterTurn);
    place(lip.scale(scale, scale, scale), graphite, 0, y, z);
    place(
      collar(0.336, 0.313, 0.014).rotateX(quarterTurn).scale(scale, scale, scale),
      steel,
      0,
      y,
      z + 0.075 * scale,
    );
    face(0.28 * scale, 0.025 * scale, rubber, 0, y, z);
    face(0.227 * scale, 0.012 * scale, dark, 0, y, z + 0.018 * scale);
    face(0.151 * scale, 0.012 * scale, graphite, 0, y, z + 0.026 * scale);
    face(0.104 * scale, 0.009 * scale, rubber, 0, y, z + 0.035 * scale, 12);
    place(
      new THREE.SphereGeometry(1, 40, 16).scale(0.241 * scale, 0.241 * scale, 0.056 * scale),
      lensGlass,
      0,
      y,
      z + 0.013 * scale,
    );
  }

  function airframe() {
    // Sculpted single-piece swept cobalt-blue X-frame unibody with beveled arms, motor rings & center bay
    const armTips: [number, number][] = [
      [-0.86, -0.86],
      [0.86, -0.86],
      [0.86, 0.86],
      [-0.86, 0.86],
    ];
    const contour = new THREE.Shape();
    contour.moveTo(-0.24, -0.36);
    contour.lineTo(-0.78, -0.94);
    contour.lineTo(-0.94, -0.78);
    contour.lineTo(-0.36, -0.24);
    contour.lineTo(-0.36, 0.24);
    contour.lineTo(-0.94, 0.78);
    contour.lineTo(-0.78, 0.94);
    contour.lineTo(-0.24, 0.36);
    contour.lineTo(0.24, 0.36);
    contour.lineTo(0.78, 0.94);
    contour.lineTo(0.94, 0.78);
    contour.lineTo(0.36, 0.24);
    contour.lineTo(0.36, -0.24);
    contour.lineTo(0.94, -0.78);
    contour.lineTo(0.78, -0.94);
    contour.lineTo(0.24, -0.36);
    contour.closePath();

    const frameBody = new THREE.ExtrudeGeometry(contour, {
      depth: 0.085,
      bevelEnabled: true,
      bevelSize: 0.022,
      bevelThickness: 0.018,
      bevelSegments: 2,
    });
    place(frameBody.rotateX(-quarterTurn), dark, 0, -0.025);

    // Sculpted top canopy bridge & recessed central avionics hatch
    slab(0.48, 0.048, 0.56, graphite, 0, 0.075);
    slab(0.34, 0.032, 0.4, steel, 0, 0.105);
    studs(0, 0.125, 0, 4, 0.16, 0.014);
    for (const s of sides) {
      for (let i = -2; i <= 2; i++) slab(0.036, 0.016, 0.018, steel, s * 0.13, 0.122, i * 0.055);
    }

    // 4 brushed circular motor-mount collars & cooling pockets at arm tips
    for (const [x, z] of armTips) {
      place(collar(0.145, 0.092, 0.075, 28), dark, x, 0.032, z);
      place(collar(0.115, 0.076, 0.028, 24), steel, x, 0.078, z);
      disk(0.075, 0.025, graphite, 0.035, x, z, 20);
      if (!options?.hasSeparatePropulsion) {
        const hand = Math.sign(x * z) || 1;
        disk(0.095, 0.068, copper, 0.11, x, z, 24);
        disk(0.104, 0.022, steel, 0.148, x, z, 24);
        for (const theta of [0, Math.PI]) {
          place(blade(hand), propBlade, x, 0.175, z, theta + hand * 0.54);
        }
        disk(0.042, 0.026, graphite, 0.19, x, z, 16);
      }
    }
  }

  // Loft the blade from elliptical sections. Sweep, chord, camber and pitch all
  // vary along the span, with opposite handedness on adjacent motors.
  function blade(hand: number) {
    const foil = new THREE.SphereGeometry(1, 16, 18);
    const p = foil.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) + 1) / 2;
      const chord = p.getX(i) * (0.042 + 0.038 * t);
      const camber = 0.008 * (1 - p.getX(i) ** 2) + 0.01 * p.getZ(i);
      const pitch = hand * (0.54 - 0.34 * t);
      p.setXYZ(
        i,
        0.025 + 0.56 * t,
        camber * Math.cos(pitch) - chord * Math.sin(pitch),
        chord * Math.cos(pitch) + camber * Math.sin(pitch) + hand * 0.055 * t ** 2,
      );
    }
    foil.computeVertexNormals();
    return foil;
  }

  function propulsion() {
    // 4 brushed silver/copper brushless outrunner motors + long swept propellers aligned cleanly over arm tips
    if (!options?.hasSeparatePropulsion) {
      slab(0.46, 0.055, 0.46, graphite, 0, -0.02);
    }
    for (const sx of sides) {
      for (const sz of sides) {
        const x = sx * 0.86;
        const z = sz * 0.86;
        const hand = sx * sz;
        if (!options?.hasSeparatePropulsion) {
          rod([sx * 0.18, -0.01, sz * 0.18], [x, 0.01, z], 0.032, graphite);
        }
        disk(0.114, 0.034, graphite, 0.008, x, z, 28);
        disk(0.096, 0.078, copper, 0.058, x, z, 24);
        radial(12, 0.099, (dx, dz, a) => slab(0.022, 0.072, 0.018, steel, x + dx, 0.058, z + dz, a));
        disk(0.108, 0.026, steel, 0.1, x, z, 24);
        studs(x, 0.114, z, 6, 0.078, 0.01);
        disk(0.056, 0.038, steel, 0.125, x, z, 16);
        for (const theta of [0, Math.PI]) {
          place(blade(hand), propBlade, x, 0.15, z, theta + hand * 0.54);
        }
        disk(0.044, 0.028, graphite, 0.168, x, z, 16);
        place(new THREE.CylinderGeometry(0.012, 0.042, 0.062, 20), steel, x, 0.204, z);
      }
    }
  }

  function droneFlightController() {
    // Precision compact central avionics PCB stack with processor IC, SMD caps & downward pin header row
    const pcbBase = clarity ? "#1e293b" : dark;
    slab(0.84, 0.048, 0.84, pcbBase, 0, 0);
    slab(0.76, 0.018, 0.76, graphite, 0, 0.03);
    // Central microcontroller package + silver lead pads
    slab(0.32, 0.038, 0.32, "#0f172a", 0, 0.054);
    slab(0.22, 0.018, 0.22, steel, 0, 0.078);
    // Gold standoff pads at 4 corners
    for (const sx of sides) {
      for (const sz of sides) {
        disk(0.028, 0.082, brass, 0.02, sx * 0.34, sz * 0.34, 12);
      }
    }
    for (const s of sides) {
      for (let i = -4; i <= 4; i++) {
        slab(0.08, 0.014, 0.016, brass, s * 0.24, 0.048, i * 0.042);
        slab(0.016, 0.014, 0.08, brass, i * 0.042, 0.048, s * 0.24);
      }
      for (let i = -1; i <= 1; i++) {
        slab(0.08, 0.046, 0.07, steel, s * 0.34, 0.058, i * 0.14);
      }
    }
    // Downward male header pin row matching carrier socket
    for (let i = -3; i <= 3; i++) {
      disk(0.012, 0.095, brass, -0.068, i * 0.058, 0.32, 8);
    }
  }

  function spraySystem() {
    // Sculpted frosted translucent spray tank with liquid graduation marks & warm brass horizontal spray boom
    place(
      new RoundedBoxGeometry(0.68, 0.34, 0.52, 4, 0.08),
      tankShell,
      0,
      0.06,
      0,
    );
    // Threaded filler neck collar + neutral slate tank cap
    place(collar(0.145, 0.1, 0.048, 28), tankShell, 0, 0.245, 0);
    disk(0.125, 0.046, clarity ? "#94a3b8" : steel, 0.28, 0, 0, 28);
    // Front graduation volume tick marks
    for (let i = -2; i <= 1; i++) {
      slab(0.11, 0.012, 0.016, clarity ? "#64748b" : steel, 0.02, 0.03 + i * 0.062, 0.262);
    }
    slab(0.014, 0.22, 0.016, clarity ? "#64748b" : steel, -0.06, 0.02, 0.262);

    // Compact pump feed stem + warm brushed-brass horizontal spray boom & 4 nozzles
    disk(0.052, 0.12, brass, -0.16, 0, 0.02, 16);
    slab(0.14, 0.085, 0.11, brass, 0, -0.25, 0.02);
    rod([-1.24, -0.26, 0.02], [1.24, -0.26, 0.02], 0.024, brass);
    for (const sx of sides) {
      for (const x of [sx * 0.58, sx * 1.12]) {
        slab(0.06, 0.075, 0.06, graphite, x, -0.26, 0.02);
        disk(0.028, 0.072, brass, -0.325, x, 0.02, 14);
        place(new THREE.CylinderGeometry(0.016, 0.046, 0.052, 16), brass, x, -0.375, 0.02);
        disk(0.022, 0.022, copper, -0.408, x, 0.02, 12);
      }
    }
  }

  function optics() {
    slab(1.115, 0.099, 0.862, dark, 0, -0.413, -0.185);
    slab(0.688, 0.161, 0.684, steel, 0, -0.314, -0.185);
    for (const x of [-0.447, 0.447])
      for (const z of [-0.485, 0.115]) {
        disk(0.064, 0.024, graphite, -0.357, x, z, 16);
        disk(0.043, 0.042, steel, -0.334, x, z, 6);
      }
    slab(0.73, 0.665, 0.54, graphite, 0, 0.048, -0.484);
    for (let i = 0; i < 7; i++) slab(0.827, 0.747, 0.033, dark, 0, 0.048, -0.718 + i * 0.068);
    face(0.361, 0.106, steel, 0, 0.048, -0.194);
    face(0.332, 0.089, copper, 0, 0.048, -0.104);
    face(0.306, 0.72, dark, 0, 0.048, 0.289);
    for (const z of [0.018, 0.384, 0.471, 0.54]) face(0.331, 0.031, steel, 0, 0.048, z);
    face(0.353, 0.254, graphite, 0, 0.048, 0.206);
    radial(44, 0.354, (x, y, a) => slab(0.028, 0.035, 0.221, dark, x, y + 0.048, 0.206, 0, [0, 0, -a]));
    face(0.378, 0.101, steel, 0, 0.048, 0.617);
    objective(0.048, 0.718, 1);
    radial(8, 0.344, (x, y) => face(0.013, 0.015, steel, x, y + 0.048, 0.795, 6));
  }

  function manifold() {
    slab(1.613, 0.135, 0.817, graphite, 0, -0.317);
    slab(1.473, 0.391, 0.714, steel, 0, -0.089);
    slab(1.398, 0.057, 0.657, dark, 0, 0.129);
    for (const s of sides) {
      const x = s * 0.394;
      disk(0.212, 0.044, steel, 0.171, x, -0.049, 12);
      disk(0.16, 0.225, graphite, 0.296, x, -0.049, 32);
      for (let i = 0; i < 6; i++) disk(0.168, 0.017, copper, 0.217 + i * 0.031, x, -0.049, 32);
      disk(0.184, 0.04, dark, 0.411, x, -0.049, 32);
      disk(0.094, 0.064, steel, 0.456, x, -0.049, 6);
      disk(0.047, 0.027, graphite, 0.488, x, -0.049, 12);
      place(collar(0.193, 0.086, 0.198).rotateZ(quarterTurn), dark, s * 0.828, -0.085);
      place(collar(0.133, 0.086, 0.109).rotateZ(quarterTurn), brass, s * 0.969, -0.085);
      radial(6, 0.159, (dy, dz) =>
        rod([s * 0.92, dy - 0.085, dz], [s * 0.952, dy - 0.085, dz], 0.018, steel),
      );
      for (const px of [s * 0.655, s * 0.127]) disk(0.055, 0.071, brass, 0.182, px, 0.213, 6);
      pipe(
        [
          [s * 0.655, 0.19, 0.213],
          [s * 0.655, 0.346, 0.213],
          [s * 0.557, 0.394, 0.213],
          [s * 0.217, 0.394, 0.213],
          [s * 0.127, 0.346, 0.213],
          [s * 0.127, 0.19, 0.213],
        ],
        0.021,
        copper,
      );
    }
    for (const x of [-0.47, 0, 0.47]) {
      face(0.19, 0.052, dark, x, -0.09, 0.372);
      place(collar(0.171, 0.079, 0.068, 32).rotateX(quarterTurn), steel, x, -0.09, 0.419);
      place(collar(0.093, 0.065, 0.085, 24).rotateX(quarterTurn), copper, x, -0.09, 0.434);
      radial(6, 0.134, (dx, dy) => face(0.018, 0.024, graphite, x + dx, dy - 0.09, 0.459, 6));
    }
  }

  function actuator() {
    const cx = -0.563;
    disk(0.497, 0.447, dark, 0, cx);
    radial(24, 0.492, (x, z, a) => slab(0.051, 0.343, 0.047, graphite, cx + x, 0, z, a));
    for (const s of sides) {
      disk(0.543, 0.073, steel, s * 0.224, cx);
      disk(0.42, 0.063, graphite, s * 0.276, cx);
      disk(0.319, 0.079, dark, s * 0.329, cx);
      place(collar(0.285, 0.208, 0.042), copper, cx, s * 0.372);
      disk(0.154, 0.059, steel, s * 0.384, cx, 0, 12);
      disk(0.09, 0.034, graphite, s * 0.41, cx, 0, 8);
    }
    studs(cx, 0.265, 0, 12, 0.481, 0.032);
    slab(0.408, 0.305, 0.704, graphite, 0.022, 0);
    for (const s of sides) {
      const z = s * 0.274;
      for (const y of [-0.156, 0.156]) {
        slab(0.471, 0.084, 0.207, steel, 0.153, y, z);
        disk(0.111, 0.092, steel, y, 0.346, z, 24);
      }
      disk(0.106, 0.247, copper, 0, 0.346, z, 24);
      disk(0.066, 0.447, dark, 0, 0.346, z, 12);
      disk(0.036, 0.465, steel, 0, 0.346, z, 6);
      slab(0.557, 0.181, 0.129, dark, 0.589, 0, s * 0.332, -s * 0.231);
      slab(0.452, 0.231, 0.142, steel, 1.002, 0, s * 0.362);
      disk(0.053, 0.26, graphite, 0, 0.849, s * 0.371, 12);
      disk(0.031, 0.276, copper, 0, 0.849, s * 0.371, 6);
      slab(0.292, 0.199, 0.089, rubber, 1.073, 0, s * 0.261);
      for (let i = 0; i < 6; i++) slab(0.024, 0.184, 0.045, dark, 0.957 + i * 0.046, 0, s * 0.213);
    }
  }

  function finBed(width: number, depth: number, top: number, height: number, n: number) {
    slab(width, 0.067, depth, steel, 0, top - 0.033);
    for (let i = 0; i < n; i++)
      slab(0.039, height, depth - 0.026, steel, width * ((i + 0.5) / n - 0.5), top - height / 2 - 0.054);
  }

  function powerModule() {
    finBed(1.946, 1.072, -0.083, 0.237, 23);
    slab(1.837, 0.151, 0.973, graphite, 0, -0.018);
    slab(1.735, 0.061, 0.871, dark, 0, 0.078);
    for (const s of sides) {
      const z = s * 0.215;
      slab(1.512, 0.039, 0.116, copper, 0, 0.123, z);
      for (let i = -2; i <= 2; i++) {
        const x = i * 0.239;
        disk(0.11, 0.242, graphite, 0.239, x, z, 24);
        disk(0.113, 0.024, steel, 0.352, x, z, 24);
        disk(0.092, 0.016, dark, 0.369, x, z, 24);
        disk(0.046, 0.024, copper, 0.385, x, z, 12);
      }
      for (const x of [-0.741, 0.741]) {
        disk(0.098, 0.102, copper, 0.173, x, z, 12);
        disk(0.072, 0.067, steel, 0.25, x, z, 6);
        disk(0.041, 0.074, brass, 0.303, x, z, 12);
        rod([x, 0.316, z], [x * 0.757, 0.401, z], 0.019, copper);
      }
      slab(1.153, 0.024, 0.052, copper, 0, 0.401, z);
      const x = s * 0.531;
      face(0.112, 0.119, dark, x, -0.009, 0.533, 6);
      face(0.09, 0.101, rubber, x, -0.009, 0.636, 24);
      face(0.103, 0.076, steel, x, -0.009, 0.693, 8);
      place(collar(0.078, 0.046, 0.068, 24).rotateX(quarterTurn), graphite, x, -0.009, 0.761);
    }
  }

  function thermalWell() {
    finBed(1.695, 1.033, -0.143, 0.178, 19);
    slab(1.526, 0.063, 0.95, graphite, 0, -0.121);
    slab(1.755, 0.215, 1.115, steel, 0, 0.003);
    slab(1.525, 0.032, 0.902, dark, 0, 0.112);
    // Counterbored lips sit above a dark backing, leaving the wells visibly open.
    for (let i = -4; i <= 4; i++)
      for (let j = -2; j <= 2; j++) {
        const x = i * 0.162,
          z = j * 0.165;
        place(collar(0.071, 0.051, 0.039, 16), steel, x, 0.144, z);
        disk(0.051, 0.009, graphite, 0.13, x, z, 16);
      }
    for (const x of [-0.802, 0.802]) {
      for (const z of [-0.489, 0.489]) disk(0.039, 0.036, dark, 0.119, x, z, 6);
      rod([x - 0.073, 0.147, -0.544], [x + 0.073, 0.147, -0.544], 0.079, copper);
      slab(0.094, 0.21, 0.074, graphite, x, 0.024, 0.57);
    }
    rod([-0.805, 0.147, -0.544], [0.805, 0.147, -0.544], 0.049, graphite);
    rod([-0.824, 0.069, 0.603], [0.824, 0.069, 0.603], 0.033, steel);
    slab(0.318, 0.107, 0.093, copper, 0, 0.071, 0.607);
    // The lid folds back about the hinge so the complete well grid stays visible.
    const tilt = 0.428;
    slab(1.709, 0.106, 0.732, dark, 0, 0.298, -0.875, 0, [tilt, 0, 0]);
    slab(1.528, 0.043, 0.574, steel, 0, 0.36, -0.847, 0, [tilt, 0, 0]);
    slab(1.401, 0.023, 0.46, graphite, 0, 0.386, -0.835, 0, [tilt, 0, 0]);
  }

  const label = part.component.replace(/[-_]+/g, " ");
  const sparse = (part.solids?.length ?? 0) < 4;
  const custom = !part.family || part.family === "custom";
  const isDroneFrame = /drone|uav|quadcopter|hexacopter|airframe|fuselage|\bx frame\b/i.test(label);
  const isDroneRotors =
    /propeller|lift rotor|rotor array|brushless (?:quad ?rotor )?(?:propulsion|motor)|quad ?rotor propulsion/i.test(
      label,
    );
  const isSpraySystem = /spray|nozzle|liquid tank|hopper|atomizer/i.test(label);
  const simpleLink = /linkage|arm segment|connecting rod/i.test(label);
  const name = part.family && part.family !== "custom" ? part.family : label.toLowerCase();
  // Specific payloads take precedence over the aircraft name and generic AI families.
  const families: [RegExp, () => void][] = [
    [/lidar|camera|optic|lens|laser|radar|gimbal|\bsensors?\b/i, optics],
    [/valve|manifold|hydraulic|injector|regulator/i, manifold],
    [/robot|actuator|servo|joint|gripper|arm assembly/i, actuator],
    [/solar|photovoltaic|inverter|converter|rectifier|power module|battery pack/i, powerModule],
    [/cycler|sequencer|centrifuge|bioreactor|cnc|spindle|chamber/i, thermalWell],
  ];
  const buildFamily = (sparse || custom) && families.find(([pattern]) => pattern.test(label))?.[1];

  const isDroneAssembly = Boolean(options?.isDroneAssembly);
  const isFlightController = /flight controller|avionics|autopilot/i.test(label);

  if ((sparse || isDroneAssembly) && isDroneRotors) propulsion();
  else if ((sparse || isDroneAssembly) && isDroneFrame && !/\b(nozzle|atomizer|pump assembly)\b/i.test(label)) airframe();
  else if ((sparse || isDroneAssembly) && isSpraySystem) spraySystem();
  else if ((sparse || isDroneAssembly) && isFlightController) droneFlightController();
  else if (buildFamily) buildFamily();
  else if (
    custom &&
    part.solids?.length &&
    !(sparse && (simpleLink || /motor|pump|drum|gear|transmission|engine block|diesel engine/i.test(label)))
  ) {
    // Keep the supplied proportions and local rotation. Machine small surface
    // details in the solid's own coordinate system before placing it.
    const colors = { steel, graphite, copper, blue: dark };
    for (const solid of part.solids) {
      const [w, h, d] = solid.size;
      const color = colors[solid.finish];
      const trim = color === steel ? graphite : steel;
      const mount = (g: THREE.BufferGeometry, finish: string) =>
        place(g, finish, ...solid.center, 0, solid.rot);
      if (solid.form === "box") {
        slab(w, h, d, color, ...solid.center, 0, solid.rot);
        const r = Math.min(0.026, w / 14, d / 14, h / 4);
        mount(new RoundedBoxGeometry(w * 0.84, r, d * 0.82, 1, r / 4).translate(0, h / 2, 0), trim);
        for (const sx of sides)
          for (const sz of sides)
            mount(
              new THREE.CylinderGeometry(r, r, r, 6).translate(
                sx * w * 0.36,
                h / 2 + r * 0.75,
                sz * d * 0.35,
              ),
              color,
            );
        continue;
      }
      const g =
        solid.form === "sphere"
          ? new THREE.SphereGeometry(0.5, 24, 16)
          : solid.form === "cone"
            ? new THREE.ConeGeometry(0.5, 1, 24)
            : solid.form === "ring"
              ? new THREE.TorusGeometry(0.4, 0.1, 10, 48).rotateX(quarterTurn).scale(1, 5, 1)
              : new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
      mount(g.scale(w, h, d), color);
      if (solid.form === "cylinder") {
        for (const s of sides)
          mount(
            collar(0.513, 0.394, 0.074)
              .translate(0, s * 0.476, 0)
              .scale(w, h, d),
            trim,
          );
        radial(8, 0.452, (x, z) =>
          mount(
            new THREE.CylinderGeometry(0.023, 0.023, 0.056, 6).translate(x, 0.513, z).scale(w, h, d),
            color,
          ),
        );
      } else {
        const cone = solid.form === "cone";
        mount(
          collar(0.506, cone ? 0.442 : 0.48, 0.081)
            .translate(0, cone ? -0.452 : 0, 0)
            .scale(w, h, d),
          trim,
        );
      }
    }
  } else if (simpleLink) {
    for (const sign of [-1, 1]) {
      slab(1.56, 0.125, 0.39, steel, 0, 0.099 * sign);
      slab(1.16, 0.04, 0.19, graphite, 0, 0.166 * sign);
      slab(0.85, 0.02, 0.044, copper, 0, 0.19 * sign);
      const x = 0.81 * sign;
      disk(0.312, 0.35, dark, 0, x);
      disk(0.26, 0.387, steel, 0, x);
      disk(0.194, 0.41, graphite, 0, x);
      disk(0.118, 0.454, steel, 0, x, 0, 12);
      radial(10, 0.224, (dx, dz) => disk(0.018, 0.408, dark, 0, x + dx, dz, 6));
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

  const bounds = new THREE.Box3();
  const layers = Array.from(batches, ([color, items]) => {
    const geometry = mergeGeometries(items);
    items.forEach((item) => item.dispose());
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox!);
    return { color, geometry };
  });
  // Fit all materials as one assembly, including rotated, model-supplied solids.
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = Math.min(1, 2.6 / size.x, 1.1 / size.y, 2.6 / size.z);
  if (scale !== 1 || center.lengthSq() > 1e-12) {
    const fit = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .setPosition(center.multiplyScalar(-scale));
    for (const { geometry } of layers) geometry.applyMatrix4(fit);
  }
  return layers;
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
  const edges = new THREE.EdgesGeometry(geo, 16);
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
  const isTranslucent = color === reservoir || color === clarityTank || color === lensGlass;
  const hitMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: color,
    emissiveIntensity: color === clarityTank ? 0.06 : 0.03,
    metalness: isTranslucent ? 0.06 : 0.72,
    roughness: color === lensGlass ? 0.085 : color === clarityTank ? 0.16 : 0.3,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  hitMat.userData.shellOpacity =
    color === reservoir ? 0.68 : color === clarityTank ? 0.44 : color === lensGlass ? 0.39 : 1;
  const hit = new THREE.Mesh(geo, hitMat);
  if (hitMat.userData.shellOpacity < 1) hit.renderOrder = 1;
  hit.position.set(pos[0], pos[1], pos[2]);
  hit.rotation.set(rot[0], rot[1], rot[2]);
  hit.userData.partId = partId;
  hitMeshes.push(hit);
  parent.add(hit);
}

export function buildBlueprintModel(
  preset: "ebike" | "semiconductor" | "procedural",
  components: ComponentOriginItem[],
  options?: { clarityPalette?: boolean },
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
  let emitterY = -1.85;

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
    const isDroneAssembly = components.some((c) =>
      /drone|uav|quadcopter|hexacopter|spray boom|flight controller|brushless propulsion|liquid spray/i.test(
        c.component,
      ),
    );
    const hasSeparatePropulsion =
      isDroneAssembly &&
      components.some((c) =>
        /propeller|lift rotor|rotor array|brushless (?:quad ?rotor )?(?:propulsion|motor)|quad ?rotor propulsion/i.test(
          c.component.replace(/[-_]+/g, " "),
        ),
      );
    const orderedEntries = components.map((comp, idx) => ({
      comp,
      idx,
      rank: isDroneAssembly ? dronePartVerticalRank(comp.component) : idx,
    }));
    if (isDroneAssembly) {
      orderedEntries.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx));
    }

    const halfHeights: number[] = [];
    for (const { comp } of orderedEntries) {
      const grp = new THREE.Group();
      const lMats: THREE.LineBasicMaterial[] = [];
      const hits: THREE.Mesh[] = [];
      const layers = machineLayer(comp, {
        isDroneAssembly,
        hasSeparatePropulsion,
        clarityPalette: options?.clarityPalette,
      });
      halfHeights.push(
        Math.max(...layers.map(({ geometry }) => geometry.boundingBox!.max.y)),
      );
      for (const { geometry, color } of layers) {
        addWirePart(geometry, color, comp.id, grp, lMats, hits, geos);
      }
      root.add(grp);
      parts.push({
        id: comp.id,
        group: grp,
        restPos: new THREE.Vector3(),
        explodePos: new THREE.Vector3(),
        lineMats: lMats,
        hitMeshes: hits,
      });
    }

    // Preserve the minimum pitch of thin layers. Taller neighbors need enough
    // clearance for their actual geometry, including skids, masts and glands.
    const pitch = Math.max(0.75, 2.45 / Math.max(1, parts.length - 1));
    for (let i = 1; i < parts.length; i++) {
      const span = halfHeights[i - 1] + halfHeights[i];
      parts[i].restPos.y = parts[i - 1].restPos.y + Math.max(0.32, span - 0.14);
      parts[i].explodePos.y =
        parts[i - 1].explodePos.y + Math.max(pitch, span + 0.16);
    }
    const last = parts.at(-1);
    if (last) {
      const offset = (halfHeights.at(-1)! - halfHeights[0]) / 2;
      const restCenter = last.restPos.y / 2 + offset;
      const explodedCenter = last.explodePos.y / 2 + offset;
      for (const part of parts) {
        part.restPos.y -= restCenter;
        part.explodePos.y -= explodedCenter;
        part.group.position.copy(part.restPos);
      }
      emitterY = Math.min(emitterY, -explodedCenter - halfHeights[0] - 0.14);
    }
  }

  // Holographic circular emitter rings underneath
  for (const [r, op] of [
    [2.35, 0.42],
    [1.85, 0.24],
    [2.85, 0.16],
  ]) {
    const ringGeo = new THREE.TorusGeometry(r * 0.72, 0.004, 4, 112);
    const ringMat = new THREE.MeshBasicMaterial({
      color: options?.clarityPalette ? "#15368A" : "#38BDF8",
      transparent: true,
      opacity: options?.clarityPalette ? op * 0.48 : op,
    });
    geos.push(ringGeo);
    extraMats.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = emitterY;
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
  lineHex = "#78D5E3",
  clarity = false,
) {
  const active = focused === part.id;
  const dim = Boolean(focused && !active);
  const wire = finish === "Wireframe";
  for (const mesh of part.hitMeshes) {
    const surface = mesh.material as THREE.MeshStandardMaterial;
    surface.opacity = dim ? 0.09 : wire ? 0.12 : surface.userData.shellOpacity;
    surface.depthWrite = surface.opacity === 1;
    surface.emissiveIntensity = active ? 0.24 : 0.015;
  }
  for (const line of part.lineMats) {
    line.color.set(lineHex);
    line.opacity = dim
      ? 0.09
      : active
        ? 0.85
        : wire
          ? 0.78
          : finish === "Studio"
            ? clarity
              ? 0.22
              : 0
            : clarity
              ? 0.54
              : 0.36;
    line.visible = line.opacity > 0;
  }
}
