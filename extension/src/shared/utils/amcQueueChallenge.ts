export const QUEUE_CHALLENGE_SELECTOR = [
  'iframe[src*="captcha" i]',
  'iframe[src*="challenge" i]',
  'iframe[src*="turnstile" i]',
  '[id*="captcha" i]',
  '[class*="captcha" i]',
  '#challenge-container',
].join(', ');

function isElementVisible(el: Element): boolean {
  if (el.closest('[hidden], [aria-hidden="true"]')) {
    return false;
  }

  let current: Element | null = el;
  while (current && current.nodeType === 1) {
    const view = current.ownerDocument?.defaultView;
    const computed = view?.getComputedStyle ? view.getComputedStyle(current) : null;
    if (computed) {
      if (
        computed.display === 'none' ||
        computed.visibility === 'hidden' ||
        computed.visibility === 'collapse' ||
        computed.opacity === '0'
      ) {
        return false;
      }
    }
    const htmlEl = current as HTMLElement;
    if (htmlEl.style?.display === 'none' || htmlEl.style?.visibility === 'hidden') {
      return false;
    }
    current = current.parentElement;
  }

  if (typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }
  }

  return true;
}

export function hasVisibleQueueChallenge(doc: Document): boolean {
  try {
    const candidates = doc.querySelectorAll(QUEUE_CHALLENGE_SELECTOR);
    for (const el of candidates) {
      if (isElementVisible(el)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
