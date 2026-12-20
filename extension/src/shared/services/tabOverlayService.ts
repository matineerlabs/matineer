export const OVERLAY_TABS_STORAGE_KEY = 'matineer_overlay_tabs';

type OverlayTabsMap = Record<string, boolean>;

// Fallback for MV2 environments (e.g., Firefox MV2) where chrome.storage.session is unavailable.
const memoryOverlayTabs: OverlayTabsMap = {};
let writeQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function hasSessionStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.session);
}

async function readOverlayTabs(): Promise<OverlayTabsMap> {
  if (!hasSessionStorage()) {
    return { ...memoryOverlayTabs };
  }
  const result = await chrome.storage.session.get(OVERLAY_TABS_STORAGE_KEY);
  const map = result?.[OVERLAY_TABS_STORAGE_KEY];
  return map && typeof map === 'object' ? { ...(map as OverlayTabsMap) } : {};
}

async function writeOverlayTabs(map: OverlayTabsMap): Promise<void> {
  if (!hasSessionStorage()) {
    for (const k of Object.keys(memoryOverlayTabs)) {
      delete memoryOverlayTabs[k];
    }
    Object.assign(memoryOverlayTabs, map);
    return;
  }
  await chrome.storage.session.set({ [OVERLAY_TABS_STORAGE_KEY]: map });
}

export async function getTabOverlayState(tabId: number | undefined): Promise<{ open: boolean }> {
  if (tabId === undefined) return { open: false };
  const map = await readOverlayTabs();
  return { open: Boolean(map[String(tabId)]) };
}

export function setTabOverlayStateForTab(
  tabId: number | undefined,
  open: boolean
): Promise<{ success: boolean; open: boolean }> {
  if (tabId === undefined) return Promise.resolve({ success: false, open: false });
  return enqueue(async () => {
    const map = await readOverlayTabs();
    const key = String(tabId);
    if (open) {
      map[key] = true;
    } else {
      delete map[key];
    }
    await writeOverlayTabs(map);
    return { success: true, open: Boolean(open) };
  });
}

export function removeTabOverlayState(tabId: number): Promise<void> {
  return enqueue(async () => {
    const map = await readOverlayTabs();
    const key = String(tabId);
    if (key in map) {
      delete map[key];
      await writeOverlayTabs(map);
    }
  });
}

export async function getOpenOverlayTabIds(): Promise<number[]> {
  const map = await readOverlayTabs();
  return Object.entries(map)
    .filter(([, isOpen]) => Boolean(isOpen))
    .map(([key]) => Number(key))
    .filter((id) => Number.isInteger(id) && id >= 0);
}
