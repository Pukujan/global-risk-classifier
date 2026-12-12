import { afterEach, describe, expect, it, vi } from "vitest";
import { startCamera } from "../src/hands/camera.js";

function device() {
  const abort = new AbortController();
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const getUserMedia = vi.fn(async () => stream);
  const video = {
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    srcObject: null,
  };
  const doc = Object.assign(new EventTarget(), {
    baseURI: "http://localhost/",
    hidden: false,
    createElement: () => video,
  });
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: null as null | ((event: { data: { type: "ready" } }) => void),
  };
  class WorkerStub {
    constructor() {
      return worker;
    }
  }
  vi.stubGlobal("Worker", WorkerStub);
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), {
      Worker: WorkerStub,
      isSecureContext: true,
      createImageBitmap: vi.fn(),
      OffscreenCanvas: class {},
      setTimeout,
      clearTimeout,
    }),
  );
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  return { abort, track, getUserMedia, stream, doc, video, worker };
}
afterEach(() => vi.unstubAllGlobals());

describe("Hand camera lifecycle", () => {
  it("releases a camera granted after cancellation", async () => {
    const { abort, track, video } = device();
    const ready = startCamera(abort.signal, vi.fn(), vi.fn());
    abort.abort();
    await expect(ready).rejects.toMatchObject({ name: "AbortError" });
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(video.play).not.toHaveBeenCalled();
  });
  it("requests video only and releases the worker and device on tab hide", async () => {
    const { abort, doc, worker, track, getUserMedia, video } = device();
    const fail = vi.fn();
    const ready = startCamera(abort.signal, vi.fn(), fail);
    await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalled());
    worker.onmessage?.({ data: { type: "ready" } });
    await ready;
    expect(getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ audio: false }),
    );
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(fail).toHaveBeenCalledOnce();
  });
  it("does not start a worker after camera denial", async () => {
    const { abort, worker, getUserMedia } = device();
    getUserMedia.mockRejectedValueOnce(
      new DOMException("Denied", "NotAllowedError"),
    );
    await expect(startCamera(abort.signal, vi.fn(), vi.fn())).rejects.toThrow(
      /permission denied/,
    );
    expect(worker.postMessage).not.toHaveBeenCalled();
  });
});
