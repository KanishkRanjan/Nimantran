export const REDUCE = '(prefers-reduced-motion: reduce)';
export const SMALL = '(max-width: 720px)';

export function canDraw3d(doc = globalThis.document) {
  try {
    const canvas = doc.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function pickMotion({ media, webgl }) {
  if (typeof media !== 'function') return 'still';
  if (media(REDUCE).matches) return 'still';
  return webgl() ? 'moving' : 'still';
}

export const clamp01 = n => Math.min(1, Math.max(0, n));

export function progressAt(y, anchors, stops) {
  if (!anchors.length) return 0;
  if (y <= anchors[0]) return stops[0];
  for (let i = 1; i < anchors.length; i++) {
    if (y <= anchors[i]) {
      const span = anchors[i] - anchors[i - 1];
      const t = span > 0 ? (y - anchors[i - 1]) / span : 1;
      return stops[i - 1] + (stops[i] - stops[i - 1]) * t;
    }
  }
  return stops[anchors.length - 1];
}

export function tiltFor(rectTop, rectHeight, viewport) {
  const centre = rectTop + rectHeight / 2 - viewport / 2;
  return Math.max(-1, Math.min(1, centre / viewport));
}
