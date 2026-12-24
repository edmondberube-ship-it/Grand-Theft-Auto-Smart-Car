// City layout: streets, blocks, buildings, and where every object stands. No rendering here.
// tools/dump: Blender reads this same layout to build the city, so models and collisions always agree.
let seed = 11;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const range = (a, b) => a + (b - a) * rnd(), one = a => a[Math.floor(rnd() * a.length)];
export const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export const AV = [-252, -180, -108, -36, 36, 108, 180, 252], ST = [-280, -210, -140, -70, 0, 70, 140, 210, 280]; // avenue x, street z
export const HALF = 6.5, WALK = 4, CURB = .15, EDGE_X = 276, EDGE_Z = 304;
export const PARK = { x0: -108, x1: 36, z0: 0, z1: 140 };
const inPark = (x, z) => x > PARK.x0 && x < PARK.x1 && z > PARK.z0 && z < PARK.z1;

/* Crossings and the streets between them */
export const nodes = [];
AV.forEach((x, i) => ST.forEach((z, j) => { if (!inPark(x, z)) nodes.push({ x, z, i, j, out: [] }); }));
const nodeAt = (i, j) => nodes.findIndex(n => n.i === i && n.j === j);
export const links = [];
nodes.forEach((n, a) => { for (const [di, dj] of [[1, 0], [0, 1]]) { const b = nodeAt(n.i + di, n.j + dj); if (b < 0) continue; const m = nodes[b]; if (inPark((n.x + m.x) / 2, (n.z + m.z) / 2)) continue; links.push({ a, b, ns: di === 0 }); n.out.push(b); m.out.push(a); } });

/* Long runs of street, sampled every 5 m, for police route-finding */
export const roads = [];
const run = (p, q) => { const L = Math.hypot(q.x - p.x, q.z - p.z), tx = (q.x - p.x) / L, tz = (q.z - p.z) / L, n = Math.round(L / 5), pts = []; for (let i = 0; i <= n; i++) pts.push({ x: p.x + tx * L * i / n, z: p.z + tz * L * i / n, tx, tz, s: L * i / n }); roads.push({ closed: false, pts, length: L }); };
AV.forEach((x, i) => { let s = null; ST.forEach((z, j) => { const a = nodeAt(i, j), b = nodeAt(i, j + 1), ok = b >= 0 && a >= 0 && links.some(l => l.a === a && l.b === b); if (ok && !s) s = { x, z }; if (!ok && s) { run(s, { x, z }); s = null; } }); });
ST.forEach((z, j) => { let s = null; AV.forEach((x, i) => { const a = nodeAt(i, j), b = nodeAt(i + 1, j), ok = b >= 0 && a >= 0 && links.some(l => l.a === a && l.b === b); if (ok && !s) s = { x, z }; if (!ok && s) { run(s, { x, z }); s = null; } }); });

export function nearestRoad(x, z) {
  let d = 1e9, p = null;
  for (const l of links) { const a = nodes[l.a], b = nodes[l.b], L = l.ns ? b.z - a.z : b.x - a.x, t = Math.min(1, Math.max(0, l.ns ? (z - a.z) / L : (x - a.x) / L)), px = l.ns ? a.x : a.x + L * t, pz = l.ns ? a.z + L * t : a.z, q = Math.hypot(px - x, pz - z); if (q < d) { d = q; p = { x: px, z: pz, tx: l.ns ? 0 : 1, tz: l.ns ? 1 : 0 }; } }
  return { d, p };
}
export const isRoad = (x, z) => nearestRoad(x, z).d < HALF;
export const onLand = (x, z) => Math.abs(x) < EDGE_X && Math.abs(z) < EDGE_Z;
export const ground = (x, z) => !onLand(x, z) ? -7 : isRoad(x, z) ? 0 : CURB;

