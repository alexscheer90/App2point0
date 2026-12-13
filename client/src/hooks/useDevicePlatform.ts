import { useEffect, useState } from "react";

/**
 * Where the app is running: an iPhone, an iPad, an Android phone or a desk
 * browser. The layout uses this to keep content inside the screen.
 *
 * Phones report a "safe area" for the notch, the rounded corners and the home
 * bar. We read it from CSS `env(safe-area-inset-*)`, and the app pads itself
 * with it, so a score never sits under the notch or the home bar.
 */

export type DevicePlatform = "ios" | "android" | "other";

export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface DeviceInfo {
  platform: DevicePlatform;
  /** "iPhone", "iPad", "Android" or "Web". */
  label: string;
  /** True when the app was added to the home screen and runs full screen. */
  isStandalone: boolean;
  isTouch: boolean;
  orientation: "portrait" | "landscape";
  width: number;
  height: number;
  safeArea: SafeArea;
}

function detectPlatform(): { platform: DevicePlatform; label: string } {
  if (typeof navigator === "undefined") return { platform: "other", label: "Web" };

  const ua = navigator.userAgent || "";
  const touchPoints = navigator.maxTouchPoints || 0;

  if (/iphone|ipod/i.test(ua)) return { platform: "ios", label: "iPhone" };
  if (/ipad/i.test(ua)) return { platform: "ios", label: "iPad" };
  // iPadOS reports a Mac user agent, but a Mac has no touch screen.
  if (/macintosh/i.test(ua) && touchPoints > 1) return { platform: "ios", label: "iPad" };
  if (/android/i.test(ua)) return { platform: "android", label: "Android" };
  return { platform: "other", label: "Web" };
}

function readSafeArea(): SafeArea {
  if (typeof window === "undefined") return { top: 0, right: 0, bottom: 0, left: 0 };

  const styles = getComputedStyle(document.documentElement);
  const read = (name: string) => {
    const value = parseFloat(styles.getPropertyValue(name));
    return Number.isFinite(value) && value > 0 ? value : 0;
  };

  return {
    top: read("--safe-top"),
    right: read("--safe-right"),
    bottom: read("--safe-bottom"),
    left: read("--safe-left"),
  };
}

function readDevice(): DeviceInfo {
  const { platform, label } = detectPlatform();
  const standalone =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)")?.matches ||
      // iOS Safari uses its own flag.
      (navigator as any).standalone === true);

  return {
    platform,
    label,
    isStandalone: Boolean(standalone),
    isTouch: typeof navigator !== "undefined" ? (navigator.maxTouchPoints || 0) > 0 : false,
    orientation:
      typeof window !== "undefined" && window.innerHeight > window.innerWidth
        ? "portrait"
        : "landscape",
    width: typeof window !== "undefined" ? window.innerWidth : 0,
    height: typeof window !== "undefined" ? window.innerHeight : 0,
    safeArea: readSafeArea(),
  };
}

/**
 * The current device. It also writes `data-platform` on the html element, so
 * CSS can change one platform without a JavaScript branch.
 */
export function useDevicePlatform(): DeviceInfo {
  const [device, setDevice] = useState<DeviceInfo>(readDevice);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setDevice(readDevice()));
    };

    const current = readDevice();
    document.documentElement.dataset.platform = current.platform;
    document.documentElement.dataset.standalone = current.isStandalone ? "true" : "false";

    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  return device;
}

export default useDevicePlatform;
