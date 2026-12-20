import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { SettingsModal } from "../SettingsModal";
import { SettingsProvider } from "../../../context/SettingsContext";
import { DEFAULT_APP_SETTINGS } from "../../../../../shared/types/settings";
import { UserMovieStatus } from "../../../../../shared/types/movie";
import * as clientApi from "../../../api/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("SettingsModal", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
    container = null;
    root = null;
    vi.restoreAllMocks();
  });

  it("does not render when isOpen is false", () => {
    act(() => {
      root!.render(
        <SettingsProvider initialSettings={DEFAULT_APP_SETTINGS}>
          <SettingsModal isOpen={false} onClose={vi.fn()} />
        </SettingsProvider>
      );
    });

    expect(container?.innerHTML).toBe("");
  });

  it("renders navigation tabs and switches between sections", () => {
    act(() => {
      root!.render(
        <SettingsProvider initialSettings={DEFAULT_APP_SETTINGS}>
          <SettingsModal isOpen={true} onClose={vi.fn()} />
        </SettingsProvider>
      );
    });

    // Default tab is Scheduling
    expect(container?.textContent).toContain("Settings & Preferences");
    expect(container?.textContent).toContain("Scheduling Defaults");
    expect(container?.textContent).toContain("Default Earliest Start");
    expect(container?.textContent).toContain("Prefer Premium Formats");

    // Switch to Display
    const displayTab = container?.querySelector("#settings-tab-display") as HTMLButtonElement;
    expect(displayTab).toBeDefined();
    act(() => {
      displayTab.click();
    });
    expect(container?.textContent).toContain("Browsing & Display");
    expect(container?.textContent).toContain("Rank Non-A-List Movies Last");

    // Switch to Integrations
    const integrationsTab = container?.querySelector("#settings-tab-integrations") as HTMLButtonElement;
    act(() => {
      integrationsTab.click();
    });
    expect(container?.textContent).toContain("MDBList API Key");
    expect(container?.textContent).toContain("Display Ratings Data");
    expect(container?.textContent).toContain("Not configured");

    // Switch to Data & Reset
    const dataTab = container?.querySelector("#settings-tab-data") as HTMLButtonElement;
    act(() => {
      dataTab.click();
    });
    expect(container?.textContent).toContain("Local Data & History");
    expect(container?.textContent).toContain("Watched Movies");
    expect(container?.textContent).toContain("Won't Watch");
    expect(container?.textContent).toContain("Showtimes Cache");
    expect(container?.textContent).toContain("Ratings Cache");
  });

  it("opens directly to initialTab when specified", () => {
    act(() => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "abc" }}>
          <SettingsModal isOpen={true} initialTab="integrations" onClose={vi.fn()} />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("MDBList API Key");
    expect(container?.textContent).toContain("Connected");
    const input = container?.querySelector('input[aria-label="MDBList API Key"]') as HTMLInputElement;
    expect(input).toBeDefined();
    expect(input.value).toBe("abc");
  });

  it("handles resetting watched movies with confirmation", async () => {
    const mockReset = vi.spyOn(clientApi, "resetMovieStatuses").mockResolvedValue(3);
    const onResetSpy = vi.fn();

    act(() => {
      root!.render(
        <SettingsProvider initialSettings={DEFAULT_APP_SETTINGS}>
          <SettingsModal
            isOpen={true}
            initialTab="data"
            onClose={vi.fn()}
            onHistoryReset={onResetSpy}
          />
        </SettingsProvider>
      );
    });

    const buttons = Array.from(container!.querySelectorAll("button"));
    const resetWatchedBtn = buttons.find((b) => b.textContent?.includes("Reset Watched"));
    expect(resetWatchedBtn).toBeDefined();

    act(() => {
      resetWatchedBtn!.click();
    });

    const confirmBtn = Array.from(container!.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Confirm")
    );
    expect(confirmBtn).toBeDefined();

    await act(async () => {
      confirmBtn!.click();
    });

    expect(mockReset).toHaveBeenCalledWith(UserMovieStatus.SEEN);
    expect(onResetSpy).toHaveBeenCalledWith(UserMovieStatus.SEEN, 3);
    expect(container?.textContent).toContain("Successfully reset 3 watched movies.");
  });

  it("saves modified settings and closes modal", async () => {
    const onCloseSpy = vi.fn();
    const onSaveKeySpy = vi.fn();

    act(() => {
      root!.render(
        <SettingsProvider initialSettings={DEFAULT_APP_SETTINGS}>
          <SettingsModal
            isOpen={true}
            onClose={onCloseSpy}
            onSaveKey={onSaveKeySpy}
          />
        </SettingsProvider>
      );
    });

    const saveBtn = Array.from(container!.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Save Settings")
    );
    expect(saveBtn).toBeDefined();

    await act(async () => {
      saveBtn!.click();
    });

    expect(onSaveKeySpy).toHaveBeenCalledWith("");
    expect(onCloseSpy).toHaveBeenCalled();
  });

  it("verifies and saves new MDBList API key", async () => {
    const onCloseSpy = vi.fn();
    const onSaveKeySpy = vi.fn();
    const verifySpy = vi.spyOn(clientApi, "verifyMdblistKey").mockResolvedValue({
      valid: true,
      message: "MDBList API key verified successfully!",
    });

    act(() => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "" }}>
          <SettingsModal
            isOpen={true}
            initialTab="integrations"
            onClose={onCloseSpy}
            onSaveKey={onSaveKeySpy}
          />
        </SettingsProvider>
      );
    });

    const input = container?.querySelector('input[aria-label="MDBList API Key"]') as HTMLInputElement;
    expect(input).toBeDefined();

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    )?.set;
    nativeInputValueSetter?.call(input, "new-test-key");
    act(() => {
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const saveBtn = Array.from(container!.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Save Settings")
    );
    expect(saveBtn).toBeDefined();

    await act(async () => {
      saveBtn!.click();
    });

    expect(verifySpy).toHaveBeenCalledWith("new-test-key");
    expect(onSaveKeySpy).toHaveBeenCalledWith("new-test-key");
    expect(onCloseSpy).toHaveBeenCalled();
  });

  it("does not close SettingsModal when Escape dismisses an open TimePicker dropdown", () => {
    const onClose = vi.fn();
    act(() => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS }}>
          <SettingsModal isOpen={true} initialTab="scheduling" onClose={onClose} />
        </SettingsProvider>
      );
    });

    const earliestTrigger = Array.from(container!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("10:00am") || b.textContent?.includes("9:30am")
    );
    expect(earliestTrigger).toBeDefined();
    act(() => {
      earliestTrigger!.click();
    });

    expect(container!.querySelector('[data-timepicker-dropdown="true"]')).not.toBeNull();

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(container!.querySelector('[data-timepicker-dropdown="true"]')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows Invalid key badge when isKeyInvalid is true", () => {
    act(() => {
      root!.render(
        <SettingsProvider initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "revoked-key" }}>
          <SettingsModal
            isOpen={true}
            initialTab="integrations"
            isKeyInvalid={true}
            onClose={vi.fn()}
          />
        </SettingsProvider>
      );
    });

    expect(container?.textContent).toContain("Invalid key");
  });

  it("disables Display Ratings Data when key is empty and auto-enables it when a key is entered", () => {
    act(() => {
      root!.render(
        <SettingsProvider
          initialSettings={{ ...DEFAULT_APP_SETTINGS, mdblistApiKey: "", showRatings: false }}
        >
          <SettingsModal isOpen={true} initialTab="integrations" onClose={vi.fn()} />
        </SettingsProvider>
      );
    });

    const toggle = container?.querySelector("#toggle-show-ratings") as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(toggle.getAttribute("aria-checked")).toBe("false");

    const input = container?.querySelector('input[aria-label="MDBList API Key"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, "new-key");
    act(() => {
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(toggle.disabled).toBe(false);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });
});
