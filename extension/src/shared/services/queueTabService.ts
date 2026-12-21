import { isAmcQueueUrl, isAmcShowtimesUrl } from '../utils/amcQueue';
import { fetchAmcShowtimesHtml } from './showtimesService';
import type { AmcQueueStatusEvent } from '../types/ipc';

export const QUEUE_SESSION_STORAGE_KEY = 'matineer_amc_queue_session';
export const QUEUE_SESSION_TTL_MS = 30 * 60 * 1000;
export const QUEUE_VERIFY_RETRY_DELAYS_MS = [1200, 2500, 4000, 6000] as const;

export interface QueueTabSession {
  queueTabId: number;
  openerTabId: number | null;
  targetUrl: string;
  theaterId: string;
  dateStr: string;
  startedAt: number;
}

// Fallback for environments where chrome.storage.session is unavailable.
let memoryQueueSession: QueueTabSession | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();
const verifyingTabIds = new Set<number>();
const pendingReverifyTabIds = new Set<number>();
const retryVerifyTimers = new Map<number, ReturnType<typeof setTimeout>>();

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

async function readQueueSession(): Promise<QueueTabSession | null> {
  let raw: unknown;
  if (!hasSessionStorage()) {
    raw = memoryQueueSession;
  } else {
    const result = await chrome.storage.session.get(QUEUE_SESSION_STORAGE_KEY);
    raw = result?.[QUEUE_SESSION_STORAGE_KEY];
  }
  if (!raw || typeof raw !== 'object' || typeof (raw as QueueTabSession).queueTabId !== 'number') {
    return null;
  }
  const session = { ...(raw as QueueTabSession) };
  if (Date.now() - session.startedAt > QUEUE_SESSION_TTL_MS) {
    clearRetryTimer(session.queueTabId);
    pendingReverifyTabIds.delete(session.queueTabId);
    await writeQueueSession(null);
    return null;
  }
  return session;
}

async function writeQueueSession(session: QueueTabSession | null): Promise<void> {
  if (!hasSessionStorage()) {
    memoryQueueSession = session ? { ...session } : null;
    return;
  }
  if (session === null) {
    await chrome.storage.session.remove(QUEUE_SESSION_STORAGE_KEY);
  } else {
    await chrome.storage.session.set({ [QUEUE_SESSION_STORAGE_KEY]: session });
  }
}

function clearRetryTimer(tabId: number): void {
  const timer = retryVerifyTimers.get(tabId);
  if (timer) {
    clearTimeout(timer);
    retryVerifyTimers.delete(tabId);
  }
}

function isWwwAmcNonShowtimesUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl || isAmcQueueUrl(rawUrl) || isAmcShowtimesUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.pathname.startsWith('/cdn-cgi/')) return false;
    return parsed.hostname.toLowerCase() === 'www.amctheatres.com';
  } catch {
    return false;
  }
}

function emitQueueStatus(payload: AmcQueueStatusEvent): void {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
  try {
    const maybePromise = chrome.runtime.sendMessage({
      action: 'AMC_QUEUE_STATUS',
      payload,
    });
    if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
      (maybePromise as Promise<unknown>).catch(() => {});
    }
  } catch {
    // Ignore when no extension listener is active
  }
}

export interface StartAmcQueueTabParams {
  url: string;
  theaterId: string;
  dateStr: string;
  openerTabId?: number;
  openerTabIndex?: number;
  openerWindowId?: number;
  active?: boolean;
}

