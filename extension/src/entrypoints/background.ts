/// <reference types="wxt/vite-builder-env" />
import theaters from '../shared/data/amc_theaters.json';
import type { IpcMessage } from '../shared/types/ipc';
import { preferencesRepo } from '../shared/db/repositories/preferencesRepo';
import { cacheRepo } from '../shared/db/repositories/cacheRepo';
import { savedSchedulesRepo } from '../shared/db/repositories/savedSchedulesRepo';
import {
  getCachedShowtimesService,
  ingestShowtimesService,
} from '../shared/services/showtimesService';
import {
  getOpenOverlayTabIds,
  getTabOverlayState,
  removeTabOverlayState,
  setTabOverlayStateForTab,
} from '../shared/services/tabOverlayService';
import { solveSchedulesService } from '../shared/services/solverService';
import { streamMetadataService, cancelMetadataStream } from '../shared/services/metadataService';
import { getRemoteStatus } from '../shared/config/remoteStatus';
import { isAmcShowtimesPath } from '../shared/utils/amcOverlayContext';

const CONTENT_SCRIPT_ACTIONS = new Set<string>([
  'SET_TAB_OVERLAY_STATE',
  'GET_TAB_OVERLAY_STATE',
  'INGEST_AMC_SHOWTIMES',
]);

const AMC_ORIGIN = 'https://www.amctheatres.com/';
const AMC_QUEUE_ORIGIN = 'https://queue.amctheatres.com/';

const BACKGROUND_ACTIONS = new Set<string>([
  'GET_THEATERS',
  'GET_CACHED_SHOWTIMES',
  'INGEST_AMC_SHOWTIMES',
  'SOLVE_SCHEDULES',
  'SUBSCRIBE_METADATA',
  'CANCEL_METADATA_STREAM',
  'UPDATE_MOVIE_STATUS',
  'UPDATE_DAY_SELECTION',
  'BATCH_UPDATE_DAY_SELECTION',
  'GET_USER_PREFERENCES',
  'RESET_MOVIE_STATUSES',
  'CLEAR_CACHE',
  'GET_REMOTE_STATUS',
  'TRIGGER_EXTENSION_UPDATE',
  'GET_SAVED_SCHEDULES',
  'SAVE_SCHEDULE',
  'DELETE_SAVED_SCHEDULE',
  'CLEAR_PAST_SAVED_SCHEDULES',
  'SET_TAB_OVERLAY_STATE',
  'GET_TAB_OVERLAY_STATE',
]);

