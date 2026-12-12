/// <reference types="vite/client" />
import visionModule from "@mediapipe/tasks-vision?url";

export type Detection = {
  side: "Left" | "Right";
  points: { x: number; y: number; z: number }[];
  aspect?: number;
};

export type CameraRequest =
  | { type: "init"; moduleUrl: string; wasmUrl: string; modelUrl: string }
  | { type: "frame"; bitmap: ImageBitmap; time: number };

export type CameraReply =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "result"; hands: Detection[] };

const wasm =
  import.meta.env.VITE_HAND_WASM_URL ||
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm";
const model =
  import.meta.env.VITE_HAND_MODEL_URL ||
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

/** Call from a deliberate user action. Abort the supplied signal to stop. */
export async function startCamera(
  signal: AbortSignal,
  onFrame: (hands: Detection[]) => void,
  onError: (message: string) => void,
): Promise<void> {
  signal.throwIfAborted();
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
    throw new Error("Use HTTPS or localhost to enable camera access.");
  }
  if (!window.Worker || !window.OffscreenCanvas || !window.createImageBitmap) {
    throw new Error(
      "Hand tracking needs a desktop browser with OffscreenCanvas and worker support.",
    );
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  let stream: MediaStream | undefined;
  let worker: Worker | undefined;
  let raf = 0;
  let timeout = 0;
  let stopped = false;
  let pending = false;
  let lastTime = -Infinity;
  let lastFrame = -1;

  return new Promise<void>((resolve, reject) => {
    let ready = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      signal.removeEventListener("abort", abort);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hidden);
      cancelAnimationFrame(raf);
      window.clearTimeout(timeout);
      worker?.terminate();
      stream?.getTracks().forEach((track) => track.stop());
      video.pause();
      video.srcObject = null;
    };
    const abort = () => {
      stop();
      reject(signal.reason);
    };
    const fail = (message: string) => {
      if (stopped) return;
      stop();
      if (ready) onError(message);
      else reject(new Error(message));
    };
    const hidden = () =>
      fail(
        "Camera stopped when you left this tab. Enable hands again to resume.",
      );
    const visibility = () => {
      if (document.hidden) hidden();
    };
    const watchdog = (ms: number, message: string) => {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => fail(message), ms);
    };
    const tick = (time: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      // Never queue a second capture behind a slow inference.
      if (
        pending ||
        time - lastTime < 1000 / 30 ||
        video.readyState < 2 ||
        video.currentTime === lastFrame
      )
        return;
      pending = true;
      lastTime = time;
      lastFrame = video.currentTime;
      void createImageBitmap(video)
        .then((bitmap) => {
          if (stopped) {
            bitmap.close();
            return;
          }
          const request: CameraRequest = { type: "frame", bitmap, time };
          worker!.postMessage(request, [bitmap]);
        })
        .catch(() =>
          fail("The camera frame could not be read. Restart hand tracking."),
        );
    };

    signal.addEventListener("abort", abort, { once: true });
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hidden);
    if (document.hidden) return hidden();

    async function open() {
      const camera = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
      });
      // Camera permission prompts cannot be aborted. Release late grants too.
      if (stopped) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = camera;
      camera
        .getVideoTracks()[0]
        ?.addEventListener("ended", () =>
          fail("Camera disconnected. Reconnect it and enable hands again."),
        );
      video.srcObject = camera;
      watchdog(
        45000,
        "Hand model startup timed out. Check your connection or local assets.",
      );
      await video.play();
      if (stopped) return;
      // MediaPipe 0.10.17 calls importScripts to load its WASM glue, so the
      // worker must be classic even when the app runs under Vite dev.
      worker = new Worker(new URL("./camera.worker.ts", import.meta.url));
      worker.onerror = () =>
        fail(
          "Hand tracking worker failed. Check browser support and asset access.",
        );
      worker.onmessage = ({ data }: MessageEvent<CameraReply>) => {
        if (stopped) return;
        if (data.type === "error") return fail(data.message);
        watchdog(
          5000,
          "Camera frames stopped. Enable hands again to reconnect.",
        );
        if (data.type === "ready") {
          ready = true;
          raf = requestAnimationFrame(tick);
          resolve();
        } else {
          pending = false;
          onFrame(data.hands);
        }
      };
      const request: CameraRequest = {
        type: "init",
        moduleUrl: new URL(visionModule, document.baseURI).href,
        modelUrl: new URL(model, document.baseURI).href,
        wasmUrl: new URL(wasm, document.baseURI).href.replace(/\/$/, ""),
      };
      worker.postMessage(request);
    }
    void open().catch((error) => {
      fail(
        error?.name === "NotAllowedError"
          ? "Camera permission denied. Allow camera access in your browser and try again."
          : "Could not start the camera. Check that it is connected and available.",
      );
    });
  });
}
