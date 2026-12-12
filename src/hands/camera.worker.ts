import type { HandLandmarker } from "@mediapipe/tasks-vision";
import type { CameraReply, CameraRequest, Detection } from "./camera";

let tracker: HandLandmarker;
const send = (reply: CameraReply) => self.postMessage(reply);

self.onmessage = async ({ data }: MessageEvent<CameraRequest>) => {
  if (data.type === "init") {
    try {
      // Dynamic import is available to classic workers. The URL points to
      // the installed, Vite-served MediaPipe ES module, never a video frame.
      const vision: typeof import("@mediapipe/tasks-vision") = await import(
        /* @vite-ignore */ data.moduleUrl
      );
      const files = await vision.FilesetResolver.forVisionTasks(data.wasmUrl);
      tracker = await vision.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: data.modelUrl },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.55,
      });
      send({ type: "ready" });
    } catch {
      send({
        type: "error",
        message:
          "Cannot load the hand model. Check the model and WASM URLs and WebGL support.",
      });
    }
    return;
  }

  const { bitmap, time } = data;
  try {
    const result = tracker.detectForVideo(bitmap, time);
    const hands: Detection[] = [];
    result.landmarks.forEach((points, index) => {
      const label = result.handedness[index]?.[0]?.categoryName;
      if (points.length !== 21 || (label !== "Left" && label !== "Right"))
        return;
      // MediaPipe assumes a mirrored selfie. Our bitmap is unmirrored.
      hands.push({
        side: label === "Right" ? "Left" : "Right",
        points,
        aspect: bitmap.width / bitmap.height,
      });
    });
    send({ type: "result", hands });
  } catch {
    send({
      type: "error",
      message: "Hand detection failed. Enable hands again to restart.",
    });
  } finally {
    bitmap.close();
  }
};
