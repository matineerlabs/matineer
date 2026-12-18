# Matineer Full-Viewport AMC Overlay Design Spec

**Status:** Ready for Implementation  
**Target Area:** `extension/` (Chrome MV3 / WXT)  
**Goal:** Replace background `fetch()` scraping during normal use with a full-viewport Matineer overlay mounted directly over the real AMC showtimes page. Users experience the exact same Matineer UI (including Favorite Theaters, nationwide Theater Search, and Date Picker) with a top-right `[X]` button to peek at the real AMC page underneath, while completely eliminating Cloudflare `403`s and Queue-it error screens.

---

## 1. Architecture Summary

Instead of fetching AMC HTML from `background.ts` (which lacks browser navigation context and trips Cloudflare Bot Management `403`s and Queue-it redirects):

1. **Entry (`index.html`):** Clicking the Matineer toolbar icon opens `index.html` just like today.
2. **Picking Theater + Date:** Once both a Theater and Date are selected, `index.html` marks the current tab as overlay-active in `chrome.storage.session` (`SET_TAB_OVERLAY_STATE({ open: true })`) and navigates the tab to the real AMC showtimes URL:
   `https://www.amctheatres.com/movie-theatres/<city>/<theater-slug>/showtimes?date=YYYY-MM-DD`.
