import { useFrame } from "@react-three/fiber";
import { Group, Object3D } from "three";
import { Html } from "@react-three/drei";
import { useEffect, useRef, useState } from "react";
import { registerTarget } from "../../hands/targets.js";

type Sheet = { lines: string[]; note: string };
export function SpatialBoard({
  visible,
  part,
  close,
}: {
  visible: boolean;
  part?: { id: string; component: string };
  close: () => void;
}) {
  const [sheets, set] = useState<Map<string, Sheet>>(() => new Map());
  const key = part ? "part:" + part.id : "room";
  const sheet = sheets.get(key) ?? { lines: [], note: "" };
  const svg = useRef<SVGSVGElement>(null);
  const cursor = useRef([0, 0]);
  function edit(change: (s: Sheet) => Sheet) {
    set((old) =>
      new Map(old).set(key, change(old.get(key) ?? { lines: [], note: "" })),
    );
  }
  function draw(x: number, y: number, start = false) {
    const box = svg.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return;
    cursor.current = [x, y];
    const point =
      Math.round(((x - box.left) * 600) / box.width) +
      "," +
      Math.round(((y - box.top) * 320) / box.height);
    edit((s) => ({
      ...s,
      lines:
        start || !s.lines.length
          ? [...s.lines, "M" + point + "l0.1,0"]
          : [...s.lines.slice(0, -1), s.lines.at(-1) + "L" + point],
    }));
  }
  useEffect(() => {
    if (!visible) return;
    let fresh = true;
    return registerTarget({
      id: "drawing",
      label: "Sketch",
      hit(x, y, el) {
        if (!el || !svg.current?.contains(el)) return false;
        cursor.current = [x, y];
        fresh = true;
        return true;
      },
      move({ dx, dy }) {
        const [x, y] = cursor.current;
        if (fresh) draw(x, y, true);
        fresh = false;
        draw(x + dx, y + dy);
      },
      tap() {
        draw(cursor.current[0], cursor.current[1], true);
      },
    });
  }, [visible, key]);
  if (!visible)
    return (
      <>
        {Array.from(sheets, ([id, s]) =>
          id.startsWith("part:") && (s.lines.length || s.note) ? (
            <Annotation key={id} id={id.slice(5)} sheet={s} />
          ) : null,
        )}
      </>
    );
  return (
    <Html center position={[0, 1.47, 0.4]} zIndexRange={[46, 44]}>
      <section
        className="lab-board workshop-glass"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex gap-2 items-center">
          <strong className="truncate flex-1">
            {part?.component ?? "Workbench"} · Sketch
          </strong>
          <button
            onClick={() => edit((s) => ({ ...s, lines: s.lines.slice(0, -1) }))}
          >
            Undo
          </button>
          <button onClick={close}>Done</button>
        </div>
        <svg
          aria-label="Draw with a pointer or pinch"
          ref={svg}
          viewBox="0 0 600 320"
          preserveAspectRatio="none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            draw(e.clientX, e.clientY, true);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              draw(e.clientX, e.clientY);
          }}
        >
          {sheet.lines.map((d, i) => (
            <path
              key={i}
              d={d}
              fill="none"
              stroke="#79efff"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
        <input
          placeholder="Add a note to this sketch"
          aria-label="Sketch note"
          value={sheet.note}
          onChange={(e) => {
            const note = e.target.value;
            edit((s) => ({ ...s, note }));
          }}
        />
      </section>
    </Html>
  );
}

// Follow the actual hit mesh so a note stays on its part during two-hand transforms.
function Annotation({ id, sheet }: { id: string; sheet: Sheet }) {
  const anchor = useRef<Group>(null);
  const mesh = useRef<Object3D>();
  const [shown, show] = useState(false);
  useFrame(({ scene }) => {
    let node = mesh.current;
    let root = node;
    while (root?.parent) root = root.parent;
    if (!node || root !== scene) {
      node = undefined;
      scene.traverseVisible((o) => {
        if (!node && o.userData.partId === id) node = o;
      });
      mesh.current = node;
    }
    if (node && anchor.current) node.getWorldPosition(anchor.current.position);
    if (shown !== !!node) show(!!node);
  });
  return (
    <group ref={anchor}>
      {shown && (
        <Html
          center
          position={[0, 0.19, 0]}
          zIndexRange={[23, 21]}
          style={{ pointerEvents: "none" }}
        >
          <div className="workshop-glass rounded-xl text-xs text-cyan-100 px-3 py-2 w-32 truncate">
            {sheet.lines.length > 0 && (
              <svg viewBox="0 0 600 320">
                {sheet.lines.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    stroke="#82edff"
                    strokeWidth="9"
                    fill="none"
                  />
                ))}
              </svg>
            )}
            {sheet.note}
          </div>
        </Html>
      )}
    </group>
  );
}
