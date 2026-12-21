import { MovieDayStatus, UserMovieStatus } from '../../../shared/types/movie';
import { sendCommand } from "../../../shared/api/ipcClient";
import { AmcHtmlParser } from "../../../shared/utils/parser";
import { AmcQueueRequiredError } from "../../../shared/utils/amcQueue";
import type { AmcQueueStatusEvent } from "../../../shared/types/ipc";
import type {
  TheaterResponse,
  ShowtimesResponse,
  MovieResponse,
  ScheduleResponse,
  RemoteStatusResponse,
  TriggerExtensionUpdateResponse,
  SavedScheduleResponse,
  SaveScheduleRequest,
} from "../../../shared/types/schemas";
import type { BreakConfig, PinnedShowing } from "../types/api";

export async function fetchTheaters(): Promise<TheaterResponse[]> {
  return sendCommand("GET_THEATERS");
}

export async function fetchCachedShowtimes(
  theaterId: string,
  date: string
): Promise<ShowtimesResponse | null> {
  return sendCommand("GET_CACHED_SHOWTIMES", {
    theater_id: theaterId,
    date_str: date,
  });
}

export async function ingestAmcShowtimes(
  payload: {
    theater_id: string;
    theater_name: string;
    date_str: string;
    showtimes_url: string;
    movies: MovieResponse[];
  },
  signal?: AbortSignal
): Promise<ShowtimesResponse> {
  return sendCommand("INGEST_AMC_SHOWTIMES", payload, signal);
}

export async function parseAndIngestAmcHtml(
  params: {
    theaterId: string;
    theaterName: string;
    dateStr: string;
    showtimesUrl: string;
    html: string;
  },
  signal?: AbortSignal
): Promise<ShowtimesResponse> {
  const parser = new AmcHtmlParser();
  const movies = parser.parse(params.html);
  return ingestAmcShowtimes(
    {
      theater_id: params.theaterId,
      theater_name: params.theaterName,
      date_str: params.dateStr,
      showtimes_url: params.showtimesUrl,
      movies,
    },
    signal
  );
}

export interface FetchShowtimesParams {
  theaterId: string;
  theaterName: string;
  dateStr: string;
  showtimesUrl: string;
  forceRefresh?: boolean;
}

export async function fetchShowtimes(
  params: FetchShowtimesParams,
  signal?: AbortSignal
): Promise<ShowtimesResponse> {
  const { theaterId, theaterName, dateStr, showtimesUrl, forceRefresh } = params;

  if (!forceRefresh) {
    const cached = await fetchCachedShowtimes(theaterId, dateStr).catch(() => null);
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    if (cached && Array.isArray(cached.movies) && cached.movies.length > 0) {
      return cached;
    }
  }

  if (!showtimesUrl) {
    throw new Error(
      `Unable to locate showtimes URL for theater "${theaterName || theaterId}".`
    );
  }

  const result = await sendCommand("FETCH_AMC_HTML", { url: showtimesUrl }, signal);
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  if (result.status === "queue_required") {
    throw new AmcQueueRequiredError(result.showtimes_url || showtimesUrl, result.reason);
  }

  return parseAndIngestAmcHtml(
    {
      theaterId,
      theaterName,
      dateStr,
      showtimesUrl: result.showtimes_url || showtimesUrl,
      html: result.html,
    },
    signal
  );
}

export async function startAmcQueueTab(
  url: string,
  theaterId: string,
  dateStr: string,
  active: boolean = false
): Promise<{ success: boolean; tab_id?: number; reused?: boolean }> {
  return sendCommand("START_AMC_QUEUE_TAB", {
    url,
    theater_id: theaterId,
    date_str: dateStr,
    active,
  });
}

export async function focusAmcQueueTab(
  tabId?: number
): Promise<{ success: boolean }> {
  return sendCommand(
    "FOCUS_AMC_QUEUE_TAB",
    tabId !== undefined ? { tab_id: tabId } : {}
  );
}

export async function cancelAmcQueueTab(
  tabId?: number,
  closeTab: boolean = true
): Promise<{ success: boolean }> {
  return sendCommand("CANCEL_AMC_QUEUE_TAB", {
    ...(tabId !== undefined ? { tab_id: tabId } : {}),
    close_tab: closeTab,
  });
}

export function subscribeAmcQueueStatus(
  onEvent: (event: AmcQueueStatusEvent) => void
): () => void {
  if (typeof chrome === "undefined" || !chrome.runtime?.onMessage) {
    return () => {};
  }
  const listener = (message: any) => {
    if (message?.action !== "AMC_QUEUE_STATUS" || !message?.payload) return;
    onEvent(message.payload as AmcQueueStatusEvent);
  };
  chrome.runtime.onMessage.addListener(listener);
  return () => {
    chrome.runtime.onMessage.removeListener(listener);
  };
}

