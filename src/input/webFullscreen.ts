import { nativeDevice } from '@input/nativeDevice';

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export function isWebFullscreenSupported(): boolean {
  if (typeof document === 'undefined' || nativeDevice.isNativeAndroid()) return false;
  const el = document.documentElement as FullscreenElement;
  return (
    Boolean(document.fullscreenEnabled ?? true) &&
    (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function')
  );
}

export function isWebFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches
  );
}

export function isIosBrowserTab(): boolean {
  if (typeof navigator === 'undefined' || isStandalonePwa()) return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return isIos;
}

export async function enterWebFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined' || nativeDevice.isNativeAndroid()) return false;
  const el = document.documentElement as FullscreenElement;
  let ok = isWebFullscreenActive();
  if (!ok) {
    try {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        ok = true;
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
        ok = true;
      }
    } catch {
      ok = false;
    }
  }
  try {
    const orient = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
    await orient?.lock?.('landscape');
  } catch {
    // Orientation lock is optional and blocked on some browsers
  }
  return ok;
}

export async function toggleWebFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined' || nativeDevice.isNativeAndroid()) return false;
  const doc = document as FullscreenDocument;
  if (isWebFullscreenActive()) {
    try {
      if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen();
      else if (typeof doc.webkitExitFullscreen === 'function') await doc.webkitExitFullscreen();
    } catch {
      // Ignore
    }
    return false;
  }
  return enterWebFullscreen();
}
