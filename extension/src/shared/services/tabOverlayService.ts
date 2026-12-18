export const OVERLAY_TABS_STORAGE_KEY = 'matineer_overlay_tabs';

type OverlayTabsMap = Record<string, boolean>;

async function readOverlayTabs(): Promise<OverlayTabsMap> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) {
    return {};
  }
  const result = await chrome.storage.session.get(OVERLAY_TABS_STORAGE_KEY);
  const map = result?.[OVERLAY_TABS_STORAGE_KEY];
  return map && typeof map === 'object' ? (map as OverlayTabsMap) : {};
}

async function writeOverlayTabs(map: OverlayTabsMap): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.session) {
    return;
  }
  await chrome.storage.session.set({ [OVERLAY_TABS_STORAGE_KEY]: map });
}

export async function getTabOverlayState(tabId: number | undefined): Promise<{ open: boolean }> {
  if (tabId === undefined) return { open: false };
  const map = await readOverlayTabs();
  return { open: Boolean(map[String(tabId)]) };
}

export async function setTabOverlayStateForTab(
  tabId: number | undefined,
  open: boolean
): Promise<{ success: boolean; open: boolean }> {
  if (tabId === undefined) return { success: false, open: false };
  const map = await readOverlayTabs();
  const key = String(tabId);
  if (open) {
    map[key] = true;
  } else {
    delete map[key];
  }
  await writeOverlayTabs(map);
  return { success: true, open: Boolean(open) };
}

export async function removeTabOverlayState(tabId: number): Promise<void> {
  const map = await readOverlayTabs();
  const key = String(tabId);
  if (key in map) {
    delete map[key];
    await writeOverlayTabs(map);
  }
}

export async function getOpenOverlayTabIds(): Promise<number[]> {
  const map = await readOverlayTabs();
  return Object.entries(map)
    .filter(([, isOpen]) => Boolean(isOpen))
    .map(([key]) => Number(key))
    .filter((id) => Number.isInteger(id) && id >= 0);
}
