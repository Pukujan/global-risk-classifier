import { useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { registerTarget } from "../../hands/targets.js";
import { benchHeight, moveProjection } from "../../hands/projection.js";
import { LabCamera, Terminals } from "./LabEquipment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildBlueprintModel, lightStudio, renderPart } from "./machinery.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";

export type WorkshopStyle = "Projection" | "Metal" | "Wireframe";
const tau = Math.PI * 2;
const V = T.Vector3;

// Bake fixed machinery and room fixtures into one draw per material.
function fabrication() {
  const batches = new Map<string, T.BufferGeometry[]>();
  function add(
    g: T.BufferGeometry,
    color: string,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color)!.push(g.index ? g.toNonIndexed() : g);
  }
  function box(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    tilt = 0,
    bevel = 0,
  ) {
    add(
      bevel
        ? new RoundedBoxGeometry(w, h, d, 2, bevel)
        : new T.BoxGeometry(w, h, d),
      c,
      x,
      y,
      z,
      0,
      yaw,
      tilt,
    );
  }
  function drum(
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    front = false,
    n = 64,
  ) {
    add(
      new T.CylinderGeometry(r, r, h, n),
      c,
      x,
      y,
      z,
      front ? Math.PI / 2 : 0,
    );
  }
  function circle(
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    t: number,
    front = false,
  ) {
    add(new T.TorusGeometry(r, t, 6, 96), c, x, y, z, front ? 0 : Math.PI / 2);
  }
  function cable(c: string, r: number, points: number[][]) {
    add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((p) => new V(...p))),
        36,
        r,
        8,
      ),
      c,
    );
  }
  function build() {
    const root = new T.Group();
    for (const [key, geos] of batches) {
      const geo = mergeGeometries(geos);
      const material = key.startsWith("+")
        ? new T.MeshBasicMaterial({ color: key.slice(1), toneMapped: false })
        : new T.MeshStandardMaterial({
            color: key,
            metalness: 0.71,
            roughness: 0.35,
          });
      root.add(new T.Mesh(geo, material));
    }
    return root;
  }
  return { box, drum, circle, add, cable, build };
}
function dispose(root: T.Object3D) {
  root.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.LineSegments) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
}
const steel = "#8299a7",
  ink = "#111a23",
  alloy = "#334451",
  trim = "#0a1017",
  ice = "+#84edff",
  lamp = "+#e0f7ff",
  amber = "+#ffac61";