3. **Queue-it / Cloudflare handled organically:** Because it is a real top-level tab navigation, if AMC redirects to `queue.amctheatres.com`, the overlay does not mount there. The user clears the waiting room normally, AMC redirects back to `www.amctheatres.com/.../showtimes?date=...`, and `chrome.storage.session` (keyed by `tabId`) still has `open: true`.
4. **Full-viewport auto-overlay:** `amc.content.ts` runs on `www.amctheatres.com/.../showtimes`, queries `GET_TAB_OVERLAY_STATE`, sees `open: true`, and immediately mounts a full-viewport (`position: fixed; inset: 0`) Shadow DOM `<iframe>` loading `chrome.runtime.getURL('index.html?mode=overlay')`.
5. **Live DOM parsing:** `amc.content.ts` parses the already-hydrated AMC DOM directly via `AmcHtmlParser.parseDocument(document)`, sends `INGEST_AMC_SHOWTIMES` to `background.ts` (to persist cache and enrich with user preferences + cached ratings), and pushes `MATINEER_SYNC_STATE` to the iframe via `window.postMessage`.
6. **Switching Theater or Date inside the overlay:**
   - **Fast path (zero-reload SPA switch):** When switching Date (or a nearby theater already in AMC's native `<select>`), `amc.content.ts` updates AMC's `<select>` element and dispatches a `change` event so Next.js updates `#showtime-results` in place without reloading the tab or remounting the iframe.
   - **Fallback path (full navigation):** For out-of-area theaters or dates not in AMC's dropdown, `amc.content.ts` navigates `window.location.href = targetUrl`. Because `open: true` remains set for that `tabId` in `chrome.storage.session`, the overlay automatically re-opens on load.
7. **Peeking at AMC (`[X]`):** Clicking the small `[X]` button in Matineer's top-right header (or pressing `Escape` when no modal is open) sets `open: false` and hides the overlay, revealing the exact AMC theater + date page underneath along with a floating **"Return to Matineer"** button.
8. **Normal AMC browsing (opt-in):** Users who browse `www.amctheatres.com/.../showtimes` directly without launching Matineer first have `open: false` and are **never** auto-overlaid; they simply see an unobtrusive **"Plan with Matineer"** button near the top of `<main id="showtime-results">`.

---

## 2. User Experience & UI Details

### 2.1 Full Original UI Preserved
- **Left Sidebar (`Sidebar.tsx`) stays completely intact:** Keep Brand Header, `<TheaterSelector>` (with Favorites & nationwide search), `<DateSelector>`, `<MarathonControls>`, and `<BreakConfigurator>`.
- **Top Header Bar (`App.tsx`)**:
  - In overlay mode (`?mode=overlay`), add a compact **`[X]`** button at the far right of the top header row (after `About & Legal`) with `title="Show AMC page underneath"` and `aria-label="Show AMC page underneath"`.
  - Clicking `[X]` posts `MATINEER_CLOSE_OVERLAY` to `window.parent`.
- **MoviesTab (`MoviesTab.tsx`)**:
  - In overlay mode, "Refresh Showtimes" posts `MATINEER_REQUEST_RESYNC` to re-parse the live DOM instead of triggering a background `fetch()`.
  - While AMC's page is hydrating (`isLoading: true`), show Matineer's existing `MoviesTabSkeleton`.
  - If AMC's native `movie` or `premiumOffering` filter is non-default on the host page, display a subtle info banner noting that AMC page filters are active.
- **Standalone Launcher (`index.html` without `?mode=overlay`)**:
  - Opens when clicking the extension toolbar icon.
  - Shows Quick Start, Saved Schedules, Settings, Theater Picker, and Date Picker.
  - As soon as both `theaterId` and `selectedDate` are set (e.g., user picks a date for their saved theater, picks a new theater + date, or clicks "Open in Planner" from Saved Schedules), instead of running background `fetchShowtimes()`, it builds the AMC showtimes URL, calls `SET_TAB_OVERLAY_STATE({ open: true })`, and sets `window.location.href = url`.
  - **Keep `GET_SHOWTIMES` and `offscreen.html` intact in the codebase** for now (do not delete them in this PR; existing unit tests continue to pass).

### 2.2 Shadow DOM Overlay & Trigger (`amc.content.ts`)
- **Overlay Container (Open State):**
  - `position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 2147483640; background: #0b0f19;` (dark backdrop prevents white flash while iframe loads).
  - Locks host page scroll while open (`document.documentElement.style.overflow = 'hidden'`, restored cleanly on close).
  - Contains `<iframe src="chrome-extension://<id>/index.html?mode=overlay" style="width:100%;height:100%;border:none;display:block;">`.
- **Trigger Button (Closed State on `/showtimes`):**
  - Compact, high-contrast button inside a Shadow DOM host near the top of `<main id="showtime-results">` (e.g., Matineer icon + `"Plan Marathon with Matineer"` + live movie count badge once parsed).
  - Clicking it calls `SET_TAB_OVERLAY_STATE({ open: true })` and opens the overlay immediately with the already-parsed showtimes.

---

## 3. Verified AMC DOM Structure

Verified against live AMC showtimes HTML (`www.amctheatres.com/movie-theatres/.../showtimes`):

```html
<body class="relative bg-black text-white ...">
  <div class="flex h-[100dvh] flex-col">
    <header class="bg-checkout-black flex flex-col border-b border-gray-700 ...">
      <form id="showtime-result-filters" aria-label="Showtime Result Filters" aria-controls="showtime-results">
        <label aria-label="Theatre Filter"><select name="theatre">...</select></label>
        <label aria-label="Date Filter"><select name="date">...</select></label>
        <label aria-label="Movie Filter"><select name="movie">...</select></label>
        <label aria-label="Premium Offering Filter"><select name="premiumOffering">...</select></label>
      </form>
    </header>

    <main id="showtime-results" class="relative flex-1 overflow-auto"
          aria-label="Filtered Showtime Results"
          aria-describedby="showtime-result-filters">
      <!-- Loading skeletons while hydrating: [role="status"][aria-label="Loading"] -->
      <!-- Hydrated movie cards & showtime links -->
    </main>
  </div>
</body>
```

### Page Context Extraction Rules
1. **`theater_id` (slug)**:
   - Primary: Extract from `window.location.pathname` using `/^\/movie-theatres\/[^/]+\/([^/]+)\/showtimes/i`, normalized with `resolveTheaterId()`.
   - Fallback: `document.querySelector<HTMLSelectElement>('form#showtime-result-filters select[name="theatre"]')?.value`.
2. **`theater_name`**:
   - Primary: `select[name="theatre"]?.selectedOptions[0]?.textContent?.trim()`.
   - Fallback: Lookup `theater_id` in `amc_theaters.json`, or humanize the slug.
3. **`date_str` (`YYYY-MM-DD`)**:
   - Primary: `new URLSearchParams(window.location.search).get('date')` if it matches `/^\d{4}-\d{2}-\d{2}$/`.
   - Secondary: `select[name="date"]?.value` (when non-empty and matches `YYYY-MM-DD`).
   - Fallback: Local today in `YYYY-MM-DD` (AMC uses `value=""` for "Today").
4. **`amc_filters_active` (boolean)**:
   - `true` if `select[name="movie"]?.value` or `select[name="premiumOffering"]?.value` is non-empty (excluding any `"all"` sentinel).

### Fast-Path SPA Switching via Native `<select>`
When the iframe sends `MATINEER_NAVIGATE_AMC` (`{ theaterId, dateStr, url }`):
1. If `theaterId === currentTheaterId` (date-only switch):
   - Look up `select[name="date"]`. Match option value `dateStr` (or `""` if `dateStr === todayStr`).
   - If found, set `select.value` using the native `HTMLSelectElement.prototype.value` setter (so React's controlled input tracker sees the change!) and dispatch `new Event('change', { bubbles: true })`.
   - Immediately post `isLoading: true` to the iframe and let the `MutationObserver` pick up the newly hydrated showtimes.
2. Otherwise (or if the target option is not in AMC's `<select>`):
   - Ensure `SET_TAB_OVERLAY_STATE({ open: true })` is set, then navigate `window.location.href = url`.

---

## 4. Architecture & Data Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Launch as index.html (Launcher)
    participant BG as background.ts (SW + chrome.storage.session + Dexie)
    participant AMC as www.amctheatres.com (amc.content.ts)
    participant UI as index.html?mode=overlay (Full-Screen Iframe)

    User->>Launch: Clicks extension icon, picks Theater + Date
    Launch->>BG: SET_TAB_OVERLAY_STATE({ open: true })
    Launch->>AMC: window.location.href = AMC showtimes URL
    Note over AMC: If Queue-it triggers, user clears queue.amctheatres.com & returns
    AMC->>BG: GET_TAB_OVERLAY_STATE (keyed by sender.tab.id)
    BG-->>AMC: { open: true }
    AMC->>UI: Mount full-viewport Shadow DOM iframe (inset: 0)
    AMC->>AMC: Wait for #showtime-results to settle (350ms) + parseDocument(document)
    AMC->>BG: INGEST_AMC_SHOWTIMES
    BG-->>AMC: Enriched ShowtimesResponse
    AMC->>UI: postMessage(MATINEER_SYNC_STATE)
    UI->>BG: SUBSCRIBE_METADATA (MDBList ratings stream, unchanged)
    UI->>BG: SOLVE_SCHEDULES / UPDATE_DAY_SELECTION / SAVE_SCHEDULE (unchanged)
```

### Key Architectural Properties
- **Zero new permissions**: `chrome.storage.session` is included under the existing `storage` permission; `sender.tab.id` is provided automatically on `chrome.runtime.onMessage` without requiring the `tabs` permission.
- **Zero CORS & no IndexedDB partitioning risk**: The `<iframe>` runs on `chrome-extension://<id>`, and all Dexie/IndexedDB repos live in `background.ts`.
- **Tab-scoped isolation**: `chrome.storage.session` tracks overlay state per `tabId` (cleaned up on `chrome.tabs.onRemoved`), and `window.postMessage` is strictly scoped to each tab's own `iframe.contentWindow`.
- **MV3 Isolated World SPA Navigation**: Detect Next.js SPA route changes using `window.navigation?.addEventListener('navigatesuccess', ...)` + `popstate` + `hashchange` + URL diff check inside `MutationObserver` (since isolated-world content scripts cannot monkey-patch page-world `history.pushState`).

---

## 5. IPC & Message Contracts

### 5.1 New Background Actions (`extension/src/shared/types/ipc.ts`)

```ts
export type IngestAmcShowtimesMessage = {
  action: 'INGEST_AMC_SHOWTIMES';
  payload: {
    theater_id: string;
    theater_name: string;
    date_str: string;
    showtimes_url: string;
    movies: MovieResponse[];
    amc_filters_active?: boolean;
  };
};
export type IngestAmcShowtimesResponse = ShowtimesResponse;

export type SetTabOverlayStateMessage = {
  action: 'SET_TAB_OVERLAY_STATE';
  payload: { open: boolean };
};
export type SetTabOverlayStateResponse = { open: boolean };

export type GetTabOverlayStateMessage = {
  action: 'GET_TAB_OVERLAY_STATE';
};
export type GetTabOverlayStateResponse = { open: boolean };
```

**Background behavior:**
- `INGEST_AMC_SHOWTIMES` -> `ingestShowtimesService(payload)` in `showtimesService.ts`:
  - Normalizes `theater_id` via `resolveTheaterId()`.
  - Saves to `cacheRepo.saveShowtimes('amc', theater_id, date_str, ...)` **only if** `movies.length > 0 && !payload.amc_filters_active`.
  - Runs `enrichMoviesWithPreferences(movies, date_str)` and returns `ShowtimesResponse`.
- `SET_TAB_OVERLAY_STATE` / `GET_TAB_OVERLAY_STATE`:
  - Uses `sender.tab?.id` to read/write a map (`Record<string, boolean>`) in `chrome.storage.session` under key `matineer_overlay_tabs`.
  - `chrome.tabs.onRemoved.addListener(tabId => ...)` removes closed tabs from `matineer_overlay_tabs`.
- `chrome.action.onClicked`:
  - Keeps existing behavior of focusing an open `index.html` tab or creating a new `index.html` tab. (Optional enhancement: if no `index.html` tab exists, check if a tab in `matineer_overlay_tabs` is still open and focus it before creating a new tab.)

### 5.2 Content Script <-> Iframe (`extension/src/shared/types/overlay.ts`)

Validate `event.origin` on both sides (`chrome-extension://<id>` on content script; `https://www.amctheatres.com` on iframe) and `event.source === iframe.contentWindow`:

- **Content Script -> Iframe**:
  ```ts
  type MatineerSyncStateMessage = {
    type: 'MATINEER_SYNC_STATE';
    payload: {
      theaterId: string;
      theaterName: string;
      dateStr: string;
      showtimesUrl: string;
      isLoading: boolean;
      amcFiltersActive: boolean;
      showtimes: ShowtimesResponse | null;
      error?: string | null;
    };
  };
  ```
- **Iframe -> Content Script**:
  ```ts
  type MatineerIframeToHostMessage =
    | { type: 'MATINEER_IFRAME_READY' }
    | { type: 'MATINEER_CLOSE_OVERLAY' }
    | { type: 'MATINEER_REQUEST_RESYNC' }
    | {
        type: 'MATINEER_NAVIGATE_AMC';
        payload: {
          theaterId: string;
          dateStr: string;
          url: string;
        };
      };
  ```

---

## 6. Manifest / WXT Config Changes

Update `extension/wxt.config.ts` to expose `index.html` and its built assets exclusively to `https://www.amctheatres.com/*`:

```ts
web_accessible_resources: [
  {
    resources: ['index.html', 'chunks/*', 'assets/*', 'icon/*'],
    matches: ['https://www.amctheatres.com/*'],
  }
],
```

**Permissions:** No changes to `permissions` or `host_permissions`.

---

## 7. Implementation Workstreams

### Workstream A: Shared Parser, IPC Types & Background Services
- `extension/src/shared/utils/parser.ts`:
  - Extract `parseDocument(doc: Document | Element): MovieResponse[]` from `parse(html: string)` so both live DOM and string HTML share identical parsing logic.
- `extension/src/shared/types/ipc.ts` & `extension/src/shared/types/overlay.ts`:
  - Add `INGEST_AMC_SHOWTIMES`, `SET_TAB_OVERLAY_STATE`, and `GET_TAB_OVERLAY_STATE` to `IpcMessage` / `IpcResponse`.
  - Add typed `postMessage` contracts in `overlay.ts`.
- `extension/src/shared/services/showtimesService.ts`:
  - Add `ingestShowtimesService(params)` reusing `enrichMoviesWithPreferences` and `cacheRepo.saveShowtimes`.
  - Leave `getShowtimesService` intact.
- `extension/src/entrypoints/background.ts`:
  - Handle `INGEST_AMC_SHOWTIMES`, `SET_TAB_OVERLAY_STATE`, and `GET_TAB_OVERLAY_STATE`.
  - Clean up `matineer_overlay_tabs` in `chrome.tabs.onRemoved`.
- **Tests**: Unit tests for `AmcHtmlParser.parseDocument()` and `ingestShowtimesService()` (including verifying `amc_filters_active: true` skips cache writes).

### Workstream B: Content Script & Manifest
- `extension/wxt.config.ts`:
  - Add `web_accessible_resources` for `https://www.amctheatres.com/*`.
- `extension/src/entrypoints/amc.content.ts`:
  - `defineContentScript({ matches: ['*://www.amctheatres.com/*'], runAt: 'document_start', ... })`.
  - On matching `/movie-theatres/<city>/<slug>/showtimes` routes:
    - Immediately query `GET_TAB_OVERLAY_STATE`. If `open: true`, mount the full-viewport Shadow DOM overlay + dark backdrop right away so AMC never flashes.
    - When `open: false`, wait for DOM ready and inject the unobtrusive trigger button near the top of `<main id="showtime-results">`.
  - SPA navigation watcher (`window.navigation` + `popstate` + `hashchange` + URL diff check).
  - Debounced (`350ms`) `MutationObserver` on `#showtime-results` (waiting for `[role="status"][aria-label="Loading"]` skeletons to clear, with a 5s fallback timeout for genuinely empty dates):
    - Parses live DOM via `parser.parseDocument(document)`, deduplicates via lightweight fingerprint (`theaterId|dateStr|movies.length|totalShowings|filtersActive`), calls `INGEST_AMC_SHOWTIMES`, and posts `MATINEER_SYNC_STATE` to the iframe.
  - Handles `MATINEER_IFRAME_READY`, `MATINEER_CLOSE_OVERLAY` (sets `open: false`, hides overlay, restores host scroll), `MATINEER_REQUEST_RESYNC`, `MATINEER_NAVIGATE_AMC` (fast-path native `<select>` SPA switch with `window.location.href` fallback), and `Escape` key.
- **Tests**: Unit tests for URL/context extraction helpers, fingerprinting, and SPA select-matching logic.

### Workstream C: Launcher Navigation & Overlay Mode in React App (`index`)
- `extension/src/entrypoints/index/api/client.ts`:
  - Add `setTabOverlayState(open: boolean)` helper wrapping `SET_TAB_OVERLAY_STATE`.
- `extension/src/entrypoints/index/App.tsx`:
  - Detect `const isOverlayMode = new URLSearchParams(window.location.search).get('mode') === 'overlay'`.
  - **In launcher mode (`!isOverlayMode`):**
    - When both `theaterId` and `selectedDate` are selected (and a valid AMC showtimes URL exists in `theaters`), call `await setTabOverlayState(true)` and navigate `window.location.href = targetUrl` instead of scraping in the background.
    - Persist `STORAGE_KEYS.THEATER_ID` before navigating so the user's theater preference stays saved.
  - **In overlay mode (`isOverlayMode`):**
    - Listen for `MATINEER_SYNC_STATE` from `window.parent` (validating `event.origin === 'https://www.amctheatres.com'`) and send `MATINEER_IFRAME_READY` on mount.
    - Keep `<Sidebar>` intact (including Theater & Date pickers).
    - Route `handleSelectTheater`, `handleSelectDate`, and `handleOpenSavedInPlanner` to post `MATINEER_NAVIGATE_AMC` (`{ theaterId, dateStr, url }`) to `window.parent` (updating `STORAGE_KEYS.THEATER_ID` when theater changes).
    - Render the compact `[X]` close button at the far right of the top header row (posting `MATINEER_CLOSE_OVERLAY`) and handle `Escape` when no modal is open.
    - Route `MoviesTab` refresh to post `MATINEER_REQUEST_RESYNC`.
- `extension/src/entrypoints/index/hooks/useShowtimes.ts`:
  - Support an overlay/external data mode where `useShowtimes` accepts pushed `ShowtimesResponse` + `isLoading` state instead of calling `fetchShowtimes()`, while preserving `startMetadataStream()` for MDBList ratings and movie preference sanitization.
- `extension/src/entrypoints/index/components/movies/MoviesTab.tsx`:
  - Accept optional `isOverlayMode?: boolean` and `amcFiltersActive?: boolean`.
  - Show a subtle info banner when `amcFiltersActive` is true.
- **Tests**: Update/add unit tests for `useShowtimes` overlay mode and `MoviesTab` overlay banner/states.

---

## 8. Edge Cases & Verification Checklist

### Edge Cases to Handle
1. **Queue-it redirect during navigation:** Tab detours `www.amctheatres.com` -> `queue.amctheatres.com` -> `www.amctheatres.com`. Overlay stays hidden on `queue.amctheatres.com`, then auto-opens upon return because `matineer_overlay_tabs[tabId]` persists in `chrome.storage.session`.
2. **Fast-path `<select>` switch vs React controlled inputs:** Use `Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, targetValue)` followed by `select.dispatchEvent(new Event('change', { bubbles: true }))` so Next.js/React recognizes the programmatic selection. If the URL/DOM does not begin updating within ~500ms, fall back to `window.location.href = url`.
3. **Multiple AMC tabs open simultaneously:** `matineer_overlay_tabs` is keyed by `tabId` and `postMessage` is scoped to each tab's own `iframe.contentWindow`.
4. **AMC shows 0 movies (unposted future date):** After skeletons clear (or 5s fallback timeout), emit `isLoading: false` with `movies: []` so Matineer shows "No showtimes found" instead of an infinite spinner.
5. **Navigating away from `/showtimes`** (e.g., clicking a checkout link or AMC logo after closing overlay): Content script hides/unmounts the overlay and trigger button cleanly, and clears `open: false` for the tab.

### Verification Plan
1. `npx tsc -p extension/tsconfig.json --noEmit` passes with 0 errors.
2. `npm test` (Vitest suite) passes all existing + new unit tests.
3. `npm run build` succeeds and `extension/.output/chrome-mv3/manifest.json` includes `content_scripts` (`run_at: "document_start"`) and `web_accessible_resources`.
4. Manual smoke test:
   - Click Matineer toolbar icon -> pick Theater + Date -> tab navigates to AMC and full-viewport Matineer overlay opens automatically with showtimes loaded (zero 403 / Queue-it errors).
   - Click `[X]` in top-right (or press `Escape`) -> reveals the exact AMC theater + date page underneath, with a button to return to Matineer.
   - Switch Date in Matineer's left sidebar -> zero-reload SPA update inside overlay.
   - Switch to an out-of-area Theater in Matineer's left sidebar -> tab navigates to that theater and overlay auto-reopens seamlessly.
   - Clear the Queue-it cookie and pick a date -> user clears AMC's waiting room naturally, lands back on AMC, and Matineer auto-opens.
   - Open `www.amctheatres.com/.../showtimes` directly in a fresh tab -> does NOT auto-open; shows the opt-in trigger button near top of movie list.
