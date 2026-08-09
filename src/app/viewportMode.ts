import { logger } from "../shared/logger";

export type ViewportMode = "3d" | "side" | "split";

export const defaultViewportMode: ViewportMode = "3d";
export const viewportModeStorageKey = "underwater-vehicle-designer.viewportMode";
export const viewportSplitBreakpointPx = 900;

const viewportModes = new Set<ViewportMode>(["3d", "side", "split"]);

type ViewportStorage = Pick<Storage, "getItem" | "setItem">;

export function normalizeViewportMode(value: unknown): ViewportMode {
  if (typeof value === "string" && viewportModes.has(value as ViewportMode)) {
    logger.debug("viewport mode normalized", { requested: value, normalized: value });
    return value as ViewportMode;
  }

  if (value !== undefined && value !== null && value !== "") {
    logger.warn("viewport mode normalized", { requested: value, normalized: defaultViewportMode });
  } else {
    logger.debug("viewport mode normalized", { requested: value, normalized: defaultViewportMode });
  }

  return defaultViewportMode;
}

export function supportsSplitViewport(widthPx: number, breakpointPx = viewportSplitBreakpointPx): boolean {
  const supported = Number.isFinite(widthPx) && widthPx >= breakpointPx;
  logger.debug("viewport split support evaluated", { widthPx, breakpointPx, supported });
  return supported;
}

export function resolveViewportModeForLayout(
  preferredMode: ViewportMode,
  widthPx: number,
  breakpointPx = viewportSplitBreakpointPx,
): ViewportMode {
  if (preferredMode !== "split" || supportsSplitViewport(widthPx, breakpointPx)) {
    logger.debug("viewport mode applied for layout", { preferred: preferredMode, applied: preferredMode, reason: "supported", widthBucket: widthPx < breakpointPx ? "narrow" : "wide" });
    return preferredMode;
  }

  logger.debug("viewport split mode suppressed on narrow layout", {
    preferred: preferredMode,
    applied: defaultViewportMode,
    reason: "narrow-layout",
    widthBucket: "narrow",
    widthPx,
    breakpointPx,
  });
  return defaultViewportMode;
}

export function readStoredViewportMode(storage: ViewportStorage | undefined = globalThis.localStorage): ViewportMode {
  try {
    const storedMode = storage?.getItem(viewportModeStorageKey);
    const mode = normalizeViewportMode(storedMode);
    logger.debug("viewport mode preference read", { requested: storedMode, normalized: mode });
    return mode;
  } catch (error) {
    logger.warn("viewport mode preference read failed", {
      normalized: defaultViewportMode,
      error: error instanceof Error ? error.message : String(error),
    });
    return defaultViewportMode;
  }
}

export function writeStoredViewportMode(
  mode: ViewportMode,
  storage: ViewportStorage | undefined = globalThis.localStorage,
): ViewportMode {
  const normalized = normalizeViewportMode(mode);

  try {
    storage?.setItem(viewportModeStorageKey, normalized);
    logger.debug("viewport mode preference written", { requested: mode, normalized });
  } catch (error) {
    logger.warn("viewport mode preference write failed", {
      requested: mode,
      normalized,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return normalized;
}
