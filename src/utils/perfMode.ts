/**
 * Automatic high-performance ("lite") mode detection for tablets and mobile devices.
 *
 * Criteria:
 *  - Viewport width <= 1024px, OR
 *  - Touch device (`navigator.maxTouchPoints > 0`)
 *
 * Desktops (> 1024px without touch points) keep 100% of original blurs, neon shadows,
 * and continuous canvas animations untouched.
 */
export function isPerfLiteDevice(): boolean {
  if (typeof window === "undefined") return false;
  const width = window.innerWidth;
  const hasTouchPoints =
    typeof navigator !== "undefined" && Number(navigator.maxTouchPoints || 0) > 0;
  const isCompactViewport = width <= 1024;
  const isTouchTabletOrMobile = hasTouchPoints && width <= 1280;
  return isCompactViewport || isTouchTabletOrMobile || hasTouchPoints;
}

export function applyPerfLiteClass(): boolean {
  if (typeof document === "undefined") return false;
  const enabled = isPerfLiteDevice();
  document.documentElement.classList.toggle("perf-lite", enabled);
  if (document.body) {
    document.body.classList.toggle("perf-lite", enabled);
  }
  return enabled;
}

export function initPerfLiteMode(): () => void {
  if (typeof window === "undefined") return () => {};
  applyPerfLiteClass();

  let resizeTimer: number | null = null;
  const handleResize = () => {
    if (resizeTimer !== null) {
      window.clearTimeout(resizeTimer);
    }
    resizeTimer = window.setTimeout(() => {
      applyPerfLiteClass();
      resizeTimer = null;
    }, 150);
  };

  window.addEventListener("resize", handleResize, { passive: true });
  window.addEventListener("orientationchange", handleResize, { passive: true });

  return () => {
    if (resizeTimer !== null) {
      window.clearTimeout(resizeTimer);
    }
    window.removeEventListener("resize", handleResize);
    window.removeEventListener("orientationchange", handleResize);
  };
}