/* Blocks. Each is a raised slab; lot = the part inside the sidewalks */
export const blocks = [];
const SPECIAL = { '0,-35': 'square', '144,105': 'site', '-216,35': 'stunt', '216,105': 'green' }, WIDE = ['-144,-245', '72,245'];
for (let i = 0; i < AV.length - 1; i++) for (let j = 0; j < ST.length - 1; j++) {
  const x0 = AV[i], x1 = AV[i + 1], z0 = ST[j], z1 = ST[j + 1], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (inPark(cx, cz)) continue;
  const key = cx + ',' + cz, kind = SPECIAL[key] || (cz < 0 && cz > -210 && cx > -108 && cx < 180 ? 'mid' : cx < -108 && cz > -210 || cz > 140 && cx < 36 ? 'brown' : 'mix');
  blocks.push({ x0: x0 + HALF, x1: x1 - HALF, z0: z0 + HALF, z1: z1 - HALF, kind, wide: WIDE.includes(key) });
}
blocks.push({ x0: PARK.x0 + HALF, x1: PARK.x1 - HALF, z0: PARK.z0 + HALF, z1: PARK.z1 - HALF, kind: 'park' });
{ const a = AV[0] - HALF, b = AV.at(-1) + HALF, c = ST[0] - HALF, d = ST.at(-1) + HALF; // waterfront
  blocks.push({ x0: -EDGE_X, x1: a, z0: -EDGE_Z, z1: EDGE_Z, kind: 'shore' }, { x0: b, x1: EDGE_X, z0: -EDGE_Z, z1: EDGE_Z, kind: 'shore' }, { x0: a, x1: b, z0: -EDGE_Z, z1: c, kind: 'shore' }, { x0: a, x1: b, z0: d, z1: EDGE_Z, kind: 'shore' }); }

/* Buildings fill two rows per block, facing the street on each side. yaw 0 faces +z. */
export const FLOOR = 3.4;
export const buildings = [];
for (const b of blocks) {
  if (!['mid', 'brown', 'mix'].includes(b.kind)) continue;
  const X0 = b.x0 + WALK, X1 = b.x1 - WALK, Z0 = b.z0 + WALK, Z1 = b.z1 - WALK, W = X1 - X0, D = (Z1 - Z0 - 4) / 2;
  for (const side of [0, 1]) {
    const n = b.kind === 'mid' || b.wide ? 2 : b.kind === 'brown' ? 6 : 4; let cut = Array.from({ length: n }, () => range(.85, 1.15)); const sum = cut.reduce((p, q) => p + q); let x = X0;
    for (let k = 0; k < n; k++) {
      const w = cut[k] / sum * W - .02, style = b.kind === 'mid' ? one(['glass', 'glass', 'dark', 'deco', 'deco', 'stone', 'grid']) : b.kind === 'brown' ? 'brown' : one(['brick', 'brick', 'tan', 'stone', 'brick', 'grid']);
      const floors = b.kind === 'mid' ? Math.round(range(16, 42)) : b.kind === 'brown' ? 4 : style === 'brick' || style === 'tan' ? Math.round(range(5, 7)) : Math.round(range(9, 15)), d = b.kind === 'brown' ? D - 5 : D;
      const yaw = side ? 0 : Math.PI, z = side ? Z1 - d / 2 - (b.kind === 'brown' ? 2.6 : 0) : Z0 + d / 2 + (b.kind === 'brown' ? 2.6 : 0);
      buildings.push({ x: x + w / 2, z, w, d, yaw, floors, style, kind: b.kind, h: floors * FLOOR + 1, tint: rnd(), pick: Math.floor(rnd() * 1000), corner: k === 0 || k === n - 1 }); x += w + .02;
    }
  }
}