export async function verifyMdblistKey(
  apiKey: string
): Promise<{ valid: boolean; message: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { valid: false, message: "MDBList API key cannot be empty." };
  }

  try {
    const res = await fetch(
      `https://api.mdblist.com/imdb/movie/tt1375666?apikey=${encodeURIComponent(trimmed)}`
    );

    if (res.status === 401 || res.status === 403) {
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // ignore JSON parse failure
      }
      return {
        valid: false,
        message: data?.error || data?.message || "Invalid MDBList API key.",
      };
    }

    if (!res.ok) {
      return { valid: false, message: `MDBList returned HTTP error: ${res.status}` };
    }

    const data = await res.json();
    if (data && (data.title || data.ids || data.response === "True") && !data.error) {
      return { valid: true, message: "MDBList API key verified successfully!" };
    }

    return {
      valid: false,
      message: data?.error || data?.message || "Invalid MDBList API key.",
    };
  } catch (err: any) {
    return {
      valid: false,
      message: err?.message
        ? `Verification failed: ${err.message}`
        : "Network error verifying API key.",
    };
  }
}

export async function clearCache(
  target: "showtimes" | "metadata" | "all" = "showtimes"
): Promise<{
  success: boolean;
  target: string;
  cleared_showtimes?: number;
  cleared_metadata?: number;
  message: string;
}> {
  const res = await sendCommand("CLEAR_CACHE", { target });
  return {
    success: res.success,
    target: target,
    cleared_showtimes: res.cleared_showtimes || 0,
    cleared_metadata: res.cleared_metadata || 0,
    message: res.message
  };
}

let nextMetadataStreamId = 0;

export function subscribeMetadataStream(
  theaterId: string,
  date: string,
  mdblistApiKey?: string,
  onEvent?: (event: any) => void
): () => void {
  let isSubscribed = true;
  const streamId = `meta-${Date.now()}-${++nextMetadataStreamId}`;
  const listener = (message: any) => {
    if (!isSubscribed || message?.action !== 'METADATA_UPDATE') return;
    if (message.payload?.stream_id && message.payload.stream_id !== streamId) return;
    onEvent?.(message.payload);
  };

  chrome.runtime.onMessage.addListener(listener);

  sendCommand("SUBSCRIBE_METADATA", {
    theater_id: theaterId,
    date_str: date,
    mdblist_api_key: mdblistApiKey,
    stream_id: streamId,
  }).catch(e => console.error("Failed to start metadata stream", e));

  return () => {
    isSubscribed = false;
    chrome.runtime.onMessage.removeListener(listener);
    sendCommand("CANCEL_METADATA_STREAM", { stream_id: streamId }).catch(() => {});
  };
}

export async function updateMovieStatus(
  title: string,
  status: UserMovieStatus
): Promise<void> {
  await sendCommand("UPDATE_MOVIE_STATUS", {
    title,
    status,
  });
}

export async function resetMovieStatuses(
  status: UserMovieStatus
): Promise<number> {
  const res = await sendCommand("RESET_MOVIE_STATUSES", {
    status,
  });
  return res.count ?? 0;
}

export async function updateDaySelection(
  date_str: string,
  movie_title: string,
  status: MovieDayStatus,
  allowed_formats?: string[] | null
): Promise<void> {
  await sendCommand("UPDATE_DAY_SELECTION", {
    date_str,
    movie_title,
    status,
    ...(allowed_formats !== undefined ? { allowed_formats } : {}),
  });
}

export async function batchUpdateDay(date_str: string, movie_titles: string[], status: MovieDayStatus): Promise<void> {
  await sendCommand("BATCH_UPDATE_DAY_SELECTION", {
    date_str,
    movie_titles,
    status,
  });
}

export interface SolveParams {
  theater_id: string;
  date: string;
  num_movies: number;
  earliest_start: string;
  latest_end: string;
  trailer_min: number;
  min_wait_min: number;
  max_wait_min: number;
  breaks: BreakConfig[];
  movie_formats?: Record<string, string[]>;
  pinned_showing?: PinnedShowing;
  prefer_premium_formats?: boolean;
  movies?: MovieResponse[];
}

export async function solveSchedules(
  params: SolveParams,
  signal?: AbortSignal
): Promise<ScheduleResponse[]> {
  return sendCommand("SOLVE_SCHEDULES", params, signal);
}

export async function fetchRemoteStatus(
  forceRefresh: boolean = false
): Promise<RemoteStatusResponse> {
  return sendCommand("GET_REMOTE_STATUS", { force_refresh: forceRefresh });
}

export async function triggerExtensionUpdate(): Promise<TriggerExtensionUpdateResponse> {
  return sendCommand("TRIGGER_EXTENSION_UPDATE");
}

export async function fetchSavedSchedules(): Promise<SavedScheduleResponse[]> {
  return sendCommand("GET_SAVED_SCHEDULES");
}

export async function saveSchedule(req: SaveScheduleRequest): Promise<SavedScheduleResponse> {
  return sendCommand("SAVE_SCHEDULE", req);
}

export async function deleteSavedSchedule(id: string): Promise<void> {
  await sendCommand("DELETE_SAVED_SCHEDULE", { id });
}

export async function clearPastSavedSchedules(
  beforeDateStr: string
): Promise<{ status: string; deleted_count: number }> {
  return sendCommand("CLEAR_PAST_SAVED_SCHEDULES", { before_date_str: beforeDateStr });
}
