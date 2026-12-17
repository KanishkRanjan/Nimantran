// Marigolds and mango leaves, drawn once and stamped wherever a guest needs one.
const cache = new Map();
export function marigold(size, tone = 'orange', dpr = 2) {
  const id = size + tone + dpr; if (cache.has(id)) return cache.get(id);
  const c = document.createElement('canvas'), px = Math.max(2, Math.ceil(size * dpr)); c.width = c.height = px; const x = c.getContext('2d'), r = px / 2;
  const T = { orange: ['#c94a0c', '#f57c1f', '#ff9a35', '#d9590f'], yellow: ['#d98a00', '#ffb81c', '#ffd056', '#e89a08'], wilt: ['#4a121a', '#6b2a30', '#7d3d40', '#52161e'], lit: ['#ffb81c', '#ffe08a', '#fff6d8', '#ffb81c'], ask: ['#7d0838', '#d81b68', '#ff6fa3', '#8e0c40'] }[tone];
  const ring = (n, at, pr, color, turn) => { x.fillStyle = color; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + turn; x.beginPath(); x.arc(r + Math.cos(a) * at * r, r + Math.sin(a) * at * r, pr * r, 0, 7); x.fill(); } };
  ring(11, .74, .25, T[0], 0); ring(11, .66, .24, T[1], .28); ring(8, .42, .24, T[2], 0); ring(6, .2, .2, T[1], .3); x.fillStyle = T[3]; x.beginPath(); x.arc(r, r, r * .13, 0, 7); x.fill();
  cache.set(id, c); return c;
}
export function leaf(x, cx, cy, len, color = '#2f6b3d') {
  x.fillStyle = color; x.beginPath(); x.moveTo(cx, cy); x.bezierCurveTo(cx + len * .34, cy + len * .28, cx + len * .2, cy + len * .75, cx, cy + len); x.bezierCurveTo(cx - len * .2, cy + len * .75, cx - len * .34, cy + len * .28, cx, cy); x.fill();
  x.strokeStyle = 'rgba(255,246,227,.28)'; x.lineWidth = .8; x.beginPath(); x.moveTo(cx, cy + 2); x.lineTo(cx, cy + len * .85); x.stroke();
}
export function fit(canvas) { const b = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(b.width * d); canvas.height = Math.round(b.height * d); const x = canvas.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); return [x, b.width, b.height]; }
// A short garland: one flower for each person coming.
export function garland(canvas, n) {
  const [x, w, h] = fit(canvas), count = Math.max(1, Math.min(n, 30)), s = Math.min(30, w * .84 / count), y = t => 8 + Math.sin(t * Math.PI) * (h - s - 12);
  x.strokeStyle = '#d9a53a'; x.lineWidth = 1.2; x.beginPath(); for (let i = 0; i <= 40; i++) x.lineTo(w * i / 40, y(i / 40) + s / 2); x.stroke();
  for (let i = 0; i < count; i++) { const cx = w / 2 + (i - (count - 1) / 2) * s * 1.04; x.drawImage(marigold(s, i % 2 ? 'yellow' : 'orange'), cx - s / 2, y(cx / w), s, s); }
}
