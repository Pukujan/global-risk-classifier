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
const steel = "#7f93a6",
  ink = "#0b1017",
  alloy = "#182230",
  trim = "#080c12",
  ice = "+#78d5e3";

function workshop() {
  const { box, circle, drum, build } = fabrication();

  // Serene curved architectural gallery ceiling ring and matte circular floor lines
  drum(ink, 0, 4.9, 0, 7.6, 0.2, false, 96);
  for (const r of [2.5, 4.1, 5.6]) {
    circle("#1a2634", 0, -1.142, 0, r, 0.006);
  }
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    box("#141d29", 3.9 * Math.sin(a), -1.144, 3.9 * Math.cos(a), 0.012, 0.006, 2.8, a);
  }

  // Single minimal matte-obsidian circular exhibition pedestal beneath the hovering drone
  drum("#090d14", 0, -0.78, 0, 1.56, 0.74, false, 128);
  drum("#111923", 0, -0.39, 0, 1.60, 0.045, false, 128);
  drum("#0d131c", 0, -0.358, 0, 1.44, 0.022, false, 128);
  circle(ice, 0, -0.356, 0, 1.46, 0.004);
  circle("#243344", 0, -0.37, 0, 1.60, 0.004);
  for (const r of [0.55, 0.98]) {
    circle("#1e2936", 0, -0.345, 0, r, 0.003);
  }

  const room = build();
  room.traverse((m) => {
    if (m instanceof T.Mesh && m.material instanceof T.MeshStandardMaterial) {
      m.material.envMapIntensity = 0.22;
      m.material.roughness = 0.56;
      m.castShadow = m.receiveShadow = true;
    }
  });
  return room;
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
  const { scene, gl } = useThree();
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
        <primitive object={room} />
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -1.15, 0]}
          receiveShadow
        >
          <planeGeometry args={[20, 20]} />
          <meshStandardMaterial
            color="#080c12"
            metalness={0.22}
            roughness={0.86}
            envMapIntensity={0}
          />
        </mesh>
        <hemisphereLight args={["#dbeeff", "#0b111a", 0.72]} />
        <directionalLight
          position={[-4, 6, 3]}
          color="#eef7ff"
          intensity={1.35}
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
          position={[4, 3, -3]}
          color="#78d5e3"
          intensity={1.4}
        />
        <pointLight
          position={[0, 1.35, 0]}
          color="#78d5e3"
          intensity={style === "Metal" ? 1.4 : 4.2}
          distance={4.2}
        />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.34, 0]}>
          <planeGeometry args={[3.2, 3.2]} />
          <shaderMaterial
            transparent
            blending={T.AdditiveBlending}
            depthWrite={false}
            vertexShader="varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}"
            fragmentShader="varying vec2 u;void main(){float r=length(u-.5);gl_FragColor=vec4(.47,.84,.89,.42*exp(-16.*r*r)+.3*exp(-110.*abs(r-.22)));}"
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