/* Shops you can walk into. Local axes: x right, z out of the front; door = where the door gap sits along the front. */
export const shops = [{ id: 'toy', type: 'toy', name: 'Toy Cars', model: 'toyshop', x: 21, z: -19, yaw: -Math.PI / 2, w: 14, d: 10, h: 4.4, door: 0 }, { id: 'garage', type: 'garage', name: 'My garage', model: 'garage', x: -20, z: -19, yaw: Math.PI / 2, w: 14, d: 12, h: 4.6, door: 0, dw: 5, lintel: 3.5 }];
/* The other shops take the ground of the building nearest to where they should be. A wide building only gives up one end. */
const KIND = { market: { w: 24, d: 16, door: -4 }, guns: { w: 12, d: 11, door: 0 }, burger: { w: 12, d: 11, door: 0 }, clothes: { w: 12, d: 11, door: 0 }, hair: { w: 12, d: 11, door: 0 }, police: { w: 24, d: 13, door: 0, h: 8.6, dw: 2.4, lintel: 3, back: 7.5 } }; // back: how far it stands from the sidewalk
function carve(type, name, tx, tz, sign) {
  const K = KIND[type]; let b = null, bd = 1e9; for (const q of buildings) { if (q.kind !== 'mid' && q.kind !== 'mix' || q.w < K.w + .1) continue; const s = q.yaw ? -1 : 1, d = Math.hypot(Math.max(0, Math.abs(q.x - tx) - q.w / 2), q.z + s * q.d / 2 - tz) + Math.abs(q.x - tx) * .02; if (d < bd) { bd = d; b = q; } }
  const s = b.yaw ? -1 : 1, front = b.z + s * b.d / 2; let x = b.x; if (b.w - K.w < 8) b.kind = 'market'; else { const left = tx < b.x; x = left ? b.x - b.w / 2 + K.w / 2 + .1 : b.x + b.w / 2 - K.w / 2 - .1; b.w -= K.w + .2; b.x += (left ? 1 : -1) * (K.w / 2 + .1); b.corner = true; }
  shops.push({ id: sign || type + shops.length, type, name, sign, model: { guns: 'gunshop', hair: 'salon', police: 'station' }[type] || type, x, z: front - s * (K.d / 2 + (K.back || 0)), yaw: b.yaw, w: K.w, d: K.d, h: K.h || 4.4, door: K.door, dw: K.dw, lintel: K.lintel, back: K.back });
}
carve('market', 'Fresh Mart', 58, -10.5, 'signA'); carve('market', 'City Grocer', -58, -80.5, 'signB'); carve('market', 'Sunny Foods', 72, 269, 'signC'); carve('market', 'Harbor Market', -144, -220.5, 'signD');
carve('guns', 'Ammo Depot', 10, -80.5); carve('burger', 'Burger Stop', 95, -10.5); carve('clothes', 'Fresh Threads', -20, -80.5); carve('guns', 'Ammo Depot', 216, 199.5); carve('burger', 'Burger Stop', 216, -80.5); carve('burger', 'Burger Stop', 60, 199.5); carve('clothes', 'Fresh Threads', 144, 10.5); carve('guns', 'Ammo Depot', -60, -220.5);
carve('hair', 'Sharp Cuts', 40, -80.5); carve('hair', 'Sharp Cuts', 120, 10.5); carve('police', 'Police station', 94, -80.5);
export const station = shops.at(-1); // the police let you go here
export const inside = (s, lx, lz) => [s.x + Math.cos(s.yaw) * lx + Math.sin(s.yaw) * lz, s.z - Math.sin(s.yaw) * lx + Math.cos(s.yaw) * lz];
export const localTo = (s, x, z) => { const dx = x - s.x, dz = z - s.z; return [Math.cos(s.yaw) * dx - Math.sin(s.yaw) * dz, Math.sin(s.yaw) * dx + Math.cos(s.yaw) * dz]; };
export const shopAt = (x, z) => shops.find(s => { const [a, b] = localTo(s, x, z); return Math.abs(a) < s.w / 2 && Math.abs(b) < s.d / 2; });
// Someone on foot who must go through a door: where to head next
export function viaDoor(x, z, tx, tz) { const a = shopAt(x, z), b = shopAt(tx, tz); if (a === b) return [tx, tz]; const s = a || b, [lx, lz] = localTo(s, x, z), off = Math.abs(lx - s.door), Z = s.d / 2; if (a) return off > .55 && lz < Z - .6 ? inside(s, s.door, Z - 1.1) : inside(s, s.door, Z + 1.7); return off > .55 || lz > Z + 2.2 ? inside(s, s.door, Z + 1.7) : inside(s, s.door, Z - 1.3); }

/* Ramps. yaw 0 launches toward +z. x,z is the middle of the ramp. */
export const ramps = [
  { x: 0, z: -34, yaw: Math.PI, L: 7, H: 1.7, W: 5 }, 
  { x: 131, z: 92, yaw: 0, L: 8, H: 2.2, W: 4.4 }, { x: 160, z: 118, yaw: Math.PI, L: 8, H: 2.2, W: 4.4 },
  { x: 8 - EDGE_X, z: -90, yaw: 0, L: 9, H: 2.4, W: 4.4 }, { x: 8 - EDGE_X, z: 60, yaw: 0, L: 9, H: 2.4, W: 4.4 }, { x: EDGE_X - 8, z: 30, yaw: Math.PI, L: 9, H: 2.4, W: 4.4 },
  { x: -40, z: EDGE_Z - 8, yaw: Math.PI / 2, L: 9, H: 2.4, W: 4.4 }, { x: 70, z: 8 - EDGE_Z, yaw: -Math.PI / 2, L: 9, H: 2.4, W: 4.4 },
  { x: -205, z: 20, yaw: 0, L: 8, H: 2.2, W: 4.4 }, { x: -227, z: 50, yaw: Math.PI, L: 8, H: 2.2, W: 4.4 }, { x: -237, z: 16, yaw: Math.PI / 2, L: 7, H: 1.7, W: 5 }, // the stunt park
].map(r => ({ ...r, y: CURB }));