export async function startAmcQueueTab(
  params: StartAmcQueueTabParams
): Promise<{ success: boolean; tab_id?: number; reused?: boolean }> {
  if (!isAmcShowtimesUrl(params.url)) {
    throw new Error('Invalid AMC showtimes URL for waiting room tab.');
  }

  let checkFastCompleteTabId: number | null = null;

  const result = await enqueue(async () => {
    const existing = await readQueueSession();
    if (existing) {
      const existingTab = await chrome.tabs.get(existing.queueTabId).catch(() => null);
      if (existingTab && existingTab.id !== undefined) {
        const updatedSession: QueueTabSession = {
          ...existing,
          openerTabId:
            params.openerTabId !== undefined ? params.openerTabId : existing.openerTabId,
          targetUrl: params.url,
          theaterId: params.theaterId,
          dateStr: params.dateStr,
          startedAt: Date.now(),
        };
        await writeQueueSession(updatedSession);

        const urlChanged = existing.targetUrl !== params.url;
        const updateProps: chrome.tabs.UpdateProperties = {};
        if (urlChanged) {
          clearRetryTimer(existingTab.id);
          pendingReverifyTabIds.delete(existingTab.id);
          updateProps.url = params.url;
        }
        if (params.active) {
          updateProps.active = true;
        }
        if (Object.keys(updateProps).length > 0) {
          await chrome.tabs.update(existingTab.id, updateProps).catch(() => {});
        }
        if (params.active && existingTab.windowId !== undefined && chrome.windows?.update) {
          await chrome.windows.update(existingTab.windowId, { focused: true }).catch(() => {});
        }

        if (!urlChanged) {
          checkFastCompleteTabId = existingTab.id;
        }

        return { success: true, tab_id: existingTab.id, reused: true };
      }

      clearRetryTimer(existing.queueTabId);
      pendingReverifyTabIds.delete(existing.queueTabId);
      await writeQueueSession(null);
    }

    const createProps: chrome.tabs.CreateProperties = {
      url: params.url,
      active: Boolean(params.active),
    };
    if (params.openerWindowId !== undefined) {
      createProps.windowId = params.openerWindowId;
    }
    if (params.openerTabIndex !== undefined) {
      createProps.index = params.openerTabIndex + 1;
    }

    const created = await chrome.tabs.create(createProps);
    if (created?.id === undefined) {
      return { success: false };
    }

    await writeQueueSession({
      queueTabId: created.id,
      openerTabId: params.openerTabId ?? null,
      targetUrl: params.url,
      theaterId: params.theaterId,
      dateStr: params.dateStr,
      startedAt: Date.now(),
    });

    checkFastCompleteTabId = created.id;
    return { success: true, tab_id: created.id, reused: false };
  });

  if (checkFastCompleteTabId !== null) {
    const currentTab = await chrome.tabs.get(checkFastCompleteTabId).catch(() => null);
    if (currentTab?.status === 'complete' && isAmcShowtimesUrl(currentTab.url)) {
      console.debug('[Matineer:Queue] Fast-complete detected on tab', checkFastCompleteTabId);
      void verifyAndCompleteQueueTab(checkFastCompleteTabId, 0);
    }
  }

  return result;
}

export async function focusAmcQueueTab(tabId?: number): Promise<{ success: boolean }> {
  const session = await readQueueSession();
  if (!session || (tabId !== undefined && session.queueTabId !== tabId)) {
    return { success: false };
  }

  try {
    const tab = await chrome.tabs.get(session.queueTabId);
    if (tab?.id === undefined) {
      await enqueue(async () => {
        const latest = await readQueueSession();
        if (latest?.queueTabId === session.queueTabId) {
          clearRetryTimer(session.queueTabId);
          await writeQueueSession(null);
        }
      });
      return { success: false };
    }

    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId !== undefined && chrome.windows?.update) {
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    }
    return { success: true };
  } catch {
    await enqueue(async () => {
      const latest = await readQueueSession();
      if (latest?.queueTabId === session.queueTabId) {
        clearRetryTimer(session.queueTabId);
        await writeQueueSession(null);
      }
    });
    return { success: false };
  }
}

