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
 * - On phones/tablets: reads real physical DeviceOrientationEvent (beta/gamma).
 * - On laptops/desktops: stays rock-steady (no mouse-drift auto-panning that interferes with clicking or dragging).
 * - Updates CSS variables on `rootRef` directly inside rAF for GPU-composited 60fps depth with 0 React re-renders.
 * - Auto-pauses when tab is hidden or prefers-reduced-motion is enabled.
 */
export function useGyroscope(initialEnabled = true): GyroController {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [hardwareSupported, setHardwareSupported] = useState(false);
  const [hardwareActive, setHardwareActive] = useState(false);

  const baseline = useRef<{
    beta: number;
    gamma: number;
    angle: number;
  } | null>(null);
  useEffect(() => {
    baseline.current = null;
    gyroRef.current.isHardware = false;
    setHardwareActive(false);
  }, [enabled]);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const gyroRef = useRef<GyroState>({ x: 0, y: 0, isHardware: false });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hasOrientation = "DeviceOrientationEvent" in window;
    setHardwareSupported(hasOrientation);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (!enabledRef.current || reducedMotion.matches) return;
      if (typeof e.beta !== "number" || typeof e.gamma !== "number") return;
      gyroRef.current.isHardware = true;
      setHardwareActive((prev) => (prev ? prev : true));
      const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
      if (!baseline.current || baseline.current.angle !== angle) {
        baseline.current = { beta: e.beta, gamma: e.gamma, angle };
      }
      const dx = e.gamma - baseline.current.gamma;
      const dy = ((e.beta - baseline.current.beta + 540) % 360) - 180;
      const radians = (angle * Math.PI) / 180;
      targetRef.current.x = clamp(
        (dx * Math.cos(radians) + dy * Math.sin(radians)) / 38,
        -1,
        1,
      );
      targetRef.current.y = clamp(
        (dy * Math.cos(radians) - dx * Math.sin(radians)) / 38,
        -1,
        1,
      );
    };

    let raf = 0;
    const tick = () => {
      if (!document.hidden) {
        const useTilt =
          enabledRef.current &&
          gyroRef.current.isHardware &&
          !reducedMotion.matches;
        const tx = useTilt ? targetRef.current.x : 0;
        const ty = useTilt ? targetRef.current.y : 0;

        const g = gyroRef.current;
        g.x += (tx - g.x) * 0.085;
        g.y += (ty - g.y) * 0.085;

        const el = rootRef.current;
        if (el) {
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

    window.addEventListener("deviceorientation", onDeviceOrientation, {
      passive: true,
    });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("deviceorientation", onDeviceOrientation);
    };
  }, []);

  const requestHardwarePermission = async (): Promise<boolean> => {
    if (!window.isSecureContext || !window.DeviceOrientationEvent) return false;
    baseline.current = null;
    targetRef.current = { x: 0, y: 0 };
    gyroRef.current.isHardware = false;
    setHardwareActive(false);
    try {
      const ctor = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<"granted" | "denied">;
      };
      if (typeof ctor?.requestPermission === "function") {
        const result = await ctor.requestPermission();
        const ok = result === "granted";
        if (ok) {
          setEnabled(true);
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
