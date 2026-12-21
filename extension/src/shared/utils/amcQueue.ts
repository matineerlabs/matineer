export const AMC_ORIGIN = 'https://www.amctheatres.com';
export const AMC_SHOWTIMES_PATH_REGEX = /(?:^|\/)showtimes(?:\/|$)/i;
export const AMC_QUEUE_ERROR_MESSAGE = 'AMC waiting room active (Queue-it).';
export const AMC_BOT_BLOCK_ERROR_MESSAGE = 'AMC returned a bot challenge / block page';

export type AmcQueueReason = 'queue' | 'bot_challenge';

export class AmcQueueRequiredError extends Error {
  readonly showtimesUrl: string;
  readonly reason: AmcQueueReason;

  constructor(showtimesUrl: string, reason: AmcQueueReason = 'queue', message?: string) {
    super(
      message ??
        (reason === 'bot_challenge' ? AMC_BOT_BLOCK_ERROR_MESSAGE : AMC_QUEUE_ERROR_MESSAGE)
    );
    this.name = 'AmcQueueRequiredError';
    this.showtimesUrl = showtimesUrl;
    this.reason = reason;
  }
}

export function isAmcQueueUrl(responseUrl: string | undefined): boolean {
  if (!responseUrl) return false;
  try {
    const parsed = new URL(responseUrl);
    const host = parsed.hostname.toLowerCase();
    if (
      host.startsWith('queue.') ||
      host === 'queue-it.net' ||
      host.endsWith('.queue-it.net')
    ) {
      return true;
    }
    return parsed.searchParams.has('enqueuetoken');
  } catch {
    return /queue\.amctheatres\.com|queue-it\.net|enqueuetoken=/i.test(responseUrl);
  }
}

export function isAmcShowtimesUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl || isAmcQueueUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin !== AMC_ORIGIN) return false;
    return AMC_SHOWTIMES_PATH_REGEX.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function hasAmcShowtimesHtml(html: string): boolean {
  if (!html) return false;
  const lowerHtml = html.toLowerCase();
  return (
    lowerHtml.includes('id="showtime-results"') ||
    lowerHtml.includes("id='showtime-results'") ||
    lowerHtml.includes('showtime-result-filters') ||
    lowerHtml.includes('showtimesbytheatre') ||
    lowerHtml.includes('href="/movies/')
  );
}

export function isAmcQueueHtml(html: string): boolean {
  if (hasAmcShowtimesHtml(html)) return false;
  const lowerHtml = html.toLowerCase();
  return (
    lowerHtml.includes('queue-it') ||
    lowerHtml.includes('queue.amctheatres.com') ||
    lowerHtml.includes('globalsafetynet') ||
    lowerHtml.includes('enqueuetoken') ||
    lowerHtml.includes('waiting room') ||
    lowerHtml.includes('waiting-room') ||
    lowerHtml.includes('__cfwaitingroom') ||
    lowerHtml.includes('estimated wait') ||
    lowerHtml.includes('you are in line') ||
    lowerHtml.includes('virtual waiting')
  );
}

export function isAmcBotChallengeHtml(html: string): boolean {
  if (hasAmcShowtimesHtml(html)) return false;
  const lowerHtml = html.toLowerCase();
  if (
    html.includes('Incapsula') ||
    html.includes('distil_') ||
    lowerHtml.includes('cf-chl') ||
    lowerHtml.includes('challenge-platform') ||
    lowerHtml.includes('cf-browser-verification') ||
    lowerHtml.includes('pardon our interruption') ||
    lowerHtml.includes('just a moment...') ||
    lowerHtml.includes('g-recaptcha') ||
    lowerHtml.includes('h-captcha') ||
    lowerHtml.includes('awswaf') ||
    lowerHtml.includes('datadome') ||
    lowerHtml.includes('perimeterx') ||
    lowerHtml.includes('px-captcha') ||
    lowerHtml.includes('verify you are human') ||
    lowerHtml.includes('checking your browser') ||
    lowerHtml.includes('enable javascript and cookies')
  ) {
    return true;
  }

  const titleMatch = lowerHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/);
  const titleText = titleMatch?.[1] || '';
  return (
    titleText.includes('just a moment') ||
    titleText.includes('attention required') ||
    titleText.includes('access denied') ||
    titleText.includes('are you a robot') ||
    titleText.includes('human verification') ||
    titleText.includes('captcha')
  );
}
