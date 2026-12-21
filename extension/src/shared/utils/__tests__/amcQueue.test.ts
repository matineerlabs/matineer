import { describe, it, expect } from 'vitest';
import {
  AMC_BOT_BLOCK_ERROR_MESSAGE,
  AMC_QUEUE_ERROR_MESSAGE,
  AmcQueueRequiredError,
  hasAmcShowtimesHtml,
  isAmcBotChallengeHtml,
  isAmcQueueHtml,
  isAmcQueueUrl,
  isAmcShowtimesUrl,
} from '../amcQueue';

describe('amcQueue utilities', () => {
  describe('isAmcQueueUrl', () => {
    it('detects queue.amctheatres.com, queue-it.net, and enqueuetoken URLs', () => {
      expect(isAmcQueueUrl('https://queue.amctheatres.com/?c=amc')).toBe(true);
      expect(isAmcQueueUrl('https://amc.queue-it.net/?c=amc&e=event')).toBe(true);
      expect(
        isAmcQueueUrl(
          'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes?enqueuetoken=abc'
        )
      ).toBe(true);
    });

    it('returns false for normal AMC showtimes URLs and empty input', () => {
      expect(
        isAmcQueueUrl(
          'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-20'
        )
      ).toBe(false);
      expect(isAmcQueueUrl(undefined)).toBe(false);
      expect(isAmcQueueUrl('')).toBe(false);
    });
  });

  describe('isAmcShowtimesUrl', () => {
    it('returns true for non-queue www.amctheatres.com /showtimes URLs regardless of slug depth', () => {
      expect(
        isAmcShowtimesUrl(
          'https://www.amctheatres.com/movie-theatres/denver/amc-westminster-promenade-24/showtimes?date=2026-12-20'
        )
      ).toBe(true);
      expect(
        isAmcShowtimesUrl('https://www.amctheatres.com/theatres/amc-1/showtimes')
      ).toBe(true);
      expect(isAmcShowtimesUrl('https://queue.amctheatres.com/?c=amc')).toBe(false);
      expect(
        isAmcShowtimesUrl(
          'https://www.amctheatres.com/movie-theatres/denver/amc-1/showtimes?enqueuetoken=xyz'
        )
      ).toBe(false);
      expect(isAmcShowtimesUrl('https://www.amctheatres.com/movies/dune')).toBe(false);
      expect(
        isAmcShowtimesUrl('https://evil.example.com/movie-theatres/denver/amc-1/showtimes')
      ).toBe(false);
    });
  });

  describe('hasAmcShowtimesHtml', () => {
    it('detects AMC showtimes DOM markers', () => {
      expect(hasAmcShowtimesHtml('<div id="showtime-results"></div>')).toBe(true);
      expect(hasAmcShowtimesHtml("<div id='showtime-results'></div>")).toBe(true);
      expect(hasAmcShowtimesHtml('<form id="showtime-result-filters"></form>')).toBe(true);
      expect(hasAmcShowtimesHtml('<div class="ShowtimesByTheatre-film"></div>')).toBe(true);
      expect(hasAmcShowtimesHtml('<a href="/movies/dune-123">Dune</a>')).toBe(true);
      expect(hasAmcShowtimesHtml('<html><title>Just a moment...</title></html>')).toBe(false);
    });
  });

  describe('isAmcQueueHtml', () => {
    it('detects Queue-it and generic waiting-room markers in HTML without showtimes markup', () => {
      expect(
        isAmcQueueHtml('<html><script src="https://static.queue-it.net/script.js"></script></html>')
      ).toBe(true);
      expect(isAmcQueueHtml('<div>https://queue.amctheatres.com/wait</div>')).toBe(true);
      expect(isAmcQueueHtml('<script>window.globalsafetynet = {};</script>')).toBe(true);
      expect(isAmcQueueHtml('<a href="?enqueuetoken=123">Continue</a>')).toBe(true);
      expect(isAmcQueueHtml('<script>window.__cfWaitingRoom = true;</script>')).toBe(true);
      expect(isAmcQueueHtml('<p>You are in the virtual waiting room</p>')).toBe(true);
    });

    it('returns false when HTML contains valid AMC showtimes markup even if queue-it string appears in config', () => {
      const validHtml =
        '<div id="showtime-results"><script>const cfg = { queue: "queue-it" };</script></div>';
      expect(isAmcQueueHtml(validHtml)).toBe(false);
    });

    it('does not flag normal AMC HTML with Turnstile preload link', () => {
      const normalHtml =
        '<html><head><link rel="preload" href="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" as="script"/></head><body>Showtimes</body></html>';
      expect(isAmcQueueHtml(normalHtml)).toBe(false);
    });
  });

  describe('isAmcBotChallengeHtml', () => {
    it('detects concrete WAF / Cloudflare challenge markers', () => {
      expect(isAmcBotChallengeHtml('<html>Incapsula incident ID</html>')).toBe(true);
      expect(isAmcBotChallengeHtml('<script src="/distil_r_captcha.html"></script>')).toBe(true);
      expect(isAmcBotChallengeHtml('<div class="cf-chl-widget"></div>')).toBe(true);
      expect(
        isAmcBotChallengeHtml('<script src="/cdn-cgi/challenge-platform/h/b/"></script>')
      ).toBe(true);
      expect(isAmcBotChallengeHtml('<h1>Pardon Our Interruption</h1>')).toBe(true);
      expect(isAmcBotChallengeHtml('<html><title>Just a moment...</title></html>')).toBe(true);
      expect(isAmcBotChallengeHtml('<html><title>Captcha Verification</title></html>')).toBe(true);
      expect(isAmcBotChallengeHtml('<div class="g-recaptcha"></div>')).toBe(true);
      expect(isAmcBotChallengeHtml('<script src="/awswaf/challenge.js"></script>')).toBe(true);
      expect(isAmcBotChallengeHtml('<script>window.datadome = {};</script>')).toBe(true);
      expect(isAmcBotChallengeHtml('<p>Please verify you are human</p>')).toBe(true);
    });

    it('does not falsely flag legitimate AMC HTML mentioning reCaptcha or captchaSiteKey', () => {
      const legitHtml =
        '<html><script>window.__CONFIG__ = { captchaSiteKey: "abc", reCaptcha: true };</script><body>Hello</body></html>';
      expect(isAmcBotChallengeHtml(legitHtml)).toBe(false);

      const showtimesWithCaptchaKey =
        '<div id="showtime-results"><script>window.captchaSiteKey="xyz";</script></div>';
      expect(isAmcBotChallengeHtml(showtimesWithCaptchaKey)).toBe(false);
    });

    it('does not flag normal AMC HTML with Turnstile preload link', () => {
      const normalHtml =
        '<html><head><link rel="preload" href="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" as="script"/></head><body>Showtimes</body></html>';
      expect(isAmcBotChallengeHtml(normalHtml)).toBe(false);
    });
  });

  describe('AmcQueueRequiredError', () => {
    it('sets name, showtimesUrl, reason, and default messages', () => {
      const queueErr = new AmcQueueRequiredError(
        'https://www.amctheatres.com/movie-theatres/a/b/showtimes',
        'queue'
      );
      expect(queueErr.name).toBe('AmcQueueRequiredError');
      expect(queueErr.reason).toBe('queue');
      expect(queueErr.message).toBe(AMC_QUEUE_ERROR_MESSAGE);

      const botErr = new AmcQueueRequiredError(
        'https://www.amctheatres.com/movie-theatres/a/b/showtimes',
        'bot_challenge'
      );
      expect(botErr.reason).toBe('bot_challenge');
      expect(botErr.message).toBe(AMC_BOT_BLOCK_ERROR_MESSAGE);
    });
  });
});
