import { useEffect, useState } from "react";

export type ScreenTier = "phone" | "tablet" | "split" | "desktop";

export interface ScreenProfile {
  tier: ScreenTier;
  width: number;
  height: number;
  isTouch: boolean;
  isShort: boolean;
}

export function classifyScreenTier(width: number): ScreenTier {
  if (width < 640) return "phone";
  if (width < 960) return "tablet";
  if (width < 1280) return "split";
  return "desktop";
}

function readProfile(): ScreenProfile {
  if (typeof window === "undefined") {
    return {
      tier: "desktop",
      width: 1440,
      height: 900,
      isTouch: false,
      isShort: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isTouch =
    "ontouchstart" in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia("(pointer: coarse)").matches;
  return {
    tier: classifyScreenTier(width),
    width,
    height,
    isTouch,
    isShort: height < 760,
  };
}

export function useScreenProfile(): ScreenProfile {
  const [profile, setProfile] = useState<ScreenProfile>(readProfile);

  useEffect(() => {
    const onResize = () => setProfile(readProfile());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return profile;
}