function workshop() {
  const { box, circle, drum, build } = fabrication();

  box(ink, 0, 5.4, 0, 24, 0.2, 24);
  for (let x = -10; x <= 10; x += 2) {
    box(trim, x, -1.144, 0, 0.018, 0.01, 22);
    box(trim, 0, -1.144, x, 22, 0.01, 0.018);
    box(trim, x, 5, 0, 0.18, 0.65, 22);
    box(alloy, x, 4.72, 0, 0.24, 0.06, 22);
    for (const z of [-5, 0, 5]) box(lamp, x, 4.68, z, 0.045, 0.025, 3.8);
  }
  // Panoramic window bays and steel transoms.
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) * tau) / 16;
    function bay(
      c: string,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
    ) {
      box(
        c,
        x * Math.cos(a) + z * Math.sin(a),
        y,
        z * Math.cos(a) - x * Math.sin(a),
        w,
        h,
        d,
        a,
      );
    }
    bay(trim, 0, 1.7, -8, 0.19, 6.2, 0.38);
    bay(alloy, 0, 1.7, -7.8, 0.085, 6.2, 0.04);
    for (const y of [-0.25, 3.83, 4.62]) {
      bay(ink, 1.56, y, -7.98, 3.2, 0.16, 0.34);
      bay(steel, 1.56, y + 0.09, -7.85, 3.2, 0.025, 0.09);
    }
    bay(trim, 1.56, -0.74, -8, 3.2, 0.92, 0.38);
    bay(trim, 1.56, 4.28, -8, 3.2, 0.8, 0.38);
    bay(lamp, 1.56, 3.72, -7.84, 2.84, 0.035, 0.06);
    bay(ink, 1.56, 0.47, -7.97, 3.2, 0.04, 0.09);
    if (i % 2) bay(amber, 0, 2.7, -7.765, 0.028, 0.84, 0.015);
  }
  // Service benches with tool drawers, equipment racks and recessed strip lighting.
  for (const s of [-1, 1]) {
    for (const side of [-1, 1]) {
      const x = 4.35 * s,
        z = side * 4.2;
      box(ink, x, 1.25, z, 2.65, 4.94, 0.95);
      box(trim, x, 1.65, z - side * 0.49, 2.42, 2.05, 0.05);
      for (let k = 0; k < 26; k++)
        box(alloy, x, 0.7 + 0.074 * k, z - side * 0.525, 2.34, 0.014, 0.025);
      box(steel, x, 2.78, z - side * 0.78, 2.64, 0.09, 0.64);
      box(amber, x, 2.714, z - side * 0.92, 2.27, 0.034, 0.09);
      box(ink, x, -0.36, z - side * 0.88, 2.86, 1.58, 1.25);
      box(steel, x, 0.465, z - side * 0.88, 2.9, 0.085, 1.34, 0, 0, 0.027);
      for (let k = -1; k <= 1; k++) {
        for (let j = 0; j < 5; j++) {
          box(
            alloy,
            x + k * 0.91,
            0.2 - j * 0.276,
            z - side * 1.514,
            0.89,
            0.26,
            0.05,
            0,
            0,
            0.014,
          );
          box(
            trim,
            x + k * 0.91,
            0.286 - j * 0.276,
            z - side * 1.55,
            0.66,
            0.04,
            0.04,
          );
        }
        box(
          ink,
          x + k * 0.78,
          0.87,
          z - side * 0.87,
          0.7,
          0.72,
          0.6,
          0,
          0,
          0.026,
        );
        for (let j = 0; j < 6; j++)
          box(
            trim,
            x + k * 0.78,
            0.65 + j * 0.084,
            z - side * 1.18,
            0.61,
            0.045,
            0.02,
          );
        box(
          k === 1 ? amber : ice,
          x + k * 0.78 + 0.18,
          1.07,
          z - side * 1.2,
          0.16,
          0.018,
          0.01,
        );
      }
      if (s < 0) {
        box(trim, x, 1.73, z - side * 0.7, 2.18, 1.14, 0.16, 0, 0, 0.045);
        box("+#0f2a38", x, 1.73, z - side * 0.79, 2.07, 1.02, 0.022);
        for (let k = 0; k < 42; k++) {
          const h = 0.17 + 0.1 * Math.sin(k * 0.29) + 0.03 * Math.sin(k * 1.5);
          box(
            "+#45889e",
            x - 0.93 + k * 0.045,
            1.47 + h * 0.5,
            z - side * 0.81,
            0.012,
            h,
            0.012,
          );
          box(
            ice,
            x - 0.93 + k * 0.045,
            1.97 + 0.065 * Math.cos(k * 0.48),
            z - side * 0.81,
            0.02,
            0.009,
            0.01,
          );
        }
      } else
        for (let k = 0; k < 11; k++) {
          const h = 0.21 + 0.42 * Math.abs(Math.sin(k * 3.46));
          box(
            steel,
            x - 1.01 + 0.2 * k,
            2.32 - h / 2,
            z - side * 0.57,
            0.041,
            h,
            0.06,
          );
          box(
            k % 4 === 0 ? amber : ink,
            x - 1.01 + 0.2 * k,
            2.33,
            z - side * 0.59,
            0.076,
            0.135,
            0.07,
          );
        }
    }
    for (let j = 0; j < 5; j++) {
      box(alloy, s * 6, 1.2, -2 + j, 0.8, 4.6, 0.95);
      box(trim, s * 5.55, 1.2, -2 + j, 0.11, 4.26, 0.84);
      for (let k = 0; k < 14; k++) {
        box(ink, s * 5.48, -0.6 + 0.274 * k, -2 + j, 0.055, 0.23, 0.79);
        box(
          k % 5 ? ice : amber,
          s * 5.44,
          -0.6 + 0.274 * k,
          -2.25 + j,
          0.02,
          0.013,
          0.1,
        );
      }
    }
  }
  // Turntable, machined rim, radial graduations, and emitter aperture.
  drum(ink, 0, -0.71, 0, 1.21, 1);
  for (const [y, r, h, c] of [
    [-0.35, 2.12, 0.32, trim],
    [-0.2, 2.13, 0.06, steel],
    [-0.15, 2.07, 0.05, ink],
    [-0.115, 2.06, 0.014, ice],
    [-0.065, 2.1, 0.08, alloy],
    [-0.018, 2.06, 0.02, ink],
    [0, 1.65, 0.038, trim],
    [0.027, 1.41, 0.024, alloy],
    [0.045, 1.29, 0.018, ink],
    [0.06, 0.77, 0.03, trim],
  ] as const)
    drum(c, 0, y, 0, r, h, false, 128);
  for (const r of [0.49, 0.66, 0.78, 1.28, 1.44, 1.58, 1.93, 2.035])
    circle(
      r === 0.78 || r === 1.44 ? ice : steel,
      0,
      r < 1 ? 0.079 : r < 1.4 ? 0.054 : 0.022,
      0,
      r,
      0.006,
    );
  for (let i = 0; i < 180; i++) {
    const a = (tau * i) / 180;
    box(
      i % 5 ? alloy : ice,
      1.81 * Math.sin(a),
      0.007,
      1.81 * Math.cos(a),
      0.009,
      0.014,
      i % 5 ? 0.055 : 0.16,
      a,
    );
    if (i % 9 === 0) {
      drum(
        steel,
        1.988 * Math.sin(a),
        0.01,
        1.988 * Math.cos(a),
        0.032,
        0.022,
        false,
        8,
      );
      drum(
        trim,
        1.988 * Math.sin(a),
        0.024,
        1.988 * Math.cos(a),
        0.016,
        0.008,
        false,
        6,
      );
    }
  }
  const room = build();
  room.traverse((m) => {
    if (m instanceof T.Mesh && m.material instanceof T.MeshStandardMaterial) {
      m.material.envMapIntensity = 0.27;
      m.material.roughness = 0.46;
      m.castShadow = m.receiveShadow = true;
    }
  });
  return room;
}