export async function cancelAmcQueueTab(params?: {
  tabId?: number;
  closeTab?: boolean;
  onlyIfInactive?: boolean;
}): Promise<{ success: boolean }> {
  const closeTab = params?.closeTab !== false;
  let tabIdToClose: number | null = null;

  await enqueue(async () => {
    const session = await readQueueSession();
    if (!session || (params?.tabId !== undefined && session.queueTabId !== params.tabId)) {
      return;
    }
    clearRetryTimer(session.queueTabId);
    pendingReverifyTabIds.delete(session.queueTabId);
    tabIdToClose = session.queueTabId;
    await writeQueueSession(null);
  });

  if (closeTab && tabIdToClose !== null) {
    const tab = await chrome.tabs.get(tabIdToClose).catch(() => null);
    if (!tab) {
      return { success: true };
    }
    if (params?.onlyIfInactive && tab.active) {
      return { success: true };
    }
    const safeToClose =
      !tab.active || isAmcShowtimesUrl(tab.url) || isAmcQueueUrl(tab.url);
    if (safeToClose) {
      await chrome.tabs.remove(tabIdToClose).catch(() => {});
    }
  }

  return { success: true };
}

function scheduleVerifyRetry(tabId: number, attemptIndex: number): void {
  const delay = QUEUE_VERIFY_RETRY_DELAYS_MS[attemptIndex];
  if (delay === undefined) return;
  console.debug(
    `[Matineer:Queue] Scheduling verify retry #${attemptIndex + 1} for tab ${tabId} in ${delay}ms`
  );
  retryVerifyTimers.set(
    tabId,
    setTimeout(() => {
      retryVerifyTimers.delete(tabId);
      void verifyAndCompleteQueueTab(tabId, attemptIndex + 1);
    }, delay)
  );
}

async function verifyAndCompleteQueueTab(tabId: number, attemptIndex: number): Promise<void> {
  if (verifyingTabIds.has(tabId)) {
    if (attemptIndex === 0) {
      pendingReverifyTabIds.add(tabId);
    }
    return;
  }

  const session = await readQueueSession();
  if (!session || session.queueTabId !== tabId) return;

  clearRetryTimer(tabId);
  verifyingTabIds.add(tabId);

  try {
    console.debug(`[Matineer:Queue] Verifying tab ${tabId} (attempt ${attemptIndex + 1})`);
    const result = await fetchAmcShowtimesHtml(session.targetUrl);

    if (result.status === 'ok') {
      const latestSession = await enqueue(async () => {
        const current = await readQueueSession();
        if (
          !current ||
          current.queueTabId !== tabId ||
          current.targetUrl !== session.targetUrl ||
          current.theaterId !== session.theaterId ||
          current.dateStr !== session.dateStr
        ) {
          return null;
        }
        clearRetryTimer(tabId);
        pendingReverifyTabIds.delete(tabId);
        await writeQueueSession(null);
        return current;
      });

      if (!latestSession) return;

      const latestTab = await chrome.tabs.get(tabId).catch(() => null);
      const wasActive = Boolean(latestTab?.active);
      const safeToClose =
        Boolean(latestTab) &&
        (isAmcShowtimesUrl(latestTab?.url) || isAmcQueueUrl(latestTab?.url));

      console.debug(
        `[Matineer:Queue] Cleared tab ${tabId}; wasActive=${wasActive}, safeToClose=${safeToClose}`
      );
      if (safeToClose) {
        await chrome.tabs.remove(tabId).catch(() => {});
        if (wasActive && latestSession.openerTabId !== null) {
          await chrome.tabs.update(latestSession.openerTabId, { active: true }).catch(() => {});
        }
      }

      emitQueueStatus({
        status: 'cleared',
        theater_id: latestSession.theaterId,
        date_str: latestSession.dateStr,
        tab_id: tabId,
        html: result.html,
        showtimes_url: result.showtimes_url || latestSession.targetUrl,
      });
      return;
    }

    console.debug(`[Matineer:Queue] Tab ${tabId} still ${result.reason}`);
    const stillActive = await readQueueSession();
    if (stillActive?.queueTabId === tabId) {
      scheduleVerifyRetry(tabId, attemptIndex);
    }
  } catch (err) {
    console.debug(`[Matineer:Queue] Verify error on tab ${tabId}:`, err);
    const stillActive = await readQueueSession();
    if (stillActive?.queueTabId === tabId) {
      scheduleVerifyRetry(tabId, attemptIndex);
    }
  } finally {
    verifyingTabIds.delete(tabId);
    if (pendingReverifyTabIds.delete(tabId)) {
      const stillActive = await readQueueSession();
      if (stillActive?.queueTabId === tabId) {
        void verifyAndCompleteQueueTab(tabId, 0);
      }
    }
  }
}

