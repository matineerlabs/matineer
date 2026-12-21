import type {
  TheaterResponse,
  DateOptionResponse,
  MovieResponse,
  ShowingItemResponse,
  ShowtimesResponse,
  ScheduleResponse,
  TimelineItemResponse,
  BreakConfigSchema,
  PinnedShowingSchema,
  SavedScheduleResponse,
  SaveScheduleRequest,
} from '../../../shared/types/schemas';

export type Theater = TheaterResponse;
export type DateOption = DateOptionResponse;
export type Movie = MovieResponse;
export type ShowingItem = ShowingItemResponse;
export type Showing = ShowingItemResponse;
export type TimelineItem = TimelineItemResponse;
export type Schedule = ScheduleResponse;
export type BreakConfig = BreakConfigSchema;
export type PinnedShowing = PinnedShowingSchema;
export type SavedSchedule = SavedScheduleResponse;

export interface MetadataProgressState {
  isOpen: boolean;
  status: string;
  current: number;
  total: number;
  currentTitle?: string;
  title?: string;
  subtitle?: string;
  lastMovie?: string;
}

export interface MetadataErrorState {
  reason: 'invalid_key' | 'rate_limited';
  message: string;
}

export interface QueueWaitingState {
  phase: 'clearing' | 'manual_required';
  escalated: boolean;
  tabId: number | null;
  showtimesUrl: string;
  reason?: 'closed' | 'abandoned' | 'still_queued' | 'bot_challenge';
}

export type {
  ShowtimesResponse,
  ScheduleResponse,
  BreakConfigSchema,
  PinnedShowingSchema,
  SavedScheduleResponse,
  SaveScheduleRequest,
};