// Cylindrical distant skyline. Separate depths give parallax as the user orbits.
function Skyline() {
  const city = useMemo(() => {
    const { box, build } = fabrication();
    let seed = 112;
    function rnd() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    for (let i = 0; i < 184; i++) {
      const a = i * 2.39996,
        r = 18 + rnd() * 17,
        w = 0.8 + rnd() * 2.5,
        h = 4 + rnd() * 4 + (rnd() > 0.88 ? 2.8 : 0);
      const x = Math.sin(a) * r,
        z = Math.cos(a) * r;
      box(r > 26 ? "+#283b4f" : "+#102030", x, h / 2 - 8, z, w, h, w, a);
      for (let j = 0; j < 27; j++) {
        const offset = ((Math.floor(rnd() * 6) - 2.5) * w) / 7;
        box(
          j % 4 ? "+#698a9c" : "+#eaa877",
          x - Math.sin(a) * (w / 2 + 0.02) + offset * Math.cos(a),
          h - 8 - 0.25 - Math.floor(rnd() * 17) * 0.26,
          z - Math.cos(a) * (w / 2 + 0.02) - offset * Math.sin(a),
          0.088,
          0.042,
          0.035,
          a,
        );
      }
    }
    return build();
  }, []);
  useEffect(() => () => dispose(city), [city]);
  return (
    <>
      <mesh>
        <sphereGeometry args={[55, 48, 32]} />
        <shaderMaterial
          side={T.BackSide}
          depthWrite={false}
          vertexShader={`varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec3 v;void main(){
          vec3 d=normalize(v);
          float band=exp(-abs(d.y+.06)*11.);
          float sunset=pow(max(0.,dot(d,normalize(vec3(-.54,-.06,-1.)))),18.);
          vec3 sky=mix(vec3(.024,.055,.11),vec3(.25,.455,.62),band);
          gl_FragColor=vec4(mix(sky,vec3(.93,.49,.31),sunset*band*.88),1.);
        }`}
        />
      </mesh>
      <primitive object={city} />
    </>
  );
}

