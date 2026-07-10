const EDITABLE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable=""]',
  '[contenteditable="true"]'
].join(',');

function isHTMLElement(value: unknown): value is HTMLElement {
  return value instanceof HTMLElement;
}

/**
 * Releases any browser-native text editing focus without touching Phaser's
 * pointer input. This is especially important on iPadOS: a removed input can
 * otherwise remain the keyboard target while the itch.io iframe is fullscreen.
 */
export function blurNativeTextEntry(): void {
  const active = document.activeElement;
  if (isHTMLElement(active) && active.matches(EDITABLE_SELECTOR)) {
    active.blur();
  }

  // A contenteditable selection can also keep Safari in text-entry mode.
  window.getSelection()?.removeAllRanges();
}

function focusGameCanvas(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
  if (!canvas) return;

  canvas.tabIndex = -1;
  try {
    canvas.focus({ preventScroll: true });
  } catch {
    canvas.focus();
  }
}

/**
 * Removes only Speed Mental's temporary Start-scene controls, then transfers
 * focus to the non-editable game canvas. It is safe to call repeatedly.
 */
export function removeStaleSpeedMentalInputs(): void {
  document.querySelectorAll<HTMLInputElement>('.sm-input').forEach((input) => {
    input.readOnly = true;
    input.disabled = true;
    input.tabIndex = -1;
    input.blur();
    input.remove();
  });

  document.querySelectorAll<HTMLElement>('.sm-input-overlay').forEach((overlay) => {
    overlay.remove();
  });

  blurNativeTextEntry();
  focusGameCanvas();

  // iPadOS can complete a keyboard dismissal one frame after DOM removal.
  window.requestAnimationFrame(() => {
    blurNativeTextEntry();
    focusGameCanvas();
  });
}

/** True when an event target is one of the intentional Start-scene fields. */
export function isSpeedMentalInputTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('.sm-input-overlay'));
}