/* Fixed street furniture: {type, x, z, yaw, s, r} where r is its solid radius */
export const fixed = [];
const put = (type, x, z, yaw, r = .25, s = 1) => fixed.push({ type, x, z, yaw, r, s });
const free = (x, z, m) => fixed.every(f => Math.hypot(f.x - x, f.z - z) > m + f.r) && ramps.every(r => Math.hypot(r.x - x, r.z - z) > r.L / 2 + m + 1);
nodes.forEach(n => { for (const [sx, sz, yaw] of [[1, 1, 0], [-1, 1, -Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI / 2]]) put('signal', n.x + sx * 7.15, n.z + sz * 7.15, yaw, .16); });
links.forEach((l, li) => {
  const a = nodes[l.a], b = nodes[l.b], L = l.ns ? b.z - a.z : b.x - a.x, at = (t, o) => l.ns ? [a.x + o, a.z + t] : [a.x + t, a.z + o];
  for (const side of [-1, 1]) {
    const face = l.ns ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : side > 0 ? Math.PI : 0, mid = at(L / 2, side * 14), blk = blocks.find(q => mid[0] > q.x0 && mid[0] < q.x1 && mid[1] > q.z0 && mid[1] < q.z1);
    for (let t = 18 + (side > 0 ? 9 : 0); t < L - 13; t += 24) put('lamp', ...at(t, side * 7.2), face, .14);
    for (let t = 14; t < L - 12; t += range(9, 15)) { const [x, z] = at(t, side * 7.25); if (free(x, z, 2.4) && rnd() < (blk?.kind === 'brown' ? .95 : blk?.kind === 'mid' ? .28 : .55)) put('tree', x, z, rnd() * 6, .2, range(.8, 1.1)); }
    for (const [ty, p, r] of [['hydrant', .7, .22], ['mailbox', .35, .35], ['meter', .8, .08], ['meter', .8, .08], ['bikerack', .3, .5]]) if (rnd() < p) { const [x, z] = at(range(13, L - 13), side * 7.1); if (free(x, z, 1.5)) put(ty, x, z, face, r); }
    if (blk && ['mid', 'mix'].includes(blk.kind) && rnd() < .3) { const [x, z] = at(range(16, L - 16), side * 7.9); if (free(x, z, 2.6)) put(one(['cart', 'newsstand']), x, z, face + Math.PI, 1.25); }
  }
});
for (const [x, z, y] of [[45.5, -61, 0], [-45.5, 9.4, Math.PI], [98.5, 60.5, 0], [-98, -131, 0]]) { for (let i = fixed.length; i--;) if (fixed[i].type !== 'signal' && Math.hypot(fixed[i].x - x, fixed[i].z - z) < 4) fixed.splice(i, 1); put('subway', x, z + (y ? 3 : -3), y, 1.5); }
/* Park */
export const POND = { x: -66, z: 98, r: 17 };
export const paths = [[[-101.5, 70], [-36, 70]], [[-36, 70], [29.5, 70]], [[-36, 6.5], [-36, 70]], [[-36, 70], [-36, 133.5]], [[-36, 70], [0, 34]], [[0, 34], [29.5, 6.5]], [[-36, 70], [-72, 34]], [[-72, 34], [-101.5, 6.5]], [[-36, 70], [4, 108]], [[4, 108], [29.5, 133.5]]];
export const pathDist = (x, z) => Math.min(...paths.map(([a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); }));
put('fountain', -36, 70, 0, 4.2);
for (let i = 0; i < 900 && fixed.filter(f => f.type === 'bigtree').length < 74; i++) { const x = range(-97, 25), z = range(11, 129); if (pathDist(x, z) > 3.6 && Math.hypot(x - POND.x, z - POND.z) > POND.r + 2.5 && Math.hypot(x + 36, z - 70) > 11 && free(x, z, 3.4)) put('bigtree', x, z, rnd() * 6, .35, range(.8, 1.3)); }
for (let i = 0; i < 300 && fixed.filter(f => f.type === 'rock').length < 9; i++) { const x = range(-95, 22), z = range(12, 128); if (pathDist(x, z) > 5 && Math.hypot(x - POND.x, z - POND.z) > POND.r + 2 && free(x, z, 3)) put('rock', x, z, rnd() * 6, 1.5, range(.7, 1.3)); }
for (const [a, b] of paths) for (const t of [.35, .7]) for (const s of [-1, 1]) { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), x = a[0] + dx * t - dz / L * s * 2.5, z = a[1] + dz * t + dx / L * s * 2.5; if (Math.hypot(x + 36, z - 70) > 9 && free(x, z, 1.4)) put(s > 0 ? 'bench' : 'parklamp', x, z, Math.atan2(dz * s, -dx * s) , s > 0 ? .75 : .12); }
/* The small park in the east */
for (let i = 0; i < 400 && fixed.filter(f => f.type === 'bigtree' && f.x > 180).length < 15; i++) { const x = range(196, 236), z = range(84, 126); if (Math.hypot(x - 216, z - 105) > 9 && free(x, z, 4.5)) put('bigtree', x, z, rnd() * 6, .35, range(.8, 1.3)); }
for (const [x, z, y] of [[208, 105, Math.PI / 2], [224, 105, -Math.PI / 2], [216, 97, 0], [216, 113, Math.PI]]) put('bench', x, z, y, .75); put('planter', 216, 105, 0, 1.1);
/* Square, building site, waterfront */
for (const [x, z] of [[-24, -52], [24, -52], [-24, -58]]) put('planter', x, z, 0, 1.1);
for (const [x, z, y] of [[-26, -36, Math.PI / 2], [26, -36, -Math.PI / 2], [26, -28, -Math.PI / 2], [12, -58, 0]]) put('bench', x, z, y, .75);
put('crane', 144, 104, .5, 1.6); for (const [x, z] of [[122, 122], [166, 86]]) put('girders', x, z, .3, 1.8); put('digger', 148, 84, 2.2, 2);
for (let x = -266; x <= 266; x += 19) for (const s of [-1, 1]) if (free(x, s * (EDGE_Z - 14.5), 1.5)) put(Math.round(x / 19) % 2 ? 'bench' : 'tree', x, s * (EDGE_Z - 14.5), s > 0 ? 0 : Math.PI, .6);
for (const s of shops) for (let i = fixed.length; i--;) { const f = fixed[i]; if (f.type === 'signal') continue; const [a, b] = localTo(s, f.x, f.z), door = Math.abs(a - s.door) < 1.2 + (s.dw || 2) / 2 && b > 0 && b < s.d / 2 + (f.type === 'lamp' ? 3 : 7); if (door || Math.abs(a) < s.w / 2 + .5 && (s.back && b > 0 ? b < s.d / 2 + s.back + (f.type === 'lamp' ? 2 : 6) : Math.abs(b) < s.d / 2 + 1.6)) fixed.splice(i, 1); } // keep shop fronts clear
for (let i = fixed.length; i--;) if (fixed[i].type === 'meter' || fixed[i].type === 'bikerack' && i % 2) fixed.splice(i, 1); // tidy sidewalks
export const solids = [{ x: EDGE_X - 5.5, z: -105, w: 11, d: 18, h: 24 }]; // the bridge's stone anchorage
export const trees = [];

