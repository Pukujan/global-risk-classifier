import { useEffect, useRef, useState } from "react";

export interface GyroState {
  /** Normalized horizontal tilt (-1..1, right positive) */
  x: number;
  /** Normalized vertical tilt (-1..1, down positive) */
  y: number;
  /** Whether physical device motion is currently driving the sensor */
  isHardware: boolean;
}

export interface GyroController {
  enabled: boolean;
  setEnabled: (v: boolean | ((prev: boolean) => boolean)) => void;
  hardwareSupported: boolean;
  hardwareActive: boolean;
  requestHardwarePermission: () => Promise<boolean>;
  /** Shared live smoothed ref updated at 60fps with zero React re-renders */
  gyroRef: React.MutableRefObject<GyroState>;
  /** Bind this ref to the 3D cockpit root to receive CSS custom properties */
  rootRef: React.RefObject<HTMLDivElement>;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Shared VR Gyroscope Hook
 * - On phones/tablets: reads real DeviceOrientationEvent (beta/gamma).
 * - On laptops/desktops: smoothly simulates subtle head-tilt gyroscope from pointer position.
 * - Updates CSS variables on `rootRef` directly inside rAF for GPU-composited 60fps depth with 0 React re-renders.
 * - Auto-pauses when tab is hidden or prefers-reduced-motion is enabled.
 */
export function useGyroscope(initialEnabled = true): GyroController {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [hardwareSupported, setHardwareSupported] = useState(false);
  const [hardwareActive, setHardwareActive] = useState(false);

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const gyroRef = useRef<GyroState>({ x: 0, y: 0, isHardware: false });
  const lastHardwareAtRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasOrientation = "DeviceOrientationEvent" in window;
    setHardwareSupported(hasOrientation);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const onPointerMove = (e: PointerEvent) => {
      if (!enabledRef.current || reducedMotion.matches) return;
      // Ignore simulated mouse tilt briefly after receiving live phone hardware tilt
      if (Date.now() - lastHardwareAtRef.current < 1500) return;

      // Soften tilt when typing inside an input/textarea for rock-steady reading
      const activeTag = document.activeElement?.tagName;
      const damp =
        activeTag === "INPUT" || activeTag === "TEXTAREA" ? 0.25 : 1.0;

      const nx = ((e.clientX / Math.max(1, window.innerWidth)) - 0.5) * 2;
      const ny = ((e.clientY / Math.max(1, window.innerHeight)) - 0.5) * 2;
      targetRef.current.x = clamp(nx * damp, -1, 1);
      targetRef.current.y = clamp(ny * damp, -1, 1);
      gyroRef.current.isHardware = false;
    };

    const onPointerLeave = () => {
      targetRef.current.x = 0;
      targetRef.current.y = 0;
    };

    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (!enabledRef.current || reducedMotion.matches) return;
      if (typeof e.beta !== "number" || typeof e.gamma !== "number") return;
      lastHardwareAtRef.current = Date.now();
      gyroRef.current.isHardware = true;
      setHardwareActive((prev) => (prev ? prev : true));
      // Natural handheld tilt resting around ~42deg beta
      targetRef.current.x = clamp(e.gamma / 38, -1, 1);
      targetRef.current.y = clamp((e.beta - 42) / 38, -1, 1);
    };

    let raf = 0;
    const tick = () => {
      if (!document.hidden) {
        const tx =
          enabledRef.current && !reducedMotion.matches
            ? targetRef.current.x
            : 0;
        const ty =
          enabledRef.current && !reducedMotion.matches
            ? targetRef.current.y
            : 0;

        const g = gyroRef.current;
        g.x += (tx - g.x) * 0.085;
        g.y += (ty - g.y) * 0.085;

        const el = rootRef.current;
        if (el) {
          // Subtle, comfortable VR parallax angles and pixel offsets
          el.style.setProperty("--gyro-rx", `${(-g.y * 5.2).toFixed(3)}deg`);
          el.style.setProperty("--gyro-ry", `${(g.x * 6.4).toFixed(3)}deg`);
          el.style.setProperty("--gyro-tx", `${(-g.x * 16).toFixed(2)}px`);
          el.style.setProperty("--gyro-ty", `${(-g.y * 11).toFixed(2)}px`);
          el.style.setProperty("--gyro-nx", g.x.toFixed(4));
          el.style.setProperty("--gyro-ny", g.y.toFixed(4));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    window.addEventListener("deviceorientation", onDeviceOrientation, {
      passive: true,
    });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("deviceorientation", onDeviceOrientation);
    };
  }, []);

  const requestHardwarePermission = async (): Promise<boolean> => {
    try {
      const ctor = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<"granted" | "denied">;
      };
      if (typeof ctor?.requestPermission === "function") {
        const result = await ctor.requestPermission();
        const ok = result === "granted";
        if (ok) {
          setEnabled(true);
          setHardwareActive(true);
        }
        return ok;
      }
      setEnabled(true);
      return true;
    } catch {
      return false;
    }
  };

  return {
    enabled,
    setEnabled,
    hardwareSupported,
    hardwareActive,
    requestHardwarePermission,
    gyroRef,
    rootRef,
  };
}