export default defineBackground(() => {
  // Automatically apply pending CWS updates when downloaded ONLY if the user's
  // currently running version is outdated (< min_version).
  if (typeof chrome !== 'undefined' && chrome.runtime?.onUpdateAvailable) {
    chrome.runtime.onUpdateAvailable.addListener(async () => {
      try {
        const status = await getRemoteStatus(true);
        if (status.is_outdated) {
          chrome.runtime.reload();
        }
      } catch {
        // Ignore errors; update will apply on next browser/extension restart
      }
    });
  }
  // Clear cached showtimes and metadata once when upgrading from 1.x to 2.x
  // so fresh AMC scrapes and MDBList fields (released, backdrop_url) populate cleanly.
  if (typeof chrome !== 'undefined' && chrome.runtime?.onInstalled) {
    chrome.runtime.onInstalled.addListener((details) => {
      if (details.reason === 'update' && details.previousVersion) {
        const major = parseInt(details.previousVersion.split('.')[0] || '', 10);
        if (Number.isFinite(major) && major < 2) {
          cacheRepo.clearCache('all').catch(() => {});
        }
      }
    });
  }
  if (typeof chrome !== 'undefined' && chrome.tabs?.onRemoved) {
    chrome.tabs.onRemoved.addListener((tabId) => {
      removeTabOverlayState(tabId).catch(() => {});
    });
  }

  // IPC Message Router
  chrome.runtime.onMessage.addListener((message: any, sender, sendResponse) => {
    // If explicitly directed to another target (e.g. 'offscreen'), ignore
    if (message?.target && message.target !== 'background') {
      return false;
    }

    // Ignore messages that are not actions meant for the background worker (e.g. METADATA_UPDATE)
    if (!message || !message.action || !BACKGROUND_ACTIONS.has(message.action)) {
      return false;
    }

    // Enforce sender origin boundaries between extension pages and content scripts
    const extensionBaseUrl =
      typeof chrome !== 'undefined' && chrome.runtime?.getURL ? chrome.runtime.getURL('') : '';
    const senderUrl = sender?.url || '';
    const isExtensionPage = Boolean(extensionBaseUrl && senderUrl.startsWith(extensionBaseUrl));
    if (!isExtensionPage) {
      if (!CONTENT_SCRIPT_ACTIONS.has(message.action)) {
        return false;
      }
      if (message.action === 'INGEST_AMC_SHOWTIMES' && !senderUrl.startsWith(AMC_ORIGIN)) {
        return false;
      }
      if (
        (message.action === 'SET_TAB_OVERLAY_STATE' || message.action === 'GET_TAB_OVERLAY_STATE') &&
        !senderUrl.startsWith(AMC_ORIGIN) &&
        !senderUrl.startsWith(AMC_QUEUE_ORIGIN)
      ) {
        return false;
      }
    }

    (async () => {
      try {
        switch (message.action) {
          case 'GET_THEATERS':
            sendResponse(theaters.map((t: any) => ({ ...t, chain: 'AMC' })));
            break;

          case 'GET_CACHED_SHOWTIMES': {
            const data = await getCachedShowtimesService(message.payload);
            sendResponse(data);
            break;
          }

          case 'INGEST_AMC_SHOWTIMES': {
            const data = await ingestShowtimesService(message.payload);
            sendResponse(data);
            break;
          }

          case 'SOLVE_SCHEDULES': {
            const results = await solveSchedulesService(message.payload);
            sendResponse(results);
            break;
          }

          case 'SUBSCRIBE_METADATA': {
            sendResponse({ success: true });
            // Run streaming asynchronously in the background
            streamMetadataService(message.payload).catch((err) => {
              console.error('Metadata stream error:', err);
            });
            return;
          }

          case 'CANCEL_METADATA_STREAM': {
            cancelMetadataStream();
            sendResponse({ success: true });
            break;
          }

          case 'UPDATE_MOVIE_STATUS':
            await preferencesRepo.setMovieStatus(message.payload.title, message.payload.status);
            sendResponse({ success: true });
            break;

          case 'UPDATE_DAY_SELECTION':
            await preferencesRepo.setDaySelection(
              message.payload.date_str,
              message.payload.movie_title,
              message.payload.status,
              message.payload.allowed_formats
            );
            sendResponse({ success: true });
            break;

          case 'BATCH_UPDATE_DAY_SELECTION':
            await preferencesRepo.batchSetDaySelections(
              message.payload.date_str,
              message.payload.movie_titles,
              message.payload.status
            );
            sendResponse({ success: true });
            break;

          case 'GET_USER_PREFERENCES': {
            const prefs = await preferencesRepo.getAllMovieStatuses();
            sendResponse(prefs);
            break;
          }

          case 'RESET_MOVIE_STATUSES': {
            const count = await preferencesRepo.resetMovieStatuses(message.payload.status);
            sendResponse({ success: true, count });
            break;
          }

          case 'CLEAR_CACHE': {
            const target = message.payload.target as 'showtimes' | 'metadata' | 'all';
            const result = await cacheRepo.clearCache(target);
            sendResponse({
              success: true,
              target,
              cleared_showtimes: result.showtimes,
              cleared_metadata: result.metadata,
              message: `Cleared cache for ${target}`,
            });
            break;
          }

          case 'GET_REMOTE_STATUS': {
            const force = Boolean(message.payload?.force_refresh);
            const status = await getRemoteStatus(force);
            sendResponse(status);
            break;
          }

          case 'TRIGGER_EXTENSION_UPDATE': {
            const remoteStatus = await getRemoteStatus(true);
            if (typeof chrome !== 'undefined' && chrome.runtime?.requestUpdateCheck) {
              chrome.runtime.requestUpdateCheck((checkStatus) => {
                if (checkStatus === 'update_available') {
                  sendResponse({
                    status: 'update_available',
                    reloading: true,
                    remote_status: remoteStatus,
                  });
                  setTimeout(() => {
                    chrome.runtime.reload();
                  }, 150);
                } else {
                  sendResponse({
                    status: (checkStatus as any) || 'no_update',
                    reloading: false,
                    remote_status: remoteStatus,
                  });
                }
              });
            } else {
              sendResponse({
                status: 'no_update',
                reloading: false,
                remote_status: remoteStatus,
              });
            }
            break;
          }

          case 'GET_SAVED_SCHEDULES': {
            const saved = await savedSchedulesRepo.getAllSavedSchedules();
            sendResponse(saved);
            break;
          }

          case 'SAVE_SCHEDULE': {
            const saved = await savedSchedulesRepo.saveSchedule(message.payload);
            sendResponse(saved);
            break;
          }

          case 'DELETE_SAVED_SCHEDULE': {
            await savedSchedulesRepo.deleteSavedSchedule(message.payload.id);
            sendResponse({ status: 'ok' });
            break;
          }

          case 'CLEAR_PAST_SAVED_SCHEDULES': {
            const deletedCount = await savedSchedulesRepo.clearPastSavedSchedules(
              message.payload.before_date_str
            );
            sendResponse({ status: 'ok', deleted_count: deletedCount });
            break;
          }

          case 'SET_TAB_OVERLAY_STATE': {
            const res = await setTabOverlayStateForTab(
              sender.tab?.id,
              Boolean(message.payload?.open)
            );
            sendResponse(res);
            break;
          }

          case 'GET_TAB_OVERLAY_STATE': {
            const res = await getTabOverlayState(sender.tab?.id);
            sendResponse(res);
            break;
          }
        }
      } catch (err: any) {
        console.error(`Error processing action ${message.action}:`, err);
        sendResponse({ error: err.message || 'Unknown error occurred in background script.' });
      }
    })();

    // Return true to indicate asynchronous response
    return true;
  });

  // Open or focus an active Matineer tab (standalone index.html or AMC overlay tab)
  chrome.action.onClicked.addListener(async () => {
    const appUrl = chrome.runtime.getURL('index.html');
    const standaloneTabs = await chrome.tabs.query({ url: `${appUrl}*` });

    const candidateTabs: chrome.tabs.Tab[] = [...standaloneTabs];

    if (candidateTabs.length === 0) {
      const overlayTabIds = await getOpenOverlayTabIds();
      for (const tabId of overlayTabIds) {
        try {
          const tab = await chrome.tabs.get(tabId);
          const url = tab?.url || '';
          let isOverlayHostUrl = false;
          if (url) {
            try {
              const parsed = new URL(url);
              isOverlayHostUrl =
                (parsed.origin === 'https://www.amctheatres.com' &&
                  isAmcShowtimesPath(parsed.pathname)) ||
                parsed.origin === 'https://queue.amctheatres.com';
            } catch {
              isOverlayHostUrl = false;
            }
          }
          if (tab?.id !== undefined && isOverlayHostUrl) {
            candidateTabs.push(tab);
          } else {
            await removeTabOverlayState(tabId);
          }
        } catch {
          // Tab no longer exists; prune stale entry
          await removeTabOverlayState(tabId);
        }
      }
    }

    if (candidateTabs.length > 0) {
      let targetTab = candidateTabs[0];
      try {
        const currentWindow = await chrome.windows.getLastFocused();
        const sameWindowTab = candidateTabs.find((t) => t.windowId === currentWindow.id);
        if (sameWindowTab) {
          targetTab = sameWindowTab;
        }
      } catch {
        // Fall back to candidateTabs[0] if no focused window is available
      }

      if (targetTab?.id !== undefined) {
        await chrome.tabs.update(targetTab.id, { active: true });
        if (targetTab.windowId !== undefined) {
          await chrome.windows.update(targetTab.windowId, { focused: true });
        }
        return;
      }
    }

    await chrome.tabs.create({ url: appUrl });
  });
});