/* Loose things to smash. f forward, s sideways from an anchor. */
export const props = [];
const prop = (type, x, z, up = 0, yaw = 0) => props.push({ type, x, y: ground(x, z) + up, z, yaw });
const at = (o, f, s) => [o.x + Math.sin(o.yaw) * f + Math.cos(o.yaw) * s, o.z + Math.cos(o.yaw) * f - Math.sin(o.yaw) * s];
const pyramid = (o, f, n) => { for (let row = 0; row < n; row++) for (let i = 0; i < n - row; i++) prop('crate', ...at(o, f, (i - (n - row - 1) / 2) * 1.06), .46 + row * .92, o.yaw); };
const drums = (o, f, n) => { for (let r = 0; r < n; r++) for (let k = 0; k <= r; k++) prop('drum', ...at(o, f + r * .95, k - r / 2), .5); };
pyramid(ramps[0], 17, 5); drums(ramps[1], 20, 4); pyramid(ramps[3], 26, 4); drums(ramps[4], 26, 4); pyramid(ramps[5], 26, 4); drums(ramps[6], 26, 4); pyramid(ramps[7], 26, 4); pyramid(ramps[8], 17, 4); drums(ramps[9], 17, 4); pyramid(ramps[10], 15, 3);
for (const r of ramps) for (const s of [-1, 1]) prop('cone', ...at(r, -r.L / 2 - 1.2, s * (r.W / 2 + .3)), .02);
for (let i = 0; i < 9; i++) prop('cone', 116 + i * 2.2, 80.5, .02);
for (const l of links) { const a = nodes[l.a], b = nodes[l.b], L = l.ns ? b.z - a.z : b.x - a.x; for (const side of [-1, 1]) { const mk = (ty, t, o, up) => { const [x, z] = l.ns ? [a.x + side * o, a.z + t] : [a.x + t, a.z + side * o]; if (free(x, z, .7)) prop(ty, x, z, up, l.ns ? Math.PI / 2 : 0); };
  if (rnd() < .5) mk('trash', range(12, 16), 7.3, .48); if (rnd() < .33) { const t = range(20, L - 20); } if (rnd() < .28) mk('newsbox', L - 14, 7.3, .52); } }

