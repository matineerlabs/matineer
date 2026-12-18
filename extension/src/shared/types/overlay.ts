import type { ShowtimesResponse } from './schemas';

export type MatineerSyncStateMessage = {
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

export type MatineerHostToIframeMessage = MatineerSyncStateMessage;

export type MatineerIframeToHostMessage =
  | { type: 'MATINEER_IFRAME_READY' }
  | { type: 'MATINEER_CLOSE_OVERLAY' }
  | { type: 'MATINEER_REQUEST_RESYNC' }
  | {
      type: 'MATINEER_NAVIGATE_AMC';
      payload: { theaterId: string; dateStr: string; url: string };
    };
