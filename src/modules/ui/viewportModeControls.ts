import { logger } from "../../shared/logger";
import type { ViewportMode } from "../../app/viewportMode";
import { resolveViewportModeForLayout } from "../../app/viewportMode";

export interface ViewportModeControlElements {
  readonly root: HTMLElement;
  readonly buttons: readonly HTMLButtonElement[];
  readonly drawingPanel: HTMLElement;
  readonly scene3dPanel: HTMLElement;
}

function buttonMode(button: HTMLButtonElement): ViewportMode | null {
  const mode = button.dataset.viewportMode;
  if (mode === "3d" || mode === "side" || mode === "split") return mode;
  return null;
}

export function applyViewportModeControls(
  elements: ViewportModeControlElements,
  preferredMode: ViewportMode,
  widthPx: number,
): ViewportMode {
  const appliedMode = resolveViewportModeForLayout(preferredMode, widthPx);
  elements.root.dataset.viewportMode = appliedMode;
  elements.root.dataset.viewportPreference = preferredMode;
  elements.drawingPanel.hidden = appliedMode === "3d";
  elements.scene3dPanel.hidden = appliedMode === "side";

  for (const button of elements.buttons) {
    const mode = buttonMode(button);
    const isPreferred = mode === preferredMode;
    button.setAttribute("aria-pressed", String(isPreferred));
    button.classList.toggle("viewport-mode-button--active", isPreferred);
    button.disabled = mode === "split" && appliedMode !== "split" && preferredMode === "split";
  }

  logger.debug("viewport mode controls applied", { requested: preferredMode, normalized: appliedMode, widthPx });
  return appliedMode;
}

export function bindViewportModeControls(
  elements: ViewportModeControlElements,
  onChange: (mode: ViewportMode) => void,
): void {
  logger.debug("viewport mode controls binding started", { count: elements.buttons.length });
  for (const button of elements.buttons) {
    button.addEventListener("click", () => {
      const mode = buttonMode(button);
      if (!mode) {
        logger.warn("viewport mode control ignored", { requested: button.dataset.viewportMode });
        return;
      }

      logger.debug("viewport mode control changed by user", { requested: mode });
      onChange(mode);
    });
  }
  logger.debug("viewport mode controls binding completed", { count: elements.buttons.length });
}