export const pickups = []; // guns come from the gun shops now

/* Where people walk: the four corners of each crossing, joined along sidewalks and crosswalks, plus the park paths */
export const walk = [];
nodes.forEach((n, i) => { n.w = {}; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { n.w[sx + ',' + sz] = walk.length; walk.push({ x: n.x + sx * 8.7, z: n.z + sz * 8.7, n: [], node: i }); } });
const join = (a, b, cross) => { walk[a].n.push({ to: b, cross }); walk[b].n.push({ to: a, cross }); };
nodes.forEach(n => { for (const s of [-1, 1]) { join(n.w['-1,' + s], n.w['1,' + s], 'ns'); join(n.w[s + ',-1'], n.w[s + ',1'], 'ew'); } }); // cross = which traffic you walk across
links.forEach(l => { const a = nodes[l.a], b = nodes[l.b]; for (const s of [-1, 1]) l.ns ? join(a.w[s + ',1'], b.w[s + ',-1']) : join(a.w['1,' + s], b.w['-1,' + s]); });
nodes.forEach(n => { for (const [k, dx, dz] of [['-1,', -1, 0], ['1,', 1, 0]]) { const has = nodes.some(m => m.z === n.z && Math.sign(m.x - n.x) === dx && Math.abs(m.x - n.x) < 80 && links.some(l => (nodes[l.a] === n && nodes[l.b] === m) || (nodes[l.a] === m && nodes[l.b] === n))); if (!has) join(n.w[k + '-1'], n.w[k + '1']); } }); // no street on that side: just walk along
{ const base = walk.length, key = {}; const id = p => key[p] ??= (walk.push({ x: p[0], z: p[1], n: [], park: true }), walk.length - 1); for (const [a, b] of paths) join(id(a), id(b)); for (let i = base; i < walk.length; i++) { const p = walk[i]; if (p.x > -100 && p.x < 28 && p.z > 8 && p.z < 132) continue; let best = [...walk.keys()].filter(k => k < base).sort((q, r) => Math.hypot(walk[q].x - p.x, walk[q].z - p.z) - Math.hypot(walk[r].x - p.x, walk[r].z - p.z))[0]; join(i, best); } }

/* Traffic lights: north-south and east-west take turns */
export const CYCLE = 24;
export const light = (ns, t) => { const p = (t + (ns ? 0 : CYCLE / 2)) % CYCLE; return p < 9 ? 'green' : p < 11 ? 'yellow' : 'red'; };
export const spawn = { x: 0, z: -13, yaw: Math.PI };

