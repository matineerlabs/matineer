import {
  AMCTheater,
  ShowtimesResponse,
  MovieResponse,
  UserMovieStatus,
  MovieDayStatus,
  SolveSchedulesRequest,
  ScheduleResponse,
  ClearCacheResponse,
  RemoteStatusResponse,
  TriggerExtensionUpdateResponse,
  SavedScheduleResponse,
  SaveScheduleRequest,
} from './schemas';

// --- Typed IPC Messages for chrome.runtime.sendMessage ---

// 1. Catalog & Showtimes
export type GetTheatersMessage = {
  action: 'GET_THEATERS';
};
export type GetTheatersResponse = AMCTheater[];

export type GetCachedShowtimesMessage = {
  action: 'GET_CACHED_SHOWTIMES';
  payload: {
    theater_id: string;
    date_str: string;
  };
};
export type GetCachedShowtimesResponse = ShowtimesResponse | null;

export type FetchAmcHtmlMessage = {
  action: 'FETCH_AMC_HTML';
  payload: {
    url: string;
  };
};
export type FetchAmcHtmlResponse =
  | { status: 'ok'; html: string; showtimes_url: string }
  | { status: 'queue_required'; reason: 'queue' | 'bot_challenge'; showtimes_url: string };

export type IngestAmcShowtimesMessage = {
  action: 'INGEST_AMC_SHOWTIMES';
  payload: {
    theater_id: string;
    theater_name: string;
    date_str: string;
    showtimes_url: string;
    movies: MovieResponse[];
  };
};
export type IngestAmcShowtimesResponse = ShowtimesResponse;

// 2. Metadata Stream
export type SubscribeMetadataMessage = {
  action: 'SUBSCRIBE_METADATA';
  payload: {
    theater_id: string;
    date_str: string;
    mdblist_api_key?: string;
    stream_id?: string;
  };
};
export type SubscribeMetadataResponse = { success: boolean };

export type CancelMetadataStreamMessage = {
  action: 'CANCEL_METADATA_STREAM';
  payload: {
    stream_id?: string;
  };
};
export type CancelMetadataStreamResponse = { success: boolean };

// 3. User Preferences & Selections
export type UpdateMovieStatusMessage = {
  action: 'UPDATE_MOVIE_STATUS';
  payload: {
    title: string;
    status: UserMovieStatus;
  };
};
export type UpdateMovieStatusResponse = { success: boolean };

export type ResetMovieStatusesMessage = {
  action: 'RESET_MOVIE_STATUSES';
  payload: {
    status: UserMovieStatus;
  };
};
export type ResetMovieStatusesResponse = { success: boolean; count: number };

export type UpdateDaySelectionMessage = {
  action: 'UPDATE_DAY_SELECTION';
  payload: {
    date_str: string;
    movie_title: string;
    status: MovieDayStatus;
    allowed_formats?: string[] | null;
  };
};
export type UpdateDaySelectionResponse = { success: boolean };

export type BatchUpdateDaySelectionMessage = {
  action: 'BATCH_UPDATE_DAY_SELECTION';
  payload: {
    date_str: string;
    movie_titles: string[];
    status: MovieDayStatus;
  };
};
export type BatchUpdateDaySelectionResponse = { success: boolean };

// 4. Solver
export type SolveSchedulesMessage = {
  action: 'SOLVE_SCHEDULES';
  payload: SolveSchedulesRequest;
};
export type SolveSchedulesResponse = ScheduleResponse[];

// 5. Cache
export type ClearCacheMessage = {
  action: 'CLEAR_CACHE';
  payload: { target: string };
};
export type ClearCacheResponsePayload = ClearCacheResponse;

// 6. Remote Status & Self-Updater
export type GetRemoteStatusMessage = {
  action: 'GET_REMOTE_STATUS';
  payload: { force_refresh?: boolean };
};
export type GetRemoteStatusResponse = RemoteStatusResponse;

export type TriggerExtensionUpdateMessage = {
  action: 'TRIGGER_EXTENSION_UPDATE';
};
export type TriggerExtensionUpdateResponsePayload = TriggerExtensionUpdateResponse;

// 7. Saved Schedules
export type GetSavedSchedulesMessage = {
  action: 'GET_SAVED_SCHEDULES';
};
export type GetSavedSchedulesResponse = SavedScheduleResponse[];

export type SaveScheduleMessage = {
  action: 'SAVE_SCHEDULE';
  payload: SaveScheduleRequest;
};
export type SaveScheduleResponsePayload = SavedScheduleResponse;

