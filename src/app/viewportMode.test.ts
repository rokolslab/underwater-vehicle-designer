import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../shared/logger";
import {
  defaultViewportMode,
  normalizeViewportMode,
  readStoredViewportMode,
  resolveViewportModeForLayout,
  supportsSplitViewport,
  viewportModeStorageKey,
  writeStoredViewportMode,
} from "./viewportMode";

function storageWith(value: string | null): Storage {
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(),
    length: value === null ? 0 : 1,
  };
}

describe("viewport mode preference", () => {
  afterEach(() => vi.restoreAllMocks());

  it("defaults to 3d on empty or unknown values", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);

    expect(normalizeViewportMode(undefined)).toBe(defaultViewportMode);
    expect(normalizeViewportMode("bad-mode")).toBe(defaultViewportMode);
    expect(warn).toHaveBeenCalledWith("viewport mode normalized", expect.objectContaining({
      requested: "bad-mode",
      normalized: defaultViewportMode,
    }));
  });

  it("keeps supported viewport modes", () => {
    expect(normalizeViewportMode("3d")).toBe("3d");
    expect(normalizeViewportMode("side")).toBe("side");
    expect(normalizeViewportMode("split")).toBe("split");
  });

  it("reads the last browser-local mode without touching project state", () => {
    const storage = storageWith("side");

    expect(readStoredViewportMode(storage)).toBe("side");
    expect(storage.getItem).toHaveBeenCalledWith(viewportModeStorageKey);
  });

  it("falls back to 3d when storage read fails", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const storage = storageWith(null);
    vi.mocked(storage.getItem).mockImplementation(() => {
      throw new Error("blocked");
    });

    expect(readStoredViewportMode(storage)).toBe("3d");
    expect(warn).toHaveBeenCalledWith("viewport mode preference read failed", expect.objectContaining({
      normalized: "3d",
      error: "blocked",
    }));
  });

  it("writes only normalized explicit user choices", () => {
    const storage = storageWith(null);

    expect(writeStoredViewportMode("split", storage)).toBe("split");
    expect(storage.setItem).toHaveBeenCalledWith(viewportModeStorageKey, "split");
  });

  it("keeps runtime split suppression separate from stored preference", () => {
    const storage = storageWith(null);
    const debug = vi.spyOn(logger, "debug").mockImplementation(() => undefined);

    writeStoredViewportMode("split", storage);

    expect(resolveViewportModeForLayout("split", 640)).toBe("3d");
    expect(storage.setItem).toHaveBeenCalledWith(viewportModeStorageKey, "split");
    expect(debug).toHaveBeenCalledWith("viewport split mode suppressed on narrow layout", expect.objectContaining({
      preferred: "split",
      applied: "3d",
      reason: "narrow-layout",
      widthPx: 640,
    }));
  });

  it("allows split mode only at desktop widths", () => {
    expect(supportsSplitViewport(899)).toBe(false);
    expect(supportsSplitViewport(900)).toBe(true);
    expect(resolveViewportModeForLayout("split", 900)).toBe("split");
  });
});
