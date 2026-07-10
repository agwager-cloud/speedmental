function isIPadOS(): boolean {
  const navigatorWithPlatform = navigator as Navigator & { platform?: string };
  return /iPad/i.test(navigator.userAgent)
    || (navigatorWithPlatform.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isEmbedded(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function safeModeUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.set('ipadSafe', '1');
  return url.toString();
}

/**
 * iPadOS WebKit can display its anti-phishing "typing in fullscreen" warning
 * after repeated canvas taps, even when the page contains no active text
 * input. itch.io launches mobile HTML5 games inside a fullscreen iframe, so
 * the reliable workaround is to open the exact game build as a normal
 * top-level browser tab before gameplay begins.
 */
export function showIPadSafeLaunchIfNeeded(): boolean {
  const alreadySafe = new URLSearchParams(window.location.search).get('ipadSafe') === '1';
  if (!isIPadOS() || !isEmbedded() || alreadySafe) return false;

  const overlay = document.createElement('div');
  overlay.id = 'ipad-safe-launch';
  overlay.innerHTML = `
    <div class="ipad-safe-card">
      <div class="ipad-safe-icon" aria-hidden="true">↗</div>
      <h1>iPad Safe Mode</h1>
      <p>Speed Mental needs to open in a normal browser tab on iPad. This avoids the iPadOS fullscreen typing warning during rapid keypad play.</p>
      <a class="ipad-safe-button" href="${safeModeUrl()}" target="_blank" rel="noopener noreferrer">OPEN SPEED MENTAL</a>
      <p class="ipad-safe-note">After the new tab opens, rotate to landscape and play normally. You may close this itch.io tab.</p>
    </div>
  `;
  document.body.appendChild(overlay);
  return true;
}

/**
 * A final defensive guard for direct links or installed web apps. It does not
 * control itch.io's parent frame, which is why the top-level safe launch above
 * is still required for embedded iPad play.
 */
export function installIPadFullscreenGuard(): void {
  if (!isIPadOS()) return;

  const leaveFullscreen = () => {
    const webkitDocument = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => void;
    };
    const active = document.fullscreenElement ?? webkitDocument.webkitFullscreenElement;
    if (!active) return;

    try {
      if (document.exitFullscreen) void document.exitFullscreen();
      else webkitDocument.webkitExitFullscreen?.();
    } catch {
      // The browser may reject an exit request while changing fullscreen state.
    }
  };

  document.addEventListener('fullscreenchange', leaveFullscreen);
  document.addEventListener('webkitfullscreenchange', leaveFullscreen);
  window.requestAnimationFrame(leaveFullscreen);
}