function arm() {
  const { box, drum, circle, cable, build } = fabrication();
  const enamel = "#d3dfdf";
  const points = [
    [-0.44, 0.57],
    [-0.93, 1.85],
    [0.53, 2.28],
    [1.03, 1.7],
  ];
  drum(ink, -0.44, 0.075, 0, 0.52, 0.15);
  drum(enamel, -0.44, 0.199, 0, 0.45, 0.1);
  drum(ink, -0.44, 0.296, 0, 0.405, 0.11);
  circle(ice, -0.44, 0.27, 0, 0.408, 0.012);
  for (let i = 0; i < 12; i++)
    drum(
      steel,
      -0.44 + 0.475 * Math.sin((i * tau) / 12),
      0.16,
      0.475 * Math.cos((i * tau) / 12),
      0.024,
      0.04,
      false,
      6,
    );
  points.forEach(([x, y], i) => {
    const r = [0.332, 0.292, 0.218, 0.161][i];
    const prev = points[i - 1];
    if (prev) {
      const dx = x - prev[0],
        dy = y - prev[1],
        l = Math.hypot(dx, dy),
        a = Math.atan2(dy, dx);
      const w = [0, 0.42, 0.34, 0.22][i];
      for (const s of [-1, 1]) {
        box(
          enamel,
          x - dx / 2,
          y - dy / 2,
          s * 0.132,
          l,
          w,
          0.167,
          0,
          a,
          0.066,
        );
        box(
          ink,
          x - dx / 2,
          y - dy / 2,
          s * 0.217,
          l * 0.63,
          w * 0.42,
          0.035,
          0,
          a,
          0.014,
        );
        box(
          ice,
          x - dx / 2,
          y - dy / 2,
          s * 0.236,
          l * 0.45,
          0.015,
          0.009,
          0,
          a,
        );
      }
      box(alloy, x - dx * 0.5, y - dy * 0.5, 0, l, w * 0.68, 0.16, 0, a, 0.034);
    }
    drum(ink, x, y, 0, r, 0.516, true);
    for (const s of [-1, 1]) {
      drum(enamel, x, y, s * 0.26, r * 0.95, 0.077, true);
      drum(alloy, x, y, s * 0.31, r * 0.76, 0.049, true);
      circle(ice, x, y, s * 0.339, r * 0.645, 0.01, true);
      drum(ink, x, y, s * 0.343, r * 0.5, 0.046, true);
      drum(steel, x, y, s * 0.37, r * 0.27, 0.02, true, 12);
      for (let k = 0; k < 10; k++)
        drum(
          steel,
          x + r * 0.84 * Math.cos((k * tau) / 10),
          y + r * 0.84 * Math.sin((k * tau) / 10),
          s * 0.303,
          0.014,
          0.018,
          true,
          6,
        );
    }
  });
  for (const s of [-1, 1]) {
    cable(ink, 0.038, [
      [-0.63, 0.26, s * 0.16],
      [-1.12, 1.07, s * 0.18],
      [-1.23, 2.05, s * 0.15],
      [-0.64, 2.31, s * 0.12],
      [0.34, 2.57, s * 0.09],
      [0.87, 2.23, s * 0.06],
    ]);
    box(
      steel,
      1.03 + s * 0.139,
      1.25,
      0,
      0.075,
      0.32,
      0.145,
      0,
      s * 0.22,
      0.017,
    );
    box(ink, 1.03 + s * 0.11, 1.09, 0, 0.078, 0.16, 0.12, 0, -s * 0.45, 0.015);
  }
  drum(ink, 1.03, 1.49, 0, 0.133, 0.216);
  drum(enamel, 1.03, 1.414, 0, 0.169, 0.073);
  box(alloy, 1.03, 1.35, 0, 0.44, 0.095, 0.18, 0, 0, 0.023);
  return build();
}

