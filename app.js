import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
const $ = s => document.querySelector(s), Q = new URLSearchParams(location.search);
const loadEl = $('#load');
const [D, BD] = await Promise.all([fetch('data2.json').then(r => r.json()), fetch('b2.json').then(r => r.json())]);
loadEl.textContent = 'Building the model…';
await new Promise(r => setTimeout(r, 30));
let stn = Q.get('stn') === 'major' ? 'major' : 'all';
let mode = Q.get('mode') || 'future', look = Q.get('look') || 'highlight', view = Q.get('view') || 'use';
const L = { existing: 1, schemes: 1, surround: 1, hubs: 1, cur: 1, prop: 1, draw: 1, labels: 1 };
const clsOn = [1, 1, 1, 1, 1];
let dirty = true, fly = null;
const CN = ['Residential', 'Commercial', 'Offices', 'Mixed use', 'Other / unknown'];
const CSUB = ['', 'retail, leisure, hotel', '', 'resi & commercial', ''];
const CC = ['#74c45c', '#3f86dc', '#9161cf', '#8fd0f0', '#c8cbd1'];
const RES = ['#b4e29b', '#74c45c', '#2f8f3f'];
const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const RESRGB = RES.map(hexRGB), CRGB = CC.map(hexRGB);
const baseRGB = (cls, st) => cls === 0 ? RESRGB[st <= 4 ? 0 : (st <= 10 ? 1 : 2)] : CRGB[cls];
const STAT = { construction: ['Under construction', '#e2552d'], approved: ['Approved', '#ec8a60'], planning: ['In planning', '#f3b79c'], proposed: ['Proposed', '#f3b79c'], stalled: ['Stalled', '#f3b79c'] };
const CSRC = ['OSM tag', 'inferred from a shop, office or amenity point inside it', 'inferred from the surrounding landuse', 'unknown', 'set from published sources'];
const HSRC = ['LiDAR', 'OSM height tag', 'OSM levels × 3.5 m (estimate)', 'default (estimate)', 'merged block (estimate)'];
// ---------- renderer ----------
const small = innerWidth < 700;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2));
renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);
const BG = 0xeef0f3;
const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 6500, 24000);
const camera = new THREE.PerspectiveCamera(small ? 50 : 35, innerWidth / innerHeight, 8, 45000);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa0ab, 1.15));
const sun = new THREE.DirectionalLight(0xfff4e6, 2.3); sun.position.set(-0.6, 0.85, 0.45).multiplyScalar(1000); scene.add(sun);
const sun2 = new THREE.DirectionalLight(0xffffff, 0.4); sun2.position.set(0.7, 0.4, -0.6).multiplyScalar(1000); scene.add(sun2);
const lineMats = [];
function lineMat(o) { const m = new LineMaterial(Object.assign({ resolution: new THREE.Vector2(innerWidth, innerHeight) }, o)); lineMats.push(m); return m; }
// ---------- terrain ----------
function dec(b) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int16Array(u.buffer); }
const TI = dec(D.terrain.inn), TO = dec(D.terrain.out), NIN = D.terrain.nin, NOUT = D.terrain.nout;
function bil(G, n, x0, st, x, y) {
  const gj = (x - x0) / st, gi = (y - x0) / st;
  const j = Math.min(Math.max(Math.floor(gj), 0), n - 2), i = Math.min(Math.max(Math.floor(gi), 0), n - 2);
  const fx = Math.min(Math.max(gj - j, 0), 1), fy = Math.min(Math.max(gi - i, 0), 1);
  return (G[i * n + j] * (1 - fx) * (1 - fy) + G[i * n + j + 1] * fx * (1 - fy) + G[(i + 1) * n + j] * (1 - fx) * fy + G[(i + 1) * n + j + 1] * fx * fy) / 10;
}
const terH = (x, y) => (Math.abs(x) <= 5400 && Math.abs(y) <= 5400) ? bil(TI, NIN, -5400, 20, x, y) : bil(TO, NOUT, -10400, 100, x, y);
const groups = {}; for (const k of ['base', 'surround', 'existing', 'schemes', 'cur', 'prop', 'draw', 'ring']) { groups[k] = new THREE.Group(); scene.add(groups[k]); }
{
  const cBase = new THREE.Color(0xf3f2ee), cLow = new THREE.Color(0xe9e8e2), cBg = new THREE.Color(BG), c = new THREE.Color();
  function mk(G, n, x0, st, skip) {
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j, x = x0 + j * st, y = x0 + i * st, h = G[k] / 10;
      pos[k * 3] = x; pos[k * 3 + 1] = h - (st > 50 ? 0.6 : 0.15); pos[k * 3 + 2] = -y;
      c.copy(cBase).lerp(cLow, Math.min(Math.max((35 - h) / 70, 0), 1) * 0.7);
      const r = Math.hypot(x, y); if (r > 7000) c.lerp(cBg, Math.min((r - 7000) / 4200, 1) * 0.6);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) {
      if (skip && skip(x0 + j * st, x0 + i * st, st)) continue;
      const a = i * n + j, b = a + 1, d = a + n, e = d + 1; idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(n * n > 65000 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
    m.frustumCulled = false; groups.base.add(m);
  }
  mk(TI, NIN, -5400, 20, null);
  mk(TO, NOUT, -10400, 100, (x, y, st) => x >= -5400 && x + st <= 5400 && y >= -5400 && y + st <= 5400);
}
// ---------- parks, water, roads ----------
{
  const SPEC = { field: [0xf0f4e8, 1], park: [0xdcead0, 2], wood: [0xcfe0c3, 3], pitch: [0xbfdcaa, 4], water: [0xc4d8e8, 5] };
  for (const k of Object.keys(SPEC)) {
    const M = D.areas[k]; if (!M.v.length) continue; const n = M.v.length / 2, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const x = M.v[i * 2], y = M.v[i * 2 + 1], r = Math.hypot(x, y); pos[i * 3] = x; pos[i * 3 + 1] = terH(x, y) + (r < 5400 ? 0.5 : 2.2); pos[i * 3 + 2] = -y; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const t = new Uint32Array(M.t.length); for (let i = 0; i < t.length; i++) t[i] = M.t[i];
    g.setIndex(new THREE.BufferAttribute(t, 1)); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: SPEC[k][0], depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -SPEC[k][1] - 2, polygonOffsetUnits: -SPEC[k][1] - 2 }));
    mesh.renderOrder = SPEC[k][1]; mesh.frustumCulled = false; groups.surround.add(mesh);
  }
  function segs(list, lift, liftFar) {
    const out = [];
    for (const f of list) {
      let px = f[0] / 10, py = f[1] / 10;
      for (let i = 2; i < f.length; i += 2) {
        const x = f[i] / 10, y = f[i + 1] / 10, d = Math.hypot(x - px, y - py), n = Math.max(1, Math.ceil(d / 40));
        let ax = px, ay = py, ah = terH(ax, ay) + (Math.hypot(ax, ay) < 5400 ? lift : liftFar);
        for (let s = 1; s <= n; s++) { const bx = px + (x - px) * s / n, by = py + (y - py) * s / n, bh = terH(bx, by) + (Math.hypot(bx, by) < 5400 ? lift : liftFar); out.push(ax, ah, -ay, bx, bh, -by); ax = bx; ay = by; ah = bh; }
        px = x; py = y;
      }
    }
    return new Float32Array(out);
  }
  for (const [k, c, o, lf] of [['min', 0xd8d5cd, 0.7, 0.5], ['sec', 0xcdc9bf, 0.8, 0.6], ['maj', 0xb9b4a9, 0.9, 0.7]]) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(segs(D.roads[k], lf, lf + 1.4), 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o })); m.frustumCulled = false; m.renderOrder = 6; groups.surround.add(m);
  }
  // bridges: thin decks
  const pos = [], idx = [];
  for (const b of D.bridges) {
    const c = b.c, n = c.length / 2; if (n < 2) continue;
    const x0 = c[0] / 10, y0 = c[1] / 10, x1 = c[c.length - 2] / 10, y1 = c[c.length - 1] / 10;
    const z0 = terH(x0, y0) + 1.2, z1 = terH(x1, y1) + 1.2; let len = 0; const ds = [0];
    for (let i = 1; i < n; i++) { len += Math.hypot(c[i * 2] - c[i * 2 - 2], c[i * 2 + 1] - c[i * 2 - 1]) / 10; ds.push(len); }
    const base = pos.length / 3, hw = b.w / 2;
    for (let i = 0; i < n; i++) {
      const x = c[i * 2] / 10, y = c[i * 2 + 1] / 10, j = Math.min(i + 1, n - 1), k = Math.max(i - 1, 0);
      let dx = c[j * 2] - c[k * 2], dy = c[j * 2 + 1] - c[k * 2 + 1]; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const z = z0 + (z1 - z0) * (len ? ds[i] / len : 0), nx = -dy * hw, ny = dx * hw;
      pos.push(x + nx, z, -(y + ny), x - nx, z, -(y - ny), x + nx, z - 1.6, -(y + ny), x - nx, z - 1.6, -(y - ny));
    }
    for (let i = 0; i < n - 1; i++) { const a = base + i * 4, b2 = a + 4; idx.push(a, a + 1, b2, a + 1, b2 + 1, b2, a, b2, a + 2, a + 2, b2, b2 + 2, a + 1, a + 3, b2 + 1, a + 3, b2 + 3, b2 + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xa4a9b3, side: THREE.DoubleSide })); m.frustumCulled = false; groups.surround.add(m);
}
// ---------- buildings ----------
const bt = BD.bt, names = BD.names, rec = BD.rec, notes = BD.notes;
const ROOF_G = [236, 234, 229], TOP_G = [196, 200, 207], BOT_G = [140, 144, 152];
function colours(cls, st, h, v, over) {
  if (over) return [over, over.map(x => x * 0.9), over.map(x => x * 0.66)];
  if (v === 'grey') { const f = h >= 30 ? 0.94 : 1; return [ROOF_G, TOP_G.map(x => x * f), BOT_G.map(x => x * f)]; }
  const c = baseRGB(cls, st);
  return [c.map(x => Math.min(255, x * 1.04)), c.map(x => x * 0.9), c.map(x => x * 0.66)];
}
function decodeRings(rs) {
  const out = [];
  for (let k = 0; k < rs.length; k++) {
    const r = rs[k], n = r.length / 2, a = new Float64Array(r.length); let x = r[0], y = r[1]; a[0] = x / 10; a[1] = y / 10;
    for (let i = 1; i < n; i++) { x += r[i * 2]; y += r[i * 2 + 1]; a[i * 2] = x / 10; a[i * 2 + 1] = y / 10; }
    out.push(a);
  }
  return out;
}
const area2 = a => { let s = 0; const n = a.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += a[i * 2] * a[j * 2 + 1] - a[j * 2] * a[i * 2 + 1]; } return s; };
function orient(a, ccw) { if ((area2(a) > 0) === ccw) return a; const n = a.length / 2, b = new Float64Array(a.length); for (let i = 0; i < n; i++) { b[i * 2] = a[(n - 1 - i) * 2]; b[i * 2 + 1] = a[(n - 1 - i) * 2 + 1]; } return b; }
// entries: {g0,h,rings:[Float64Array...] (already decoded), outline:boolean}
function makeGeom(entries, wantOutline) {
  let TN = 0; for (const e of entries) { e.rings = e.rings.map((r, i) => orient(r, i === 0)); e.N = 0; for (const r of e.rings) e.N += r.length / 2; TN += e.N; }
  const pos = new Float32Array(TN * 9), col = new Uint8Array(TN * 9), idx = new Uint32Array(TN * 9);
  const vs = new Uint32Array(entries.length), ns = new Uint32Array(entries.length); let v = 0, q = 0; const ol = [];
  entries.forEach((e, ei) => {
    const N = e.N, top = e.g0 + e.h, bot = e.g0 - 1.4; vs[ei] = v; ns[ei] = N;
    const contour = [], holes = []; let o = 0; const offs = [];
    e.rings.forEach((r, ri) => {
      const n = r.length / 2; offs.push([o, n]);
      const vl = []; for (let i = 0; i < n; i++) {
        const x = r[i * 2], y = r[i * 2 + 1]; vl.push(new THREE.Vector2(x, y));
        const p = (v + o + i) * 3; pos[p] = x; pos[p + 1] = top; pos[p + 2] = -y;
        const p2 = (v + N + o + i) * 3; pos[p2] = x; pos[p2 + 1] = top; pos[p2 + 2] = -y;
        const p3 = (v + 2 * N + o + i) * 3; pos[p3] = x; pos[p3 + 1] = bot; pos[p3 + 2] = -y;
      }
      if (ri === 0) contour.push(...vl); else holes.push(vl);
      o += n;
    });
    const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
    const all = contour.concat(...holes);
    for (const f of faces) {
      const A = all[f[0]], B = all[f[1]], C = all[f[2]], s = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
      if (s >= 0) { idx[q++] = v + f[0]; idx[q++] = v + f[1]; idx[q++] = v + f[2]; } else { idx[q++] = v + f[0]; idx[q++] = v + f[2]; idx[q++] = v + f[1]; }
    }
    for (const [o0, n] of offs) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, tA = v + N + o0 + i, tB = v + N + o0 + j, bA = v + 2 * N + o0 + i, bB = v + 2 * N + o0 + j;
      idx[q++] = tA; idx[q++] = bA; idx[q++] = tB; idx[q++] = tB; idx[q++] = bA; idx[q++] = bB;
      if (wantOutline && e.outline) { const p = (v + o0 + i) * 3, p2 = (v + o0 + j) * 3; ol.push(pos[p], top + 0.08, pos[p + 2], pos[p2], top + 0.08, pos[p2 + 2]); }
    }
    v += 3 * N;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, v * 3), 3, true));
  g.setIndex(new THREE.BufferAttribute(idx.slice(0, q), 1));
  return { g, vs, ns, ol, col: g.attributes.color };
}
function paint(col, vs, N, cl) {
  const a = col.array, [r, t, b] = cl;
  for (let k = 0; k < N; k++) {
    let i = (vs + k) * 3; a[i] = r[0]; a[i + 1] = r[1]; a[i + 2] = r[2];
    i = (vs + N + k) * 3; a[i] = t[0]; a[i + 1] = t[1]; a[i + 2] = t[2];
    i = (vs + 2 * N + k) * 3; a[i] = b[0]; a[i + 1] = b[1]; a[i + 2] = b[2];
  }
}
const GR = [[], [], [], [], []]; // GR[cls][rep]
const picks = new Map(); // grid cell -> rec indexes
const rbox = new Float32Array(rec.length * 4), rtop = new Float32Array(rec.length * 2);
{
  const buckets = [[[], []], [[], []], [[], []], [[], []], [[], []]];
  rec.forEach((r, i) => buckets[bt[r[2]][0]][r[3]].push(i));
  for (let c = 0; c < 5; c++) for (let rp = 0; rp < 2; rp++) {
    const ids = buckets[c][rp]; if (!ids.length) { GR[c][rp] = null; continue; }
    const entries = ids.map(i => { const r = rec[i], b = bt[r[2]]; const rings = decodeRings(r[4]); const a = rings[0]; let mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9; for (let k = 0; k < a.length; k += 2) { if (a[k] < mnx) mnx = a[k]; if (a[k] > mxx) mxx = a[k]; if (a[k + 1] < mny) mny = a[k + 1]; if (a[k + 1] > mxy) mxy = a[k + 1]; }
      rbox[i * 4] = mnx; rbox[i * 4 + 1] = mny; rbox[i * 4 + 2] = mxx; rbox[i * 4 + 3] = mxy; rtop[i * 2] = r[0] / 10; rtop[i * 2 + 1] = r[0] / 10 + r[1] / 10;
      for (let gx = Math.floor(mnx / 120); gx <= Math.floor(mxx / 120); gx++) for (let gy = Math.floor(mny / 120); gy <= Math.floor(mxy / 120); gy++) { const key = gx * 100000 + gy; let l = picks.get(key); if (!l) picks.set(key, l = []); l.push(i); }
      return { g0: r[0] / 10, h: r[1] / 10, rings, outline: b[6] === 1 && Math.hypot(mnx, mny) < 3600 && (mxx - mnx) > 5 }; });
    const G = makeGeom(entries, true);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mesh = new THREE.Mesh(G.g, mat); mesh.frustumCulled = false; mesh.renderOrder = 10;
    const grp = new THREE.Group(); grp.add(mesh);
    if (G.ol.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(G.ol), 3)); const ls = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x4a505c, transparent: true, opacity: 0.34 })); ls.frustumCulled = false; ls.renderOrder = 11; grp.add(ls); }
    groups.existing.add(grp); GR[c][rp] = { ids, entries, G, grp };
  }
}
function recolour() {
  for (let c = 0; c < 5; c++) for (let rp = 0; rp < 2; rp++) {
    const gr = GR[c][rp]; if (!gr) continue;
    gr.ids.forEach((i, k) => { const b = bt[rec[i][2]]; paint(gr.G.col, gr.G.vs[k], gr.G.ns[k], colours(b[0], b[2], rec[i][1] / 10, view)); });
    gr.G.col.needsUpdate = true;
  }
}
// ---------- schemes ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SM = [];
for (const s of D.schemes) {
  const fp = s.fp[0], ring = new Float64Array(fp.length); for (let i = 0; i < fp.length; i++) ring[i] = fp[i] / 10;
  const G = makeGeom([{ g0: s.ground - 0.8, h: s.h + 0.8, rings: [ring] }], false);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(G.g, mat); mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.userData.s = s;
  const outline = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(G.g, 25)), lineMat({ color: 0xff6a1f, linewidth: 2.6 }));
  outline.renderOrder = 13; outline.frustumCulled = false;
  groups.schemes.add(mesh, outline); SM.push({ s, mesh, outline, G, mat });
}
function recolourSchemes() {
  for (const o of SM) {
    const s = o.s, st = s.storeys || Math.round(s.h / 3.2);
    let over = null, vv = view;
    if (view === 'grey' && look === 'highlight') over = hexRGB(STAT[s.status][1]);
    paint(o.G.col, 0, o.G.ns[0], colours(s.cls, st, s.h, vv, over)); o.G.col.needsUpdate = true;
    o.mat.transparent = look === 'highlight' && ['planning', 'proposed', 'stalled'].includes(s.status); o.mat.opacity = o.mat.transparent ? 0.82 : 1; o.mat.needsUpdate = true;
  }
}
// zones (indicative extents: no heights)
const ZM = [];
function drape(cx, cy, r, lift) {
  const rings = 5, seg = 48, pos = [], idx = [];
  pos.push(cx, terH(cx, cy) + lift, -cy);
  for (let k = 1; k <= rings; k++) for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, x = cx + Math.cos(a) * r * k / rings, y = cy + Math.sin(a) * r * k / rings; pos.push(x, terH(x, y) + lift, -y); }
  for (let i = 0; i < seg; i++) idx.push(0, 1 + i, 1 + (i + 1) % seg);
  for (let k = 1; k < rings; k++) for (let i = 0; i < seg; i++) { const a = 1 + (k - 1) * seg + i, b = 1 + (k - 1) * seg + (i + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  const edge = []; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; edge.push(x, terH(x, y) + lift + 0.4, -y); }
  return { g, edge };
}
for (const z of D.zones) {
  const { g, edge } = drape(z.xy[0], z.xy[1], z.r, 1.4);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(CC[z.cls]), transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
  const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 9; mesh.frustumCulled = false;
  const lg = new LineSegmentsGeometry(); const seg = []; for (let i = 0; i < edge.length - 3; i += 3) seg.push(edge[i], edge[i + 1], edge[i + 2], edge[i + 3], edge[i + 4], edge[i + 5]); lg.setPositions(seg);
  const lm = lineMat({ color: 0xe2552d, linewidth: 2, dashed: true, dashSize: 40, gapSize: 26 }); const ln = new LineSegments2(lg, lm); ln.computeLineDistances(); ln.renderOrder = 9; ln.frustumCulled = false;
  groups.schemes.add(mesh, ln); ZM.push({ z, mesh, ln, mat, lm });
}
function recolourZones() { for (const o of ZM) { o.lm.color.set(look === 'highlight' ? 0xe2552d : new THREE.Color(CC[o.z.cls]).multiplyScalar(0.75).getHex()); } }
// ---------- transport ----------
function polySegs(f, lift, bridge) {
  const out = [], n = f.length / 2; if (n < 2) return out;
  if (bridge) {
    const x0 = f[0] / 10, y0 = f[1] / 10, x1 = f[f.length - 2] / 10, y1 = f[f.length - 1] / 10, z0 = terH(x0, y0) + 1.5, z1 = terH(x1, y1) + 1.5; let tot = 0; const ds = [0];
    for (let i = 1; i < n; i++) { tot += Math.hypot(f[i * 2] - f[i * 2 - 2], f[i * 2 + 1] - f[i * 2 - 1]); ds.push(tot); }
    for (let i = 1; i < n; i++) { const za = z0 + (z1 - z0) * ds[i - 1] / (tot || 1), zb = z0 + (z1 - z0) * ds[i] / (tot || 1); out.push(f[i * 2 - 2] / 10, za, -f[i * 2 - 1] / 10, f[i * 2] / 10, zb, -f[i * 2 + 1] / 10); }
    return out;
  }
  let px = f[0] / 10, py = f[1] / 10;
  for (let i = 1; i < n; i++) {
    const x = f[i * 2] / 10, y = f[i * 2 + 1] / 10, d = Math.hypot(x - px, y - py), m = Math.max(1, Math.ceil(d / 30));
    let ax = px, ay = py, ah = terH(ax, ay) + lift;
    for (let s = 1; s <= m; s++) { const bx = px + (x - px) * s / m, by = py + (y - py) * s / m, bh = terH(bx, by) + lift; out.push(ax, ah, -ay, bx, bh, -by); ax = bx; ay = by; ah = bh; }
    px = x; py = y;
  }
  return out;
}
function fat(positions, o, group, dash) {
  if (!positions.length) return null;
  const lg = new LineSegmentsGeometry(); lg.setPositions(positions);
  const m = lineMat(Object.assign({}, o, dash ? { dashed: true, dashSize: dash[0], gapSize: dash[1] } : {}));
  const l = new LineSegments2(lg, m); if (dash) l.computeLineDistances(); l.frustumCulled = false; l.renderOrder = 14; group.add(l); return l;
}
{
  const mt = [], rl = [], tn = [];
  for (const w of D.rail) { const s = polySegs(w.c, 1.1 + (w.k === 'm' ? 0.25 : 0), !!w.b); (w.t ? tn : (w.k === 'm' ? mt : rl)).push(...s); }
  fat(rl, { color: 0x2f3e5c, linewidth: 1.9 }, groups.cur); fat(mt, { color: 0xf2b705, linewidth: 2.5 }, groups.cur); fat(tn, { color: 0xf2b705, linewidth: 2, transparent: true, opacity: 0.3 }, groups.cur);
  for (const t of D.transport) if (t.lines) { const s = []; for (const f of t.lines) s.push(...polySegs(f, 1.6, false)); if (t.tier === 'prop') fat(s, { color: 0x7a5bd1, linewidth: 3.4 }, groups.prop, [60, 38]); else fat(s, { color: 0x8d93a3, linewidth: 2.6, transparent: true, opacity: 0.85 }, groups.draw, [9, 34]); }
  const ring = []; for (let i = 0; i < 180; i++) { const a = i / 180 * Math.PI * 2, b = (i + 1) / 180 * Math.PI * 2, x0 = Math.cos(a) * D.meta.radius, y0 = Math.sin(a) * D.meta.radius, x1 = Math.cos(b) * D.meta.radius, y1 = Math.sin(b) * D.meta.radius; ring.push(x0, terH(x0, y0) + 3, -y0, x1, terH(x1, y1) + 3, -y1); }
  fat(ring, { color: 0x8a919c, linewidth: 1.4 }, groups.ring, [150, 110]);
}
// ---------- DOM labels ----------
const labelsEl = $('#labels'), DOM = [];
function dom(cls, html, x, y, z, max, vis, click) {
  const el = document.createElement('div'); el.className = cls; el.innerHTML = html; labelsEl.appendChild(el);
  const prio = /stag/.test(cls) ? 1 : /ztag/.test(cls) ? 3 : /hub minor (prop|draw)/.test(cls) ? 4 : /minor/.test(cls) ? 6 : /hub/.test(cls) ? 2 : /pk/.test(cls) ? 7 : 3;
  const o = { el, p: new THREE.Vector3(x, z, -y), max: small ? max * 0.62 : max, vis, prio, w: 0, h: /hub/.test(cls) ? 34 : 18, c: /ztag/.test(cls) }; if (click) { el.addEventListener('click', e => { e.stopPropagation(); click(); }); } DOM.push(o); return o;
}
const SVG_M = '<svg class="sg" viewBox="0 0 16 16" aria-label="Metro"><rect width="16" height="16" rx="4" fill="#f2b705"/><path d="M3.4 12V4.4h1.7L8 8.5l2.9-4.1h1.7V12h-1.7V7.3L8 11.2 5.1 7.3V12z" fill="#16181d"/></svg>';
const SVG_R = '<svg class="sg" viewBox="0 0 16 16" aria-label="National Rail"><rect width="16" height="16" rx="4" fill="#2f3e5c"/><path d="M3 4.4h6.5V2.8L13 5 9.5 7.2V5.6H3zM13 10.4H6.5V8.8L3 11l3.5 2.2v-1.6H13z" fill="#fff"/></svg>';
const modeBadge = m => m === 'Metro' ? SVG_M : (m === 'Bus' ? '<span class="md B">B</span>' : SVG_R);
for (const s of D.stations) {
  const h = terH(s.x, s.y) + 3;
  s._dom = dom('hub ' + (s.major ? 'major' : 'minor'), '<div class="p">' + s.m.map(modeBadge).join('') + '<span class="nm">' + esc(s.n.replace(/ \(North Tyneside Steam Railway\)/, '')) + '</span></div><div class="stem"></div>', s.x, s.y, h, s.major ? 9000 : 3000, () => L.hubs && (stn === 'all' || s.major), () => showInfo({ title: s.n, kind: 'Current · ' + s.m.join(' / '), rows: [['Status', 'Operating'], ['Source', 'OpenStreetMap']] }));
}
const tierName = { cur: 'Current', prop: 'Proposed', draw: 'Drawing board' };
for (const t of D.transport) if (t.pin) {
  const h = terH(t.pin[0], t.pin[1]) + 4, letter = t.tier === 'prop' ? '<span class="md P">P</span>' : '<span class="md D">D</span>';
  const o = dom('hub minor ' + t.tier, '<div class="p">' + letter + esc(t.name.replace(' (proposed Metro stop)', '')) + '</div><div class="stem"></div>', t.pin[0], t.pin[1], h, t.tier === 'prop' ? 7000 : 3200, () => L.hubs && mode === 'future' && L[t.tier], () => selectTransport(t));
  t._dom = o;
}
for (const l of D.labels) {
  const [n, x, y, , max, hl] = l, park = /Moor|Park|Dene/.test(n) && !/Business|St James|Pilgrim|Cobalt/.test(n);
  dom('lb ' + (park ? 'pk' : 'lm'), esc(n), x, y, terH(x, y) + (park ? 14 : 38), /Bridge/.test(n) ? 1800 : max, () => L.labels);
}
dom('lb lm', '10 km', 0, D.meta.radius, terH(0, D.meta.radius) + 20, 60000, () => L.labels);
for (const o of SM) { const s = o.s; o.tag = dom('stag', (s.hEst ? '≈' : '') + Math.round(s.h) + ' m', s.xy[0], s.xy[1], s.ground + s.h + 7, small ? 2200 : 3200, () => mode === 'future' && L.schemes && clsOn[s.cls] && look === 'highlight', () => selectScheme(s)); }
for (const o of ZM) { const z = o.z; o.tag = dom('ztag', esc(z.name), z.xy[0], z.xy[1], z.ground + 30, 6000, () => mode === 'future' && L.schemes && clsOn[z.cls], () => selectZone(z)); }
// ---------- info card ----------
function showInfo(o) {
  const rows = (o.rows || []).filter(r => r && r[1] != null && r[1] !== '').map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + r[1] + '</td></tr>').join('');
  $('#infob').innerHTML = '<div class="t">' + esc(o.title) + '</div><div class="k">' + (o.chip ? '<span class="cc" style="background:' + o.chip + '"></span>' : '') + esc(o.kind) + '</div><table>' + rows + '</table>' + (o.note ? '<div class="nt">' + esc(o.note) + '</div>' : '') + (o.src ? '<div class="nt"><a href="' + esc(o.src) + '" target="_blank" rel="noopener">Source</a></div>' : '');
  $('#info').classList.add('open'); dirty = true;
}
const heightTxt = s => (s.hEst ? '≈' : '') + Math.round(s.h * 10) / 10 + ' m' + (s.hEst ? ' (estimate from ' + (s.storeys ? s.storeys + ' storeys' : 'the published description') + ')' : ' (published)');
function selectScheme(s) {
  flyTo(s.xy[0], s.xy[1], 520);
  showInfo({ title: s.name, kind: 'Upcoming scheme · ' + CN[s.cls], chip: CC[s.cls], rows: [
    ['Use', esc(s.use) + ' <span style="color:#7b828e">(' + esc(s.useSrc) + ')</span>'], s.pbsa ? ['Student', 'Purpose-built student accommodation counts as Residential'] : null,
    ['Height', esc(heightTxt(s))], ['Storeys', s.storeys || null], ['Status', esc(s.statusText)], ['Year', esc(s.year)], ['Area', esc(s.area)], s.posApprox ? ['Position', 'Indicative'] : null], note: s.note, src: s.src });
}
function selectZone(z) {
  flyTo(z.xy[0], z.xy[1], Math.max(900, z.r * 3.5));
  showInfo({ title: z.name, kind: 'Regeneration area · ' + CN[z.cls], chip: CC[z.cls], rows: [['Use', esc(z.use) + ' <span style="color:#7b828e">(' + esc(z.useSrc) + ')</span>'], ['Status', esc(z.statusText)], ['Year', esc(z.year)], ['Heights', 'Not set; extent is indicative'], z.posApprox ? ['Position', 'Indicative'] : null], note: z.note, src: z.src });
}
function tpos(t) {
  if (t.pin) return t.pin;
  if (t.lines && t.lines.length) { const f = t.lines[0], k = Math.floor(f.length / 4) * 2; return [f[k] / 10, f[k + 1] / 10]; }
  return null;
}
function selectTransport(t) {
  const p = tpos(t); if (p) flyTo(p[0], p[1], t.lines && t.id === 'washington' ? 4200 : 1300);
  const col = { prop: '#7a5bd1', draw: '#8d93a3' }[t.tier];
  showInfo({ title: t.name, kind: (t.tier === 'prop' ? 'Proposed' : 'Drawing board') + ' transport', chip: col, rows: [['Status', esc(t.status)], ['Timing', esc(t.year)], ['Where', esc(t.where)]], note: t.tier === 'prop' ? 'Proposed = committed, funded, consented or under construction with a real programme (or in a live planning application).' : 'Drawing board = aspirational, early-stage, consultation or unfunded.', src: t.src });
}
// ---------- picking ----------
function inRings(rings, x, y) {
  let ins = false;
  for (const a of rings) { const n = a.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = a[i * 2], yi = a[i * 2 + 1], xj = a[j * 2], yj = a[j * 2 + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } }
  return ins;
}
const ray = new THREE.Raycaster();
function pickBuilding(o, d) {
  for (let t = 5; t < 16000; t += t < 2500 ? 4 : 14) {
    const x = o.x + d.x * t, h = o.y + d.y * t, y = -(o.z + d.z * t);
    if (h < terH(x, y) - 2) return null;
    const l = picks.get(Math.floor(x / 120) * 100000 + Math.floor(y / 120)); if (!l) continue;
    for (const i of l) {
      const r = rec[i], gr = GR[bt[r[2]][0]][r[3]]; if (!gr || !gr.grp.visible) continue;
      if (x < rbox[i * 4] || x > rbox[i * 4 + 2] || y < rbox[i * 4 + 1] || y > rbox[i * 4 + 3]) continue;
      if (h > rtop[i * 2 + 1] + 0.3 || h < rtop[i * 2] - 1.5) continue;
      if (inRings(decodeRings(r[4]), x, y)) return { i, t };
    }
  }
  return null;
}
function showBuilding(i) {
  const r = rec[i], b = bt[r[2]], nm = b[3] >= 0 ? names[b[3]] : null, merged = b[6] > 1;
  const hm = b[7] / 10, fl = b[5];
  const rows = [];
  rows.push(['Use', esc(CN[b[0]]) + (b[1] === 0 ? '' : ' <span style="color:#7b828e">(' + esc(CSRC[b[1]]) + (b[1] === 1 || b[1] === 2 ? '; a guess, not a fact' : '') + ')</span>')]);
  if (fl & 1) rows.push(['Student', 'Purpose-built student accommodation counts as Residential']);
  rows.push(['Height', '≈' + Math.round(hm) + ' m (' + esc(HSRC[b[4]]) + ')']);
  rows.push(['Storeys', '≈' + b[2] + (b[4] === 1 || b[4] === 2 ? '' : ' (estimated from height)')]);
  if (fl & 2) rows.push(['Name', 'Taken from the site it sits in']);
  const n = notes[r[2]];
  showInfo({ title: nm || (merged ? 'Buildings (merged for speed)' : 'Building'), kind: merged ? 'Existing · ' + b[6] + ' buildings merged into blocks' : 'Existing building', chip: CC[b[0]], rows, note: n ? n[0] : null, src: n ? n[1] : null });
}
// ---------- fly ----------
function flyTo(x, y, dist) {
  const a = controls.target.clone(), b = new THREE.Vector3(x, terH(x, y), -y), pa = camera.position.clone();
  const dir = pa.clone().sub(a).normalize(); const pb = b.clone().add(new THREE.Vector3(0.45, 0.62, 0.64).normalize().multiplyScalar(dist));
  fly = { t0: performance.now(), a, b, pa, pb };
}
// ---------- controls ----------
const controls = new MapControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.12; controls.maxPolarAngle = 1.43; controls.minDistance = 40; controls.maxDistance = 24000; controls.screenSpacePanning = false;
controls.addEventListener('change', () => dirty = true);
{
  const c = (Q.get('cam') || '').split(',').map(Number);
  if (c.length === 6 && c.every(isFinite)) { camera.position.set(c[0], c[1], c[2]); controls.target.set(c[3], c[4], c[5]); }
  else { controls.target.set(-120, 40, -180); camera.position.set(1150, 1550, 2650); }
  if (small && c.length !== 6) camera.position.set(1500, 2100, 3300);
  controls.update();
}
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; fly = null; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; down = null;
  const m = new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(m, camera);
  const vis = SM.filter(o => o.mesh.visible).map(o => o.mesh); const hs = vis.length ? ray.intersectObjects(vis, false)[0] : null;
  const hb = pickBuilding(ray.ray.origin, ray.ray.direction);
  if (hs && (!hb || hs.distance <= hb.t + 5)) selectScheme(hs.object.userData.s);
  else if (hb) showBuilding(hb.i);
  else { $('#info').classList.remove('open'); dirty = true; }
});
// ---------- key ----------
let keyMin = small;
function renderKey() {
  const k = $('#key'); k.classList.toggle('min', keyMin);
  let h = '<div class="kh"><span>Use</span><span>' + (keyMin ? '▾' : '▴') + '</span></div>';
  for (let c = 0; c < 5; c++) {
    const sw = view === 'grey' ? '#d5d8de' : CC[c];
    h += '<div class="kr' + (clsOn[c] ? '' : ' off') + '" data-c="' + c + '"><span class="cc" style="background:' + sw + '"></span>' + CN[c] + (CSUB[c] ? ' <span style="color:#8a919c;font-size:11px">' + CSUB[c] + '</span>' : '') + '</div>';
    if (c === 0 && view === 'use') h += '<div class="kb">' + [['≤4', 0], ['5–10', 1], ['11+', 2]].map(a => '<span><i class="cc" style="background:' + RES[a[1]] + '"></i>' + a[0] + '</span>').join('') + '</div>';
  }
  if (mode === 'future' && look === 'highlight') h += '<div class="kn"><span style="display:inline-block;width:14px;height:9px;border:2px solid #ff6a1f;border-radius:3px"></span>New scheme</div>';
  if (view === 'grey') h += '<div class="kn">Grey view: tap a use to hide it</div>';
  k.innerHTML = h; positionKey();
}
function positionKey() { const t = $('#top').getBoundingClientRect(); $('#key').style.top = Math.round(t.bottom + 8) + 'px'; }
$('#key').addEventListener('click', e => { const r = e.target.closest('.kr'); if (r) { const c = +r.dataset.c; clsOn[c] = clsOn[c] ? 0 : 1; apply(); return; } if (e.target.closest('.kh')) { keyMin = !keyMin; renderKey(); } });
// ---------- apply ----------
let lastView = null, lastLook = null;
function apply() {
  const fut = mode === 'future';
  groups.existing.visible = !!L.existing;
  for (let c = 0; c < 5; c++) for (let rp = 0; rp < 2; rp++) { const g = GR[c][rp]; if (g) g.grp.visible = !!clsOn[c] && (rp === 0 || !fut); }
  groups.schemes.visible = fut && !!L.schemes;
  for (const o of SM) { const on = !!clsOn[o.s.cls]; o.mesh.visible = on; o.outline.visible = on && look === 'highlight'; }
  for (const o of ZM) { const on = !!clsOn[o.z.cls]; o.mesh.visible = on; o.ln.visible = on; o.mat.opacity = look === 'highlight' ? 0.3 : 0.2; }
  groups.surround.visible = !!L.surround;
  groups.cur.visible = !!L.cur; groups.prop.visible = fut && !!L.prop; groups.draw.visible = fut && !!L.draw; groups.ring.visible = !!L.labels;
  if (view !== lastView) { recolour(); lastView = view; }
  recolourSchemes(); recolourZones();
  document.querySelectorAll('#seg button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
  document.querySelectorAll('#look button').forEach(b => b.classList.toggle('on', b.dataset.k === look));
  document.querySelectorAll('#view button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  document.querySelectorAll('#stn button').forEach(b => b.classList.toggle('on', b.dataset.st === stn));
  $('#look').classList.toggle('off', !fut);
  $('#listbtn').textContent = fut ? 'Upcoming ▴' : 'Upcoming (2036) ▴';
  renderKey(); buildList(); dirty = true;
}
document.querySelectorAll('#seg button').forEach(b => b.onclick = () => { mode = b.dataset.m; apply(); });
document.querySelectorAll('#look button').forEach(b => b.onclick = () => { look = b.dataset.k; apply(); });
document.querySelectorAll('#stn button').forEach(b => b.onclick = () => { stn = b.dataset.st; apply(); });
document.querySelectorAll('#view button').forEach(b => b.onclick = () => { view = b.dataset.v; apply(); });
document.querySelectorAll('[data-l]').forEach(i => i.onchange = () => { L[i.dataset.l] = i.checked ? 1 : 0; apply(); });
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { $('#' + b.dataset.close).classList.remove('open'); dirty = true; });
function toggle(id) { for (const p of ['list', 'layers', 'src']) if (p !== id) $('#' + p).classList.remove('open'); $('#' + id).classList.toggle('open'); dirty = true; }
$('#listbtn').onclick = () => toggle('list'); $('#layerbtn').onclick = () => toggle('layers'); $('#srcbtn').onclick = () => toggle('src');
// ---------- list ----------
let tab = 's', lf = -1;
function buildList() {
  const chips = $('#chips'), items = $('#items');
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  if (tab === 's') {
    chips.style.display = 'flex';
    chips.innerHTML = '<button data-f="-1" class="' + (lf < 0 ? 'on' : '') + '">All</button>' + [0, 1, 2, 3].map(c => '<button data-f="' + c + '" class="' + (lf === c ? 'on' : '') + '">' + CN[c] + '</button>').join('');
    const S = D.schemes.filter(s => lf < 0 || s.cls === lf).sort((a, b) => b.h - a.h), Z = D.zones.filter(z => lf < 0 || z.cls === lf);
    items.innerHTML = S.map(s => '<div class="it" data-s="' + s.id + '"><span class="n">' + esc(s.name) + '</span><span class="h">' + (s.hEst ? '≈' : '') + Math.round(s.h) + ' m</span><span class="s"><span class="dot" style="background:' + STAT[s.status][1] + '"></span>' + STAT[s.status][0] + ' · ' + esc(s.year) + ' · <span class="cc" style="background:' + CC[s.cls] + '"></span>' + CN[s.cls] + '</span></div>').join('')
      + (Z.length ? '<div class="tier">Regeneration areas (no heights)</div>' + Z.map(z => '<div class="it" data-z="' + z.id + '"><span class="n">' + esc(z.name) + '</span><span class="h">area</span><span class="s"><span class="dot" style="background:' + STAT[z.status][1] + '"></span>' + STAT[z.status][0] + ' · <span class="cc" style="background:' + CC[z.cls] + '"></span>' + CN[z.cls] + '</span></div>').join('') : '');
  } else {
    chips.style.display = 'none';
    const sec = [['prop', 'Proposed', 'solid #7a5bd1'], ['draw', 'Drawing board', 'dotted #8d93a3']];
    items.innerHTML = sec.map(([k, n, st]) => '<div class="tier"><i style="border-top:3px ' + st + '"></i>' + n + '</div>' + D.transport.filter(t => t.tier === k && t.kind !== 'stop').map(t => '<div class="it" data-t="' + t.id + '"><span class="n">' + esc(t.name) + '</span><span class="h">' + (tpos(t) ? '' : 'off map') + '</span><span class="s">' + esc(t.status.length > 92 ? t.status.slice(0, 90) + '…' : t.status) + '</span></div>').join('')).join('');
  }
}
$('.tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; buildList(); } };
$('#chips').onclick = e => { const b = e.target.closest('button'); if (b) { lf = +b.dataset.f; buildList(); } };
$('#items').onclick = e => {
  const it = e.target.closest('.it'); if (!it) return;
  if (it.dataset.s) selectScheme(D.schemes.find(s => s.id === it.dataset.s));
  else if (it.dataset.z) selectZone(D.zones.find(z => z.id === it.dataset.z));
  else if (it.dataset.t) selectTransport(D.transport.find(t => t.id === it.dataset.t));
  if (innerWidth < 700) $('#list').classList.remove('open');
};
// ---------- about ----------
{
  const sh = D.meta.stats.share, pc = k => Math.round(sh[k][0] * 1000) / 10, fmt = n => n.toLocaleString('en-GB'), cn = D.meta.cls.n;
  $('#srcb').innerHTML =
    '<p><b>Buildings.</b> © OpenStreetMap contributors (ODbL; Geofabrik extracts). ' + fmt(D.meta.nb) + ' footprints within 10 km: ' + fmt(D.meta.nindiv) + ' drawn individually and ' + fmt(D.meta.nmerged) + ' small outer ones merged into blocks to keep it fast; ' + fmt(D.meta.ndrop) + ' sheds and garages under 25 m² left out. Heights from Environment Agency LiDAR (1 m, OGL v3) within about 5.4 km; beyond that from OSM tags or a default (estimate). Large buildings are massed from LiDAR so stadium stands and train sheds keep their shape.</p>' +
    '<p><b>Use classes.</b> ' + pc('T') + '% of buildings are classed from their own OSM tags; ' + pc('P') + '% are inferred from a shop, office or amenity point inside; ' + pc('L') + '% are inferred from the surrounding landuse (mostly houses in residential areas), and ' + pc('U') + '% are unknown (shown as Other / unknown). Inferred classes are flagged on each building’s card. Student accommodation counts as Residential. By count: Residential ' + fmt(cn[0]) + ', Commercial ' + fmt(cn[1]) + ', Offices ' + fmt(cn[2]) + ', Mixed use ' + fmt(cn[3]) + ', Other ' + fmt(cn[4]) + '.</p>' +
    '<p><b>Upcoming schemes.</b> Council records, developer pages and local press; each scheme links its source. Heights are shown only where published; others are estimated from storeys (about 3.2 m a floor for homes, 4 m for offices) and marked “≈”. Footprints are indicative. Regeneration areas have no heights.</p>' +
    '<p><b>Transport.</b> Current: OpenStreetMap. Proposed (committed, funded, consented or under construction with a real programme) and Drawing board (aspirational, early-stage or unfunded): Nexus, North East Combined Authority and planning documents; each item links its source. Where no alignment is published, only a pin is shown.</p>' +
    '<p>Parks, water and roads are for orientation only. Google Earth was used only as a visual reference. Model built ' + esc(D.meta.built) + '.</p>';
}
// ---------- loop ----------
addEventListener('resize', () => { camera.fov = innerWidth < 600 ? 50 : 35; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); lineMats.forEach(m => m.resolution.set(innerWidth, innerHeight)); positionKey(); dirty = true; });
const v = new THREE.Vector3();
function updateLabels() {
  const W = innerWidth, H = innerHeight, cand = [];
  for (const l of DOM) {
    let show = l.vis(); if (show) { show = camera.position.distanceTo(l.p) <= l.max; if (show) { v.copy(l.p).project(camera); show = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; } }
    if (show) { l.sx = (v.x + 1) / 2 * W; l.sy = (1 - v.y) / 2 * H; cand.push(l); } else if (l.el.style.display !== 'none') l.el.style.display = 'none';
  }
  cand.sort((a, b) => a.prio - b.prio || a.sy - b.sy);
  const placed = [];
  for (const l of cand) {
    if (!l.w) { l.el.style.display = ''; l.w = l.el.offsetWidth || 80; }
    const x0 = l.sx - l.w / 2, x1 = l.sx + l.w / 2, y1 = l.c ? l.sy + l.h / 2 : l.sy, y0 = y1 - l.h;
    let ok = true; for (const p of placed) if (x0 < p[2] && x1 > p[0] && y0 < p[3] && y1 > p[1]) { ok = false; break; }
    if (ok) { placed.push([x0, y0, x1, y1]); l.el.style.display = ''; l.el.style.left = l.sx.toFixed(1) + 'px'; l.el.style.top = l.sy.toFixed(1) + 'px'; } else if (l.el.style.display !== 'none') l.el.style.display = 'none';
  }
}
function frame(t) {
  if (fly) { const k = Math.min((t - fly.t0) / 1100, 1), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; controls.target.lerpVectors(fly.a, fly.b, e); camera.position.lerpVectors(fly.pa, fly.pb, e); if (k >= 1) fly = null; dirty = true; }
  if (controls.update()) dirty = true;
  if (dirty) { renderer.render(scene, camera); updateLabels(); dirty = false; }
  requestAnimationFrame(frame);
}
window.__api = { set(o) { if (o.stn) stn = o.stn; if (o.mode) mode = o.mode; if (o.look) look = o.look; if (o.view) view = o.view; if (o.layers) Object.assign(L, o.layers); if (o.cls) o.cls.forEach((v, i) => clsOn[i] = v); apply(); }, panel(id) { toggle(id); }, tab(t) { tab = t; buildList(); }, filter(f) { lf = f; buildList(); }, scheme(id) { selectScheme(D.schemes.find(s => s.id === id)); }, zone(id) { selectZone(D.zones.find(s => s.id === id)); }, tr(id) { selectTransport(D.transport.find(s => s.id === id)); }, cam(a) { camera.position.set(a[0], a[1], a[2]); controls.target.set(a[3], a[4], a[5]); controls.update(); dirty = true; }, building(i) { showBuilding(i); }, stats() { return { rec: rec.length, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; } };
apply();
{
  const ls = Q.get('layers'); if (ls) { ls.split(',').forEach(p => { const [k, v2] = p.split(':'); L[k] = +v2; const i = document.querySelector('[data-l=' + k + ']'); if (i) i.checked = !!+v2; }); apply(); }
  const cl = Q.get('cls'); if (cl) { cl.split('').forEach((v2, i) => clsOn[i] = +v2); apply(); }
}
loadEl.remove();
requestAnimationFrame(frame);
window.__ready = true;