export type DeleteSavedScheduleMessage = {
  action: 'DELETE_SAVED_SCHEDULE';
  payload: { id: string };
};
export type DeleteSavedScheduleResponse = { status: string };

export type ClearPastSavedSchedulesMessage = {
  action: 'CLEAR_PAST_SAVED_SCHEDULES';
  payload: { before_date_str: string };
};
export type ClearPastSavedSchedulesResponse = { status: string; deleted_count: number };

// 8. AMC Waiting Room Queue Tab
export type StartAmcQueueTabMessage = {
  action: 'START_AMC_QUEUE_TAB';
  payload: {
    url: string;
    theater_id: string;
    date_str: string;
    active?: boolean;
  };
};
export type StartAmcQueueTabResponse = {
  success: boolean;
  tab_id?: number;
  reused?: boolean;
};

export type FocusAmcQueueTabMessage = {
  action: 'FOCUS_AMC_QUEUE_TAB';
  payload: {
    tab_id?: number;
  };
};
export type FocusAmcQueueTabResponse = { success: boolean };

export type CancelAmcQueueTabMessage = {
  action: 'CANCEL_AMC_QUEUE_TAB';
  payload: {
    tab_id?: number;
    close_tab?: boolean;
    only_if_inactive?: boolean;
  };
};
export type CancelAmcQueueTabResponse = { success: boolean };

export type AmcQueueStatusEvent = {
  status: 'cleared' | 'closed' | 'abandoned';
  theater_id: string;
  date_str: string;
  tab_id: number;
  html?: string;
  showtimes_url?: string;
};

// Union of all possible IPC Messages requested by the frontend
export type IpcMessage =
  | GetTheatersMessage
  | GetCachedShowtimesMessage
  | FetchAmcHtmlMessage
  | IngestAmcShowtimesMessage
  | SubscribeMetadataMessage
  | CancelMetadataStreamMessage
  | UpdateMovieStatusMessage
  | ResetMovieStatusesMessage
  | UpdateDaySelectionMessage
  | BatchUpdateDaySelectionMessage
  | SolveSchedulesMessage
  | ClearCacheMessage
  | GetRemoteStatusMessage
  | TriggerExtensionUpdateMessage
  | GetSavedSchedulesMessage
  | SaveScheduleMessage
  | DeleteSavedScheduleMessage
  | ClearPastSavedSchedulesMessage
  | StartAmcQueueTabMessage
  | FocusAmcQueueTabMessage
  | CancelAmcQueueTabMessage;

// Helper Type for Return mapping
export type IpcResponse<T extends IpcMessage['action']> =
  T extends 'GET_THEATERS' ? GetTheatersResponse :
  T extends 'GET_CACHED_SHOWTIMES' ? GetCachedShowtimesResponse :
  T extends 'FETCH_AMC_HTML' ? FetchAmcHtmlResponse :
  T extends 'INGEST_AMC_SHOWTIMES' ? IngestAmcShowtimesResponse :
  T extends 'SUBSCRIBE_METADATA' ? SubscribeMetadataResponse :
  T extends 'CANCEL_METADATA_STREAM' ? CancelMetadataStreamResponse :
  T extends 'UPDATE_MOVIE_STATUS' ? UpdateMovieStatusResponse :
  T extends 'RESET_MOVIE_STATUSES' ? ResetMovieStatusesResponse :
  T extends 'UPDATE_DAY_SELECTION' ? UpdateDaySelectionResponse :
  T extends 'BATCH_UPDATE_DAY_SELECTION' ? BatchUpdateDaySelectionResponse :
  T extends 'SOLVE_SCHEDULES' ? SolveSchedulesResponse :
  T extends 'CLEAR_CACHE' ? ClearCacheResponsePayload :
  T extends 'GET_REMOTE_STATUS' ? GetRemoteStatusResponse :
  T extends 'TRIGGER_EXTENSION_UPDATE' ? TriggerExtensionUpdateResponsePayload :
  T extends 'GET_SAVED_SCHEDULES' ? GetSavedSchedulesResponse :
  T extends 'SAVE_SCHEDULE' ? SaveScheduleResponsePayload :
  T extends 'DELETE_SAVED_SCHEDULE' ? DeleteSavedScheduleResponse :
  T extends 'CLEAR_PAST_SAVED_SCHEDULES' ? ClearPastSavedSchedulesResponse :
  T extends 'START_AMC_QUEUE_TAB' ? StartAmcQueueTabResponse :
  T extends 'FOCUS_AMC_QUEUE_TAB' ? FocusAmcQueueTabResponse :
  T extends 'CANCEL_AMC_QUEUE_TAB' ? CancelAmcQueueTabResponse :
  never;
