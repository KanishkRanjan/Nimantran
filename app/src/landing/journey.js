import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector3, BufferGeometry, Float32BufferAttribute, Points, PointsMaterial, Line, LineLoop,
  LineBasicMaterial, Sprite, SpriteMaterial, CanvasTexture, AdditiveBlending, Mesh, RingGeometry, CylinderGeometry, MeshBasicMaterial, DoubleSide,
} from 'three';
import * as N from '../../../web/engine.js';

export const STOPS = [0, 0.33, 0.66, 1];

const RAAT = 0x0e1830, HALDI = 0xffb81c, GENDA = 0xf57c1f, KOHRA = 0x8d9bb4, ALERT = 0xff3b3b;
const LAND = 0x4a64a0, COAST = 0x6a7fae;
const CENTRE = { lat: 22.5, lon: 79 }, SCALE = 2.2;
const INDIA = [
  [68.2, 23.6], [68.9, 22.3], [70.1, 20.8], [72.6, 21.2], [72.8, 19.0], [73.4, 16.1], [74.1, 14.8], [74.8, 12.8], [75.8, 11.1], [76.5, 9.3],
  [77.5, 8.1], [78.3, 8.9], [79.3, 10.3], [79.9, 12.0], [80.3, 13.3], [80.1, 15.4], [81.2, 16.4], [82.3, 16.9], [83.4, 18.0], [85.1, 19.5],
  [86.8, 20.5], [87.0, 21.6], [88.9, 21.7], [88.7, 23.2], [88.7, 24.3], [88.1, 25.0], [89.9, 25.3], [92.0, 25.0], [92.2, 24.0], [92.6, 22.4],
  [93.4, 22.5], [93.7, 24.1], [94.6, 25.1], [95.3, 26.6], [97.0, 27.7], [96.1, 29.3], [94.6, 29.2], [92.1, 27.8], [89.8, 26.8], [88.8, 27.3],
  [88.1, 27.9], [88.0, 26.5], [86.0, 26.5], [84.1, 27.4], [82.0, 27.9], [80.2, 28.7], [80.9, 30.2], [79.2, 31.3], [78.8, 32.6], [79.5, 33.2],
  [79.4, 35.2], [77.8, 35.6], [76.0, 35.8], [74.5, 35.1], [74.0, 34.0], [74.6, 32.6], [75.0, 32.3], [74.5, 31.0], [73.9, 30.0], [72.8, 28.9],
  [71.0, 27.8], [70.2, 26.6], [69.6, 25.0], [71.0, 24.4], [68.8, 24.3],
];
const FOGGED = ['Delhi', 'Amritsar', 'Lucknow'], VIA = { Varanasi: 'Jaipur' };
const OVERSEAS = { lat: 25.5, lon: 58.5, guests: 2 };
const HOLD_AT = 0.45, TRAVEL = 0.18, STAGGER = 0.12;
const RSVP = [0.02, 0.3], ROUTES_IN = [0.24, 0.34], SET_OFF = 0.33, STORM = 0.68, REPLAN = 0.8, REPLAN_TRAVEL = 0.1;

const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const bump = (a, b, c, d, v) => smooth(a, b, v) * (1 - smooth(c, d, v));
const seeded = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const project = (lat, lon, y = 0) => new Vector3((lon - CENTRE.lon) * SCALE, y, -(lat - CENTRE.lat) * SCALE);
const sunflower = (k, gap) => { const r = gap * Math.sqrt(k + 0.5), a = k * 2.39996; return [r * Math.cos(a), r * Math.sin(a)]; };
const bezier = (a, c, b, t, out) => { const u = 1 - t; return out.set(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z); };

function arc(from, to, { lift = 1, side = 0 } = {}) {
  const d = from.distanceTo(to), mid = from.clone().add(to).multiplyScalar(0.5);
  const across = new Vector3(-(to.z - from.z), 0, to.x - from.x).normalize();
  return [from, mid.addScaledVector(across, side * d * 0.3).setY((1.2 + d * 0.22) * lift), to];
}

const VENUE = project(N.VENUE.lat, N.VENUE.lon);

