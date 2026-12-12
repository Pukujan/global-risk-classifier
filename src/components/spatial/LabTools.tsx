import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { alternatives } from "./labActions.js";
import type { VRLiveDashboardData as Data } from "./VRStationDashboards.js";

export async function requestLab(body: object, signal: AbortSignal) {
  const response = await fetch("/api/workshop/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || "Workshop unavailable");
  return json;
}
type Ask = { ask: (q: string) => void; busy: boolean };
export function ScanProduct({ ask, busy }: Ask) {
  const video = useRef<HTMLVideoElement>(null);
  const [frame, setFrame] = useState("");
  const [error, report] = useState("");
  const [ready, setReady] = useState(false);
  const [take, retake] = useState(0);
  const [product, setProduct] = useState("");
  const task = useRef<AbortController>();
  const scan = useMutation({
    mutationFn: ({ image, signal }: { image: string; signal: AbortSignal }) =>
      requestLab({ image }, signal),
    gcTime: 0,
  });
  useEffect(() => {
    if (frame) return;
    let disposed = false,
      stream: MediaStream | undefined;
    const stop = () => {
      disposed = true;
      stream?.getTracks().forEach((t) => t.stop());
      task.current?.abort();
    };
    const pause = () => {
      if (document.hidden) {
        stop();
        setReady(false);
        report("Camera paused.");
      }
    };
    document.addEventListener("visibilitychange", pause);
    async function start() {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 960 } },
          audio: false,
        });
        stream = s;
        if (disposed || !video.current) {
          stop();
          return;
        }
        video.current.srcObject = s;
        await video.current.play();
        if (!disposed) setReady(true);
      } catch {
        if (!disposed) {
          report(
            "Camera unavailable. Check site permissions or enter the product below.",
          );
          stop();
        }
      }
    }
    void start();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", pause);
    };
  }, [frame, take]);
  useEffect(() => () => task.current?.abort(), []);
  function capture() {
    const v = video.current;
    if (!v?.videoWidth) return;
    const c = document.createElement("canvas");
    const scale = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight));
    c.width = v.videoWidth * scale;
    c.height = v.videoHeight * scale;
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    setFrame(c.toDataURL("image/jpeg", 0.82));
    setReady(false);
  }
  async function identify() {
    const controller = (task.current = new AbortController());
    report("");
    try {
      const result = await scan.mutateAsync({
        image: frame,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (result.product) setProduct(result.product);
      else report("No confident match. Retake or enter a name.");
    } catch (e) {
      if (!controller.signal.aborted) report((e as Error).message);
    } finally {
      scan.reset();
    }
  }
  return (
    <>
      <p>
        Center one object. Only Identify sends the still to the vision model.
      </p>
      {frame ? (
        <img src={frame} alt="Frame for review" />
      ) : (
        <video ref={video} muted playsInline hidden={!!error} />
      )}
      <div className="flex gap-2">
        {frame ? (
          <button disabled={scan.isPending} onClick={identify}>
            {scan.isPending ? "Identifying…" : "Identify"}
          </button>
        ) : (
          <button disabled={!ready} onClick={capture}>
            Freeze frame
          </button>
        )}
        {(frame || error) && (
          <button
            onClick={() => {
              task.current?.abort();
              scan.reset();
              setFrame("");
              setProduct("");
              report("");
              retake((x) => x + 1);
            }}
          >
            Retake
          </button>
        )}
      </div>
      {error && <p role="status">{error}</p>}
      <label>
        Confirm product
        <input
          value={product}
          maxLength={100}
          onChange={(e) => setProduct(e.target.value)}
        />
      </label>
      <button
        disabled={!product.trim() || busy || scan.isPending}
        onClick={() =>
          ask(
            "Research " +
              product.trim() +
              " and identify its components, sources and uncertainties. Distinguish likely parts from verified specifications.",
          )
        }
      >
        Research components
      </button>
    </>
  );
}
function metric(base: number, next: number, unit: string) {
  if (!Number.isFinite(base) || !Number.isFinite(next)) return "Unavailable";
  const diff = +(next - base).toFixed(2);
  return (diff > 0 ? "+" : "") + diff + " " + unit;
}
export function Scenario({
  data,
  selected,
  ask,
  busy,
}: { data: Data; selected: string | null } & Ask) {
  const parts = data.supplyChain?.components ?? [];
  const [changes, set] = useState<Record<string, boolean> | null>(null);
  if (!parts.length)
    return (
      <p>Research a product with sourcing alternatives to compare scenarios.</p>
    );
  const changed = parts.filter((p) => changes?.[p.id]);
  return (
    <>
      <p>
        {data.productName} ·{" "}
        {changes ? changed.length + " changes in B" : "Current sourcing"}
      </p>
      {!changes ? (
        <button onClick={() => set({})}>Duplicate as scenario B</button>
      ) : (
        <>
          <p>
            A follows your current workspace. Switch suppliers in B to compare
            estimated changes per part. Nothing is applied to A.
          </p>
          {[...parts]
            .sort(
              (a, b) => Number(b.id === selected) - Number(a.id === selected),
            )
            .map((p) => {
              const { base, next } = alternatives(p, data.hubOverrides[p.id]);
              const active = !!changes[p.id];
              const dest = active ? next : base;
              return (
                <button
                  key={p.id}
                  className="text-left"
                  aria-pressed={active}
                  disabled={!next.id || next.id === base.id}
                  onClick={() => set({ ...changes, [p.id]: !active })}
                >
                  <strong>{p.component}</strong>
                  <br />A · {base.name} → B · {dest.name}
                  <p>
                    {active
                      ? metric(base.days, next.days, "days") +
                        " · " +
                        metric(base.tariff, next.tariff, "tariff points")
                      : "Try " + (next.name || "unavailable")}
                  </p>
                </button>
              );
            })}
          <button
            disabled={!changed.length || busy}
            onClick={() =>
              ask(
                "Compare this hypothetical sourcing scenario against current sourcing without changing the baseline: " +
                  changed
                    .map(
                      (p) =>
                        p.component +
                        " from " +
                        alternatives(p, data.hubOverrides[p.id]).next.name,
                    )
                    .join(", "),
              )
            }
          >
            Research tradeoffs
          </button>
          <button onClick={() => set(null)}>Discard B</button>
        </>
      )}
    </>
  );
}
