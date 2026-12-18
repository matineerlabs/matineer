import { describe, it, expect, vi } from 'vitest';
import { hasVisibleQueueChallenge } from '../amcQueueChallenge';

describe('hasVisibleQueueChallenge', () => {
  it('ignores hidden captcha placeholder containers', () => {
    const doc = new DOMParser().parseFromString(
      `
      <html><body>
        <div id="captcha-container" style="display: none;"></div>
        <div class="captcha-wrapper" hidden></div>
        <div style="display: none;"><iframe src="https://challenges.cloudflare.com/turnstile"></iframe></div>
      </body></html>
    `,
      'text/html'
    );

    expect(hasVisibleQueueChallenge(doc)).toBe(false);
  });

  it('ignores zero-size captcha elements', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body><div id="captcha-box"></div></body></html>`,
      'text/html'
    );
    const el = doc.querySelector('#captcha-box')!;
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      width: 0,
      height: 0,
      top: 0,
      left: 0,
      bottom: 0,
      right: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    expect(hasVisibleQueueChallenge(doc)).toBe(false);
  });

  it('returns true when a visible challenge iframe is present', () => {
    const doc = new DOMParser().parseFromString(
      `<html><body><iframe src="https://challenges.cloudflare.com/turnstile/v0/widget"></iframe></body></html>`,
      'text/html'
    );
    const iframe = doc.querySelector('iframe')!;
    vi.spyOn(iframe, 'getBoundingClientRect').mockReturnValue({
      width: 300,
      height: 65,
      top: 100,
      left: 100,
      bottom: 165,
      right: 400,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    expect(hasVisibleQueueChallenge(doc)).toBe(true);
  });
});