function planGuests() {
  const random = seeded(19), guests = [], seen = {};
  const legsFrom = (city, start) => {
    const via = VIA[city];
    if (!via) return [arc(start, VENUE)];
    const v = project(N.CITIES[via].lat, N.CITIES[via].lon);
    return [arc(start, v, { lift: 0.8 }), arc(v, VENUE, { lift: 0.8 })];
  };
  for (const h of N.makeEvent()) {
    const c = N.CITIES[h.city], centre = project(c.lat, c.lon), fogged = FOGGED.includes(h.city) && Boolean(h.train);
    for (let i = 0; i < h.size; i++) {
      const k = seen[h.city] = (seen[h.city] ?? -1) + 1, [dx, dz] = sunflower(k, 0.17), offset = new Vector3(dx, 0, dz);
      const start = SET_OFF + random() * STAGGER, legs = legsFrom(h.city, centre);
      const guest = { city: h.city, home: centre.clone().add(offset), offset, legs, start, fogged, confirm: RSVP[0] + random() * (RSVP[1] - RSVP[0]) };
      if (fogged) {
        const hold = bezier(...legs[0], HOLD_AT, new Vector3());
        guest.hold = hold; guest.replan = arc(hold, VENUE, { lift: 0.45, side: h.city === 'Lucknow' ? 1 : -1 });
        guest.leave = REPLAN + random() * STAGGER * 0.25; guest.arrive = guest.leave + REPLAN_TRAVEL;
      } else guest.arrive = start + TRAVEL;
      guests.push(guest);
    }
  }
  return guests;
}

let planned;
const plan = () => planned ??= planGuests();

export function arrivedAt(progress) {
  return plan().filter(g => g.arrive <= progress).length;
}

function legPoint(legs, f, out) {
  if (legs.length === 1) return bezier(...legs[0], f, out);
  return f < 0.5 ? bezier(...legs[0], f * 2, out) : bezier(...legs[1], (f - 0.5) * 2, out);
}