export async function handleQueueTabUpdated(
  tabId: number,
  changeInfo: chrome.tabs.TabChangeInfo,
  tab: chrome.tabs.Tab
): Promise<void> {
  const session = await readQueueSession();
  if (!session || session.queueTabId !== tabId) return;

  const url = changeInfo.url || tab.url;

  if (changeInfo.status !== 'complete') {
    return;
  }

  const latest = await readQueueSession();
  if (!latest || latest.queueTabId !== tabId) return;

  // Only abandon when the user actively navigates to a non-showtimes AMC page.
  // Do NOT abandon when `url` is undefined — external queue vendors hide `tab.url`
  // under scoped `host_permissions`.
  if (tab.active === true && isWwwAmcNonShowtimesUrl(url)) {
    const abandoned = await enqueue(async () => {
      const current = await readQueueSession();
      if (!current || current.queueTabId !== tabId) return null;
      clearRetryTimer(tabId);
      pendingReverifyTabIds.delete(tabId);
      await writeQueueSession(null);
      return current;
    });
    if (abandoned) {
      console.debug(`[Matineer:Queue] Abandoned tab ${tabId} (url=${url})`);
      emitQueueStatus({
        status: 'abandoned',
        theater_id: abandoned.theaterId,
        date_str: abandoned.dateStr,
        tab_id: tabId,
      });
    }
    return;
  }

  if (isAmcShowtimesUrl(url)) {
    await verifyAndCompleteQueueTab(tabId, 0);
  }
}

export async function handleQueueTabActivated(
  activeInfo: chrome.tabs.TabActiveInfo
): Promise<void> {
  const session = await readQueueSession();
  if (!session || session.openerTabId !== activeInfo.tabId) return;

  const queueTab = await chrome.tabs.get(session.queueTabId).catch(() => null);
  if (queueTab?.status === 'complete' && isAmcShowtimesUrl(queueTab.url)) {
    console.debug(`[Matineer:Queue] Re-verifying tab ${session.queueTabId} on return to opener`);
    void verifyAndCompleteQueueTab(session.queueTabId, 0);
  }
}

export async function handleQueueTabRemoved(tabId: number): Promise<void> {
  let queueTabToClose: number | null = null;

  const removed = await enqueue(async () => {
    const current = await readQueueSession();
    if (!current) return null;

    if (current.queueTabId === tabId) {
      clearRetryTimer(tabId);
      pendingReverifyTabIds.delete(tabId);
      await writeQueueSession(null);
      return current;
    }

    if (current.openerTabId !== null && current.openerTabId === tabId) {
      clearRetryTimer(current.queueTabId);
      pendingReverifyTabIds.delete(current.queueTabId);
      await writeQueueSession(null);
      queueTabToClose = current.queueTabId;
    }

    return null;
  });

  if (queueTabToClose !== null) {
    const queueTab = await chrome.tabs.get(queueTabToClose).catch(() => null);
    if (queueTab && !queueTab.active) {
      console.debug(`[Matineer:Queue] Closing orphaned background tab ${queueTabToClose}`);
      await chrome.tabs.remove(queueTabToClose).catch(() => {});
    }
    return;
  }

  if (removed) {
    console.debug(`[Matineer:Queue] Tab ${tabId} closed manually`);
    emitQueueStatus({
      status: 'closed',
      theater_id: removed.theaterId,
      date_str: removed.dateStr,
      tab_id: tabId,
    });
  }
}

/** Test-only helper to reset internal in-memory timers/state between tests. */
export function _resetQueueTabServiceForTests(): void {
  memoryQueueSession = null;
  verifyingTabIds.clear();
  pendingReverifyTabIds.clear();
  for (const timer of retryVerifyTimers.values()) {
    clearTimeout(timer);
  }
  retryVerifyTimers.clear();
  writeQueue = Promise.resolve();
}