/* What people bump into. push() slides a point out of anything solid. */
export const boxes = [], discs = [], poles = [];
const FALLS = { lamp: 1, signal: 1, parklamp: 1, hydrant: 1, mailbox: 1, tree: 1, bigtree: 1, rock: 1, planter: 1, cart: 1, newsstand: 1, bikerack: 1 }; // what a car can knock over or shove away (benches too)
for (const s of shops) { // walls with a door gap, a roof, and the furniture
  const X = s.w / 2, Z = s.d / 2, add = (x0, x1, z0, z1, h, y0 = 0) => { const [cx, cz] = inside(s, (x0 + x1) / 2, (z0 + z1) / 2), q = Math.abs(Math.sin(s.yaw)) > .5; boxes.push({ x: cx, z: cz, w: q ? z1 - z0 : x1 - x0, d: q ? x1 - x0 : z1 - z0, h, y0, shop: s }); };
  add(-X, X, -Z, -Z + .3, s.h); add(-X, -X + .3, -Z, Z, s.h); add(X - .3, X, -Z, Z, s.h); const dh = (s.dw || 2) / 2, lt = s.lintel || 2.6; add(-X, s.door - dh, Z - .3, Z, s.h); add(s.door + dh, X, Z - .3, Z, s.h); add(s.door - dh, s.door + dh, Z - .3, Z, s.h - lt, lt); add(-X, X, -Z, Z, .3, s.h);
  if (s.type === 'toy') { add(-6.65, -5.35, -3.95, 3.95, .86); add(-5.05, 3.05, -4.65, -3.45, .86); add(5.35, 6.65, -.65, 3.95, .86); add(3.55, 5.95, -2.5, -1.7, 1.02); for (const k of [-1, 1]) add(k * 6.75 - .31, k * 6.75 + .31, 4.74, 5.36, 2); }
  else if (s.type === 'garage') { add(-5.5, 1.3, -5.7, -4.8, .95); add(4.75, 6.4, -5.3, -3.6, .9); add(-6.7, -6, -3.6, -.6, 2); add(-6.55, -5.85, 1.35, 2.65, .9); }
  else if (s.type === 'guns') { add(-4.2, 3.4, -3, -2.1, 1.05); add(-5.7, -4.85, -1.2, 3.4, 1.05); add(5.1, 5.7, -3.5, 3.4, 2); }
  else if (s.type === 'burger') { add(-4.6, 4.6, -1.9, -1, 1.05); for (const k of [-1, 1]) add(k * 4.3 - 1.2, k * 4.3 + 1.2, 1.3, 2.5, .76); }
  else if (s.type === 'hair') { for (const k of [-1, 1]) { add(k * 5.45 - .25, k * 5.45 + .25, -3.4, 3.6, 2.6); for (const z of [-2.3, .1, 2.5]) add(k * 4.35 - .4, k * 4.35 + .4, z - .35, z + .35, 1.4); add(k * 4.9 - .3, k * 4.9 + .3, 4.3, 4.9, 1.2); } add(-5.2, 2.1, -5.2, -4.4, 2.4); add(2.9, 5.4, -4.2, -3.5, 1); }
  else if (s.type === 'police') { add(-3.4, 3.4, -1.7, -.8, 1.1); add(-11.7, -5.6, -2.7, -2.5, 2.95); add(-5.7, -5.6, -6.2, -2.6, 2.95); add(-11.7, -10.9, -1.2, 3.4, 1); for (const z of [-3.9, -.6, 2.7]) { add(6.2, 8.6, z - .55, z + .55, 1); add(7.05, 7.55, z - 1.3, z - .75, 1); } add(11.06, 11.7, -5.9, -3.2, 1.4); add(4.93, 5.07, -1.75, 3.75, 1); for (const k of [-1, 1]) { add(k * 1.75 - .28, k * 1.75 + .28, 6.45, 6.98, 3.2); add(k * 4 - .3, k * 4 + .3, 5.2, 5.8, 1.2); } add(10.8, 11, 6.8, 7, 3); }
  else if (s.type === 'clothes') { for (const k of [-1, 1]) add(k * 3.2 - 1.1, k * 3.2 + 1.1, -.4, .4, 1.4); add(-5.6, 1.6, -5.2, -4.6, 2.2); add(2.9, 5.5, -3.9, -3.1, 1); for (const k of [-1, 1]) add(k * 4 - .35, k * 4 + .35, 3.75, 4.45, 1.9); }
  else { for (const [x, a, b] of [[-9.2, -5.2, 2.2], [-6.6, -5.2, 2.2], [-1.6, -5.2, 1.6], [1.2, -5.2, 1.6], [4, -5.2, -.6], [6.8, -5.2, -.6]]) add(x - .44, x + .44, a, b, 1.8); add(-11.7, 9.4, -7.7, -6.85, 2.5); add(-10.25, -7.55, 4.15, 6.45, .85); add(4.55, 8.25, 3.5, 4.4, 1); add(8.2, 9.05, 2, 4.4, 1); add(9.6, 11.2, -.5, .4, 1.9); add(8, 10, 8.2, 8.9, 1); }
}
for (const b of buildings) { if (b.kind === 'market') continue; boxes.push({ x: b.x, z: b.z, w: b.w, d: b.d, h: b.h }); if (b.kind === 'brown') { const s = b.yaw ? -1 : 1; boxes.push({ x: b.x + s * b.w * .22, z: b.z + s * (b.d / 2 + .95), w: 1.95, d: 1.9, h: 1 }); } }
for (const s of solids) boxes.push(s);
for (const r of ramps) { const q = Math.abs(Math.sin(r.yaw)) > .5; boxes.push({ x: r.x, z: r.z, w: (q ? r.L : r.W) + .2, d: (q ? r.W : r.L) + .2, h: r.H, ramp: true }); }
for (const f of fixed) { if (f.type === 'subway') boxes.push({ x: f.x, z: f.z, w: 2.2, d: 5.1, h: 1.1 }); else if (f.type === 'bench') { const q = Math.abs(Math.sin(f.yaw)) > .7; boxes.push({ x: f.x, z: f.z, w: q ? .7 : 1.8, d: q ? 1.8 : .7, h: .8, f }); f.disc = boxes.at(-1); poles.push(f); } else { if (FALLS[f.type]) poles.push(f); discs.push({ f, x: f.x, z: f.z, r: f.r * (f.type === 'rock' ? f.s : 1), h: ({ hydrant: .7, bikerack: .8, planter: .7, rock: 1.1, girders: 1.1, fountain: .65, cart: 1.3, meter: 1.3, mailbox: 1.2 })[f.type] || 4, type: f.type }); f.disc = discs.at(-1); } }
/* Fences: 3 m sections that fall one by one. (nx, nz) points across the fence. */
const panel = (type, x, z, yaw) => { if (solids.some(s => Math.abs(s.x - x) < s.w / 2 + 1 && Math.abs(s.z - z) < s.d / 2 + 1)) return; const q = Math.abs(Math.sin(yaw)) > .5, f = { type, x, z, yaw, r: .06, s: 1, fence: true, nx: q ? 1 : 0, nz: q ? 0 : 1 }, b = { x, z, w: q ? .14 : 3, d: q ? 3 : .14, h: 1.15, f }; f.disc = b; fixed.push(f); boxes.push(b); poles.push(f); };
const fenceRun = (type, x0, z0, x1, z1, ok = () => true) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 3); for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (ok(x, z)) panel(type, x, z, z0 === z1 ? 0 : Math.PI / 2); } };
{ const X = EDGE_X - .7, Z = EDGE_Z - .7; for (const s of [-1, 1]) { fenceRun('rail', -X, s * Z, X, s * Z); fenceRun('rail', s * X, -Z, s * X, Z); } }
{ const e = HALF + WALK + .3, x0 = PARK.x0 + e, x1 = PARK.x1 - e, z0 = PARK.z0 + e, z1 = PARK.z1 - e, clear = (x, z) => pathDist(x, z) > 3.9 && !fixed.some(f => !f.fence && Math.hypot(f.x - x, f.z - z) < (f.type === 'subway' ? 4.5 : f.r + 1.3)); for (const z of [z0, z1]) fenceRun('fence', x0, z, x1, z, clear); for (const x of [x0, x1]) fenceRun('fence', x, z0, x, z1, clear); }
discs.push({ x: POND.x, z: POND.z, r: POND.r - .5, h: .2, pond: true });
const CELL = 12, grid = new Map(), cellOf = (x, z) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL);
const enter = (o, x0, x1, z0, z1) => { for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) { const k = i * 1000 + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); } };
{ const t = shops[0]; discs.push({ x: inside(t, 0, .2)[0], z: inside(t, 0, .2)[1], r: 1.3, h: .45, type: 'stand' }); }
for (const b of boxes) if (!b.y0) enter(b, b.x - b.w / 2 - 1, b.x + b.w / 2 + 1, b.z - b.d / 2 - 1, b.z + b.d / 2 + 1);
for (const c of discs) enter(c, c.x - c.r - 1, c.x + c.r + 1, c.z - c.r - 1, c.z + c.r + 1);
export function push(x, z, r) {
  let hit = false;
  for (const o of grid.get(cellOf(x, z)) || []) {
    if (o.gone) continue; if (o.r !== undefined) { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || .01, m = o.r + r; if (d < m) { x = o.x + dx / d * m; z = o.z + dz / d * m; hit = true; } }
    else { const dx = x - o.x, dz = z - o.z, ex = o.w / 2 + r - Math.abs(dx), ez = o.d / 2 + r - Math.abs(dz); if (ex > 0 && ez > 0) { if (ex < ez) x += Math.sign(dx || 1) * ex; else z += Math.sign(dz || 1) * ez; hit = true; } }
  }
  return [Math.min(EDGE_X - 1.1, Math.max(-EDGE_X + 1.1, x)), Math.min(EDGE_Z - 1.1, Math.max(-EDGE_Z + 1.1, z)), hit];
}