function placeGuest(g, p, spot, out) {
  if (p >= g.arrive) return out.copy(VENUE).lerp(spot, smooth(0, 0.04, p - g.arrive)).setY(0.15);
  if (!g.fogged) {
    const f = clamp01((p - g.start) / TRAVEL);
    if (f <= 0) return out.copy(g.home).setY(0.15);
    return legPoint(g.legs, f, out).addScaledVector(g.offset, (1 - f) * 0.5);
  }
  if (p >= g.leave) return bezier(...g.replan, clamp01((p - g.leave) / REPLAN_TRAVEL), out);
  const f = Math.min(HOLD_AT, clamp01((p - g.start) / (STORM - g.start)) * HOLD_AT);
  if (f <= 0) return out.copy(g.home).setY(0.15);
  return bezier(...g.legs[0], f, out).addScaledVector(g.offset, (1 - f / HOLD_AT) * 0.5 + 0.7);
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(0.6, 'rgba(255,255,255,.1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

function inside(lon, lat) {
  let hit = false;
  for (let i = 0, j = INDIA.length - 1; i < INDIA.length; j = i++) {
    const [xi, yi] = INDIA[i], [xj, yj] = INDIA[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function buildMap(scene, small) {
  const step = small ? 0.75 : 0.5, dots = [];
  for (let lat = 6; lat < 37; lat += step) for (let lon = 67; lon < 98; lon += step) {
    const shift = (Math.round(lat / step) % 2) * step / 2;
    if (inside(lon + shift, lat)) { const v = project(lat, lon + shift); dots.push(v.x, 0, v.z); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(dots, 3));
  scene.add(new Points(g, new PointsMaterial({ color: LAND, size: small ? 0.28 : 0.22, transparent: true, opacity: 0.85 })));
  const outline = new BufferGeometry().setFromPoints(INDIA.map(([lon, lat]) => project(lat, lon, 0.01)));
  scene.add(new LineLoop(outline, new LineBasicMaterial({ color: COAST, transparent: true, opacity: 0.55 })));
}

function lineOf(points, color, opacity) {
  const g = new BufferGeometry().setFromPoints(points), m = new LineBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false });
  return new Line(g, m);
}

function sampled(legs) {
  const pts = [];
  for (const leg of legs) for (let i = 0; i <= 40; i++) pts.push(bezier(...leg, i / 40, new Vector3()));
  return pts;
}

function buildRoutes(scene, guests) {
  const byCity = new Map(), replans = new Map();
  for (const g of guests) {
    const key = g.city + (g.fogged ? ':train' : '');
    if (!byCity.has(key)) { const line = lineOf(sampled(g.legs), HALDI, 0); line.userData.fogged = g.fogged; scene.add(line); byCity.set(key, line); }
    if (g.fogged && !replans.has(g.city)) { const line = lineOf(sampled([g.replan]), HALDI, 0); scene.add(line); replans.set(g.city, line); }
  }
  return { routes: [...byCity.values()], replans: [...replans.values()] };
}

function buildOverseas(scene, map) {
  const from = project(OVERSEAS.lat, OVERSEAS.lon), legs = [arc(from, VENUE, { lift: 1.1 })];
  const line = lineOf(sampled(legs), HALDI, 0); scene.add(line);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(new Float32Array(OVERSEAS.guests * 3), 3));
  const dots = new Points(g, new PointsMaterial({ map, color: HALDI, size: 0.9, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
  scene.add(dots);
  const at = new Vector3();
  return p => {
    line.material.opacity = 0.28 * smooth(...ROUTES_IN, p);
    dots.material.opacity = smooth(...ROUTES_IN, p);
    const f = clamp01((p - SET_OFF) / 0.24), pos = g.attributes.position.array;
    for (let i = 0; i < OVERSEAS.guests; i++) { legPoint(legs, f, at); pos[i * 3] = at.x + i * 0.25 * (1 - f); pos[i * 3 + 1] = at.y + 0.1; pos[i * 3 + 2] = at.z; }
    g.attributes.position.needsUpdate = true;
  };
}

function buildVenue(scene, map) {
  const beacon = new Sprite(new SpriteMaterial({ map, color: GENDA, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  beacon.position.copy(VENUE).setY(0.6); scene.add(beacon);
  const beam = new Mesh(new CylinderGeometry(0.06, 0.18, 6, 10, 1, true), new MeshBasicMaterial({ color: GENDA, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }));
  beam.position.copy(VENUE).setY(3); scene.add(beam);
  const ringMaterial = () => new MeshBasicMaterial({ color: GENDA, transparent: true, opacity: 0, side: DoubleSide, blending: AdditiveBlending, depthWrite: false });
  const arrival = new Mesh(new RingGeometry(3.5, 3.65, 96), ringMaterial()); arrival.rotation.x = -Math.PI / 2; arrival.position.copy(VENUE).setY(0.05); scene.add(arrival);
  return (p, time) => {
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.4);
    beacon.scale.setScalar(2.6 + pulse * 0.9); beacon.material.opacity = 0.75 + 0.25 * pulse;
    arrival.material.opacity = 0.7 * smooth(0.5, 0.65, p);
  };
}

function buildFog(scene, map, small) {
  const random = seeded(29), count = small ? 70 : 140, positions = [];
  for (let i = 0; i < count; i++) { const v = project(26 + random() * 6.5, 72.5 + random() * 10); positions.push(v.x, 0.4 + random() * 1.6, v.z); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const fog = new Points(g, new PointsMaterial({ map, color: KOHRA, size: 7, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }));
  scene.add(fog);
  return (p, time) => { fog.material.opacity = 0.16 * bump(0.6, 0.68, 0.84, 0.92, p); fog.position.x = -10 + 10 * smooth(0.58, 0.72, p) + Math.sin(time * 0.15) * 0.8; };
}

const FRAME = { look: [8, 0, 3], eye: [8, 66, 52] }, FINAL = { look: [-4, 0, -2], eye: [-4, 46, 36] }, PORTRAIT_PULL = 1.15;

function shot(p, aspect, eye, look) {
  const t = smooth(0.7, 1, p), pull = Math.max(1, PORTRAIT_PULL / aspect);
  look.set(...FRAME.look).lerp(new Vector3(...FINAL.look), t);
  eye.set(...FRAME.eye).lerp(new Vector3(...FINAL.eye), t).sub(look).multiplyScalar(pull).add(look);
}

export function startJourney(canvas, { small = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, small ? 1.5 : 1.75));
  renderer.setClearColor(RAAT);
  const scene = new Scene(), camera = new PerspectiveCamera(40, 1, 0.1, 500), map = glowTexture();
  buildMap(scene, small);
  const guests = plan(), { routes, replans } = buildRoutes(scene, guests), overseas = buildOverseas(scene, map), venue = buildVenue(scene, map), fog = buildFog(scene, map, small);
  const spots = [...guests.keys()].sort((a, b) => guests[a].arrive - guests[b].arrive).reduce((s, gi, k) => { const [x, z] = sunflower(k, 0.17); s[gi] = VENUE.clone().add(new Vector3(x, 0, z)); return s; }, []);

  const count = guests.length, geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(count * 3), 3));
  const people = new Points(geometry, new PointsMaterial({ map, size: small ? 1.1 : 0.9, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }));
  people.frustumCulled = false; scene.add(people);
  const dim = new Color(GENDA).multiplyScalar(0.75), lit = new Color(HALDI), red = new Color(ALERT), tint = new Color(), at = new Vector3();

  const target = { progress: 0, x: 0, y: 0 }, now = { progress: 0, x: 0, y: 0 };
  const eye = new Vector3(), look = new Vector3();
  let frame = 0, running = false, last = 0, width = 0, height = 0;

  function resize() {
    width = canvas.clientWidth || 1; height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
  }

  function paintPeople(p) {
    const pos = geometry.attributes.position.array, col = geometry.attributes.color.array, stormy = smooth(STORM - 0.04, STORM, p) * (1 - smooth(REPLAN - 0.02, REPLAN + 0.02, p));
    guests.forEach((g, i) => {
      placeGuest(g, p, spots[i], at); pos[i * 3] = at.x; pos[i * 3 + 1] = at.y; pos[i * 3 + 2] = at.z;
      tint.copy(dim).lerp(lit, smooth(g.confirm, g.confirm + 0.02, p));
      if (g.fogged && p < g.arrive) tint.lerp(red, stormy);
      col[i * 3] = tint.r; col[i * 3 + 1] = tint.g; col[i * 3 + 2] = tint.b;
    });
    geometry.attributes.position.needsUpdate = true; geometry.attributes.color.needsUpdate = true;
  }

  function paintRoutes(p) {
    const shown = smooth(...ROUTES_IN, p), stormy = smooth(STORM - 0.04, STORM, p);
    for (const line of routes) {
      if (line.userData.fogged) { line.material.color.set(HALDI).lerp(red, stormy); line.material.opacity = shown * (0.32 + 0.3 * stormy) * (1 - 0.7 * smooth(0.92, 1, p)); }
      else line.material.opacity = shown * 0.32 * (1 - 0.6 * smooth(0.75, 0.95, p));
    }
    const back = smooth(REPLAN - 0.04, REPLAN, p) * (1 - 0.5 * smooth(0.95, 1, p));
    for (const line of replans) line.material.opacity = back * 0.75;
  }

  function draw(ms) {
    const time = ms / 1000, dt = Math.min(0.05, last ? time - last : 0.016), ease = 1 - Math.exp(-dt * 4); last = time;
    for (const k of ['progress', 'x', 'y']) now[k] += (target[k] - now[k]) * ease;
    const p = now.progress;
    shot(p, width / height, eye, look);
    eye.x += now.x * 1.2; eye.y += now.y * 0.8;
    camera.position.copy(eye); camera.lookAt(look);
    paintPeople(p); paintRoutes(p); overseas(p); venue(p, time); fog(p, time);
    renderer.render(scene, camera);
    if (running) frame = requestAnimationFrame(draw);
  }

  function pause(stop) {
    if (stop && running) { running = false; cancelAnimationFrame(frame); }
    else if (!stop && !running) { running = true; last = 0; frame = requestAnimationFrame(draw); }
  }

  const watcher = new ResizeObserver(resize); watcher.observe(canvas); resize(); pause(false);

  return {
    update({ progress = target.progress } = {}) { target.progress = clamp01(progress); },
    pointer(x, y) { target.x = Math.max(-1, Math.min(1, x)); target.y = Math.max(-1, Math.min(1, y)); },
    pause,
    dispose() {
      pause(true); watcher.disconnect();
      scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material ?? [])) m.dispose(); });
      map.dispose(); renderer.dispose();
    },
  };
}
