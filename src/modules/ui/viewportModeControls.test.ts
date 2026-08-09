import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../../shared/logger";
import { applyViewportModeControls, bindViewportModeControls, type ViewportModeControlElements } from "./viewportModeControls";

function element(): HTMLElement {
  return { dataset: {}, hidden: false } as HTMLElement;
}

function button(mode: string): HTMLButtonElement & { click: () => void } {
  let listener: (() => void) | null = null;
  return {
    dataset: { viewportMode: mode },
    disabled: false,
    classList: { toggle: vi.fn() },
    setAttribute: vi.fn(),
    getAttribute: vi.fn((name: string) => name === "aria-pressed" ? undefined : null),
    addEventListener: vi.fn((_event: string, handler: EventListenerOrEventListenerObject) => {
      listener = typeof handler === "function" ? handler as () => void : () => handler.handleEvent(new Event("click"));
    }),
    click: () => listener?.(),
  } as unknown as HTMLButtonElement & { click: () => void };
}

function ariaPressed(button: HTMLButtonElement): string | undefined {
  const calls = vi.mocked(button.setAttribute).mock.calls;
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    if (calls[index][0] === "aria-pressed") return calls[index][1];
  }
  return undefined;
}

function makeElements(): ViewportModeControlElements {
  return {
    root: element(),
    buttons: [button("3d"), button("side"), button("split")],
    drawingPanel: element(),
    scene3dPanel: element(),
  };
}

describe("viewport mode controls", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows only 3d panel for 3d mode", () => {
    const elements = makeElements();

    expect(applyViewportModeControls(elements, "3d", 1200)).toBe("3d");

    expect(elements.root.dataset.viewportMode).toBe("3d");
    expect(elements.drawingPanel.hidden).toBe(true);
    expect(elements.scene3dPanel.hidden).toBe(false);
    expect(ariaPressed(elements.buttons[0])).toBe("true");
  });

  it("shows only side panel for side mode", () => {
    const elements = makeElements();

    expect(applyViewportModeControls(elements, "side", 1200)).toBe("side");

    expect(elements.root.dataset.viewportMode).toBe("side");
    expect(elements.drawingPanel.hidden).toBe(false);
    expect(elements.scene3dPanel.hidden).toBe(true);
  });

  it("shows both panels for desktop split mode", () => {
    const elements = makeElements();

    expect(applyViewportModeControls(elements, "split", 1200)).toBe("split");

    expect(elements.drawingPanel.hidden).toBe(false);
    expect(elements.scene3dPanel.hidden).toBe(false);
  });

  it("suppresses split on narrow layout without changing the preferred button", () => {
    const elements = makeElements();
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);

    expect(applyViewportModeControls(elements, "split", 640)).toBe("3d");

    expect(elements.root.dataset.viewportMode).toBe("3d");
    expect(elements.root.dataset.viewportPreference).toBe("split");
    expect(ariaPressed(elements.buttons[2])).toBe("true");
    expect(elements.buttons[2].disabled).toBe(true);
  });

  it("binds supported button modes", () => {
    const elements = makeElements();
    const onChange = vi.fn();

    bindViewportModeControls(elements, onChange);
    elements.buttons[1].click();

    expect(onChange).toHaveBeenCalledWith("side");
  });
});