function ProjectedObject({
  chain,
  style,
  exploded,
  onHandExplode,
  select,
  selected,
  still,
}: {
  chain: SupplyChainAnalysis;
  style: WorkshopStyle;
  exploded: boolean;
  onHandExplode: (value: boolean) => void;
  select: (id: string | null) => void;
  selected: string | null;
  still: boolean;
}) {
  const robot = /\b(robot(ic)? arm|industrial manipulator)\b/i.test(
    chain.productCategory,
  );
  const model = useMemo(
    () => buildBlueprintModel(chain.modelPreset, chain.components),
    [chain],
  );
  const assembled = useMemo(() => (robot ? arm() : null), [robot]);
  const [built, finish] = useState(still || exploded);
  const elapsed = useRef(0);
  const body = assembled && !exploded && built ? assembled : model.root;
  const group = useRef<T.Group>(null);
  const projection = useRef<T.ShaderMaterial | null>(null);
  const pivot = useRef<T.Group>(null);
  const { gl, camera } = useThree();
  // A pinch can outlive a change from assembled geometry to individual parts.
  // Keep its target stable and resolve hits against the current geometry.
  const current = useRef({ body, select, selected, exploded, onHandExplode });
  current.current = { body, select, selected, exploded, onHandExplode };
  useEffect(() => {
    const root = pivot.current;
    if (!root) return;
    const canvas = gl.domElement;
    const ray = new T.Raycaster();
    const pointer = new T.Vector2();
    let hitPart: string | null = null;
    let spread = 1;
    let lastMove = 0;
    const home = () => {
      root.position.set(0, benchHeight, 0);
      root.quaternion.identity();
      root.scale.setScalar(1);
      spread = 1;
      hitPart = null;
    };
    home();
    return registerTarget({
      id: "projection",
      label: chain.productCategory,
      hit(x, y, element) {
        if (element !== canvas) return false;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        pointer.set(
          (2 * (x - rect.left)) / rect.width - 1,
          1 - (2 * (y - rect.top)) / rect.height,
        );
        ray.setFromCamera(pointer, camera);
        const hit =
          current.current.body === assembled
            ? ray
                .intersectObject(assembled, true)
                .find((i) => i.object instanceof T.Mesh)
            : ray.intersectObjects(model.hitObjects, false)[0];
        if (!hit) return false;
        hitPart = hit.object.userData.partId ?? null;
        return true;
      },
      getPart: () => hitPart,
      tap() {
        const view = current.current;
        view.select(
          view.body === assembled
            ? "open"
            : hitPart === view.selected
              ? null
              : hitPart,
        );
      },
      move(delta) {
        moveProjection(root, camera, canvas.getBoundingClientRect(), delta);
        const now = performance.now();
        if (delta.hands === 1 || now - lastMove > 240) spread = 1;
        lastMove = now;
        if (delta.hands !== 2) return;
        // Trigger only on sustained stretch or compression, not pinch jitter.
        spread = T.MathUtils.clamp(spread * delta.scale, 0.8, 1.25);
        const view = current.current;
        if (
          (!view.exploded && spread >= 1.25) ||
          (view.exploded && spread <= 0.8)
        ) {
          view.onHandExplode(!view.exploded);
          spread = 1;
        }
      },
      reset() {
        home();
        current.current.onHandExplode(false);
        current.current.select(null);
      },
    });
  }, [camera, gl, chain, assembled, model]);
  useEffect(() => () => model.dispose(), [model]);
  useEffect(
    () => () => {
      if (assembled) dispose(assembled);
    },
    [assembled],
  );
  useEffect(() => {
    const overlays: T.LineSegments[] = [];
    const surfaces = new Map<T.Mesh, T.Mesh["material"]>();
    const glow = new T.ShaderMaterial({
      uniforms: { sweep: { value: -1 } },
      transparent: true,
      depthWrite: true,
      side: T.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      vertexShader: `varying vec3 n;varying vec3 v;varying float h;void main(){
       vec4 p=modelViewMatrix*vec4(position,1.);v=-p.xyz;n=normalMatrix*normal;
       h=(modelMatrix*vec4(position,1.)).y;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `uniform float sweep;varying vec3 n;varying vec3 v;varying float h;void main(){
        float edge=pow(1.-abs(dot(normalize(n),normalize(v))),2.);
        float scan=.5+.5*sin(410.*h);
        float key=max(0.,dot(normalize(n),normalize(vec3(-.5,.8,.4))));
        vec3 c=mix(vec3(.012,.19,.29),vec3(.04,.73,.93),key*.59+edge*.9);
        gl_FragColor=vec4(c+vec3(.22,.24,.22)*edge+.047*scan+vec3(.3,.65,.7)*exp(-42.*abs(h-sweep)),.84+.15*edge);
      }`,
    });
    const line = new T.LineBasicMaterial({
      color: "#94f4ff",
      transparent: true,
      opacity: style === "Wireframe" ? 0.65 : 0.54,
      depthWrite: false,
      toneMapped: false,
    });
    const meshes: T.Mesh[] = [];
    body.traverse((o) => {
      if (o instanceof T.Mesh) meshes.push(o);
    });
    for (const m of meshes) {
      if (style === "Metal" || m.material instanceof T.MeshBasicMaterial)
        continue;
      surfaces.set(m, m.material);
      m.material = glow;
      const outline = new T.LineSegments(
        new T.EdgesGeometry(m.geometry, style === "Wireframe" ? 5 : 22),
        line,
      );
      outline.renderOrder = 3;
      outline.raycast = () => {};
      m.add(outline);
      overlays.push(outline);
    }
    if (style === "Wireframe") {
      glow.colorWrite = false;
      glow.depthWrite = false;
    }
    projection.current = glow;
    return () => {
      projection.current = null;
      for (const o of overlays) {
        o.removeFromParent();
        o.geometry.dispose();
      }
      for (const [mesh, original] of surfaces) mesh.material = original;
      line.dispose();
      glow.dispose();
    };
  }, [body, style]);
  useFrame(({ clock }, dt) => {
    if (projection.current && !still)
      projection.current.uniforms.sweep.value =
        ((clock.elapsedTime * 0.72) % 5) - 1;
    const active = body === model.root;
    if (group.current)
      group.current.position.y = T.MathUtils.damp(
        group.current.position.y,
        active ? 0 : 0.18 - benchHeight,
        9,
        still ? 1 : dt,
      );
    if (!active) return;
    if (!built) {
      elapsed.current += dt;
      if (still || exploded || elapsed.current >= 2.6) finish(true);
    }
    for (const [index, part] of model.parts.entries()) {
      if (!built && !still && !exploded) {
        const delay = (1.85 * index) / Math.max(1, model.parts.length - 1);
        const progress = T.MathUtils.smoothstep(
          elapsed.current - delay,
          0,
          0.75,
        );
        part.group.visible = progress > 0;
        part.group.position.lerpVectors(
          part.explodePos,
          part.restPos,
          progress,
        );
        part.group.position.y += (1 - progress) * 0.55;
      } else {
        part.group.visible = true;
        part.group.position.lerp(
          exploded ? part.explodePos : part.restPos,
          still ? 1 : 1 - Math.exp(-8 * dt),
        );
      }
      if (style === "Metal") renderPart(part, "Studio", selected);
      else
        for (const mat of part.lineMats) {
          mat.visible = selected === part.id;
          mat.color.set("#ffbb6c");
          mat.opacity = 1;
        }
    }
  });
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return;
    e.stopPropagation();
    const id = e.intersections.find((i) => i.object.userData.partId)?.object
      .userData.partId;
    select(body === assembled ? "open" : id === selected ? null : id);
  };
  return (
    <group ref={pivot} position={[0, benchHeight, 0]}>
      <group
        ref={group}
        position={[0, body === assembled ? 0.18 - benchHeight : 0, 0]}
      >
        <primitive
          object={body}
          rotation-x={body === assembled ? 0 : 0.19}
          rotation-y={-0.32}
          scale={
            body === assembled ? 1 : chain.modelPreset === "ebike" ? 0.56 : 0.78
          }
          onClick={click}
        />
      </group>
    </group>
  );
}

export function WorkshopScene({
  motion,
  navigation,
  terminals,
  chain,
  style,
  exploded,
  onHandExplode,
  select,
  selected,
  still,
}: {
  navigation: React.ComponentProps<typeof LabCamera>;
  terminals: React.ComponentProps<typeof Terminals>;
  motion?: React.MutableRefObject<import("./useGyroscope.js").GyroState>;
  chain: SupplyChainAnalysis | null;
  style: WorkshopStyle;
  exploded: boolean;
  onHandExplode: (value: boolean) => void;
  select: (id: string | null) => void;
  selected: string | null;
  still: boolean;
}) {
  const { scene, gl, camera, size } = useThree();
  const room = useMemo(workshop, []);
  const stage = useRef<T.Group>(null);
  useFrame((_, dt) => {
    const g = stage.current;
    if (!g) return;
    const tilt = motion?.current;
    g.rotation.y = T.MathUtils.damp(
      g.rotation.y,
      -(tilt?.x ?? 0) * 0.32,
      9,
      dt,
    );
    g.rotation.x = T.MathUtils.damp(g.rotation.x, (tilt?.y ?? 0) * 0.13, 9, dt);
  });
  useEffect(() => () => dispose(room), [room]);
  useEffect(() => lightStudio(scene, gl), [scene, gl]);

  return (
    <>
      <group ref={stage}>
        <Terminals {...terminals} />
        <Skyline />
        <primitive object={room} />
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -1.15, 0]}
          receiveShadow
        >
          <planeGeometry args={[20, 20]} />
          <meshStandardMaterial
            color="#111a25"
            metalness={0.24}
            roughness={0.83}
            envMapIntensity={0}
          />
        </mesh>
        <hemisphereLight args={["#d2e6ff", "#1b2834", 0.62]} />
        <directionalLight
          position={[-5, 6, 1]}
          color="#fff1df"
          intensity={1.22}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-normalBias={0.014}
          shadow-camera-left={-8}
          shadow-camera-right={8}
          shadow-camera-top={8}
          shadow-camera-bottom={-8}
        />
        <directionalLight
          position={[3, 3, -4]}
          color="#79daff"
          intensity={1.3}
        />
        <pointLight
          position={[0, 1.12, 0]}
          color="#10dfff"
          intensity={style === "Metal" ? 1 : 5}
          distance={3.9}
        />
        {[-1, 1].map((s) => (
          <pointLight
            key={s}
            color="#ff9d56"
            position={[4.3 * s, 2.45, -3.28]}
            distance={3.4}
            intensity={5}
          />
        ))}
        {style === "Projection" && chain?.components.length ? (
          <mesh position={[0, 1.42, 0]}>
            <cylinderGeometry args={[1.52, 0.82, 2.64, 64, 1, true]} />
            <shaderMaterial
              transparent
              side={T.DoubleSide}
              blending={T.AdditiveBlending}
              depthWrite={false}
              vertexShader="varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
              fragmentShader="varying vec2 u;void main(){float ray=pow(max(0.,sin(u.x*314.16)),12.);gl_FragColor=vec4(.07,.69,1.,(.075+.052*ray)*pow(1.-u.y,3.));}"
            />
          </mesh>
        ) : null}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.093, 0]}>
          <planeGeometry args={[3.7, 3.7]} />
          <shaderMaterial
            transparent
            blending={T.AdditiveBlending}
            depthWrite={false}
            vertexShader="varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
            fragmentShader="varying vec2 u;void main(){float r=length(u-.5);gl_FragColor=vec4(.04,.74,1.,.58*exp(-14.*r*r)+.42*exp(-100.*abs(r-.211)));}"
          />
        </mesh>
        {chain?.components.length ? (
          <ProjectedObject
            key={JSON.stringify(chain.components.map((c) => c.id))}
            {...{
              chain,
              style,
              exploded,
              onHandExplode,
              select,
              selected,
              still,
            }}
          />
        ) : null}
      </group>
      <LabCamera {...navigation} />
    </>
  );
}
