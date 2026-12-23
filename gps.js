// Directions: pick a place on the map, get a route along the streets, arrows on the road and the next turn.
import * as THREE from 'three';
import { nodes, links, ground } from './world.js';
export const GPS_INK = '#8a35ff';
const byEnds = new Map(); links.forEach(l => { byEnds.set(l.a + ',' + l.b, l); byEnds.set(l.b + ',' + l.a, l); });

// Closest point on a street, and which street
function onRoad(x, z) { let d = 1e9, r = null; for (const l of links) { const a = nodes[l.a], b = nodes[l.b], L = l.ns ? b.z - a.z : b.x - a.x, t = Math.min(1, Math.max(0, l.ns ? (z - a.z) / L : (x - a.x) / L)), p = { l, x: l.ns ? a.x : a.x + L * t, z: l.ns ? a.z + L * t : a.z }, q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; r = p; } } return r; }

/* Shortest way along the streets. Turning costs a little, so the route stays simple, and setting off backwards costs more.
   Each crossing has two states: reached along an avenue or along a street. */
export function findRoute(from, to, hx = 0, hz = 0) {
  const p = onRoad(from.x, from.z), q = onRoad(to.x, to.z), end = { x: to.x, z: to.z }, start = { x: p.x, z: p.z }, last = { x: q.x, z: q.z };
  const back = (x, z) => { const l = Math.hypot(x - p.x, z - p.z); return l > 1 && ((x - p.x) * hx + (z - p.z) * hz) / l < -.4 ? 70 : 0; };
  if (p.l === q.l) return [start, last, end];
  const N = nodes.length * 2, cost = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  for (const n of [p.l.a, p.l.b]) cost[n * 2 + (p.l.ns ? 1 : 0)] = Math.hypot(nodes[n].x - p.x, nodes[n].z - p.z) + back(nodes[n].x, nodes[n].z);
  let best = Infinity, goal = -1;
  for (;;) {
    let i = -1; for (let k = 0; k < N; k++) if (!done[k] && cost[k] < best && (i < 0 || cost[k] < cost[i])) i = k; if (i < 0) break; done[i] = 1; const n = i >> 1, ns = i & 1;
    if (n === q.l.a || n === q.l.b) { const c = cost[i] + Math.hypot(nodes[n].x - q.x, nodes[n].z - q.z) + (ns !== +q.l.ns ? 14 : 0); if (c < best) { best = c; goal = i; } }
    for (const m of nodes[n].out) { const l = byEnds.get(n + ',' + m), j = m * 2 + +l.ns, c = cost[i] + Math.hypot(nodes[m].x - nodes[n].x, nodes[m].z - nodes[n].z) + (ns !== +l.ns ? 14 : 0); if (c < cost[j]) { cost[j] = c; prev[j] = i; } }
  }
  const mid = []; for (let i = goal; i >= 0; i = prev[i]) mid.unshift({ x: nodes[i >> 1].x, z: nodes[i >> 1].z }); return [start, ...mid, last, end];
}

export function makeGps(scene) {
  const S = { to: null, pts: [], left: 0, turn: null }; let sum = [], at = 0, far = 0, goal = { x: 0, z: 0 };
  // Arrows lying on the road, and a tall light over the place itself
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 2.9, 1.5, 0, -.3, 1.5, 0, -2.9, 0, 0, .3, -1.5, 0, -2.9, -1.5, 0, -.3], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  const MAX = 14, GAP = 8.5, arrows = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xa05cff, transparent: true, opacity: .95, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), MAX); arrows.frustumCulled = false; arrows.count = 0; arrows.renderOrder = 3; scene.add(arrows);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 46, 24, 1, true).translate(0, 23, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; void main(){ gl_FragColor = vec4(.60, .30, 1., .55 * pow(1. - h, 1.6)); }' })); beam.visible = false; beam.renderOrder = 4; scene.add(beam);
  const M = new THREE.Matrix4(), place = () => S.to.live ? S.to.live() : S.to;
  const lay = pts => { S.pts = pts.filter((p, i) => !i || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > .5); sum = [0]; for (let i = 1; i < S.pts.length; i++) sum[i] = sum[i - 1] + Math.hypot(S.pts[i].x - S.pts[i - 1].x, S.pts[i].z - S.pts[i - 1].z); at = far = 0; };
  const point = s => { let i = 1; while (i < sum.length - 1 && sum[i] < s) i++; const a = S.pts[i - 1], b = S.pts[i], t = Math.min(1, Math.max(0, (s - sum[i - 1]) / (sum[i] - sum[i - 1]))); return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]; };
  return Object.assign(S, {
    set(to, me, hx, hz) { S.to = to; const p = place(); goal = { x: p.x, z: p.z }; lay(findRoute(me, goal, hx, hz)); S.update(me, hx, hz, false); },
    clear() { S.to = null; S.pts = []; arrows.count = 0; beam.visible = false; S.turn = null; },
    // The rest of the route, from where you are
    rest() { if (!S.to || S.pts.length < 2) return []; const [x, z] = point(at), i = sum.findIndex(s => s > at); return [{ x, z }, ...S.pts.slice(i < 0 ? S.pts.length - 1 : i)]; },
    // me, and the way you face. Returns true on arrival
    update(me, hx, hz, foot) {
      if (!S.to) return false; const t = place(); if (!t) { S.clear(); return false; }
      const near = Math.hypot(t.x - me.x, t.z - me.z); if (near < (foot ? S.to.r ?? 6 : 17)) { S.clear(); return true; }
      if (Math.hypot(t.x - goal.x, t.z - goal.z) > 12) { goal = { x: t.x, z: t.z }; lay(findRoute(me, goal, hx, hz)); }
      let off = follow(me); if (off > 24 || at < far - 14) { lay(findRoute(me, goal, hx, hz)); off = follow(me); } far = Math.max(far, at);
      S.left = Math.max(near, sum[sum.length - 1] - at);
      // next turn
      S.turn = { way: 'on', in: S.left }; let i = Math.max(1, sum.findIndex(s => s > at + 1)); const dir = k => { const a = S.pts[k - 1], b = S.pts[k], l = sum[k] - sum[k - 1]; return [(b.x - a.x) / l, (b.z - a.z) / l]; };
      if (S.pts.length > 1) { let [ax, az] = dir(i); if (ax * hx + az * hz < -.6 && sum[i] - at > 8) S.turn = { way: 'back', in: 0 }; else if (Math.abs(ax * hz - az * hx) > .75 && sum[i] - at > 8) S.turn = { way: hx * az - hz * ax < 0 ? 'left' : 'right', in: 0 }; else for (; i < S.pts.length - 2; i++) { const [bx, bz] = dir(i + 1), c = ax * bz - az * bx; if (Math.abs(c) > .5) { S.turn = { way: c < 0 ? 'left' : 'right', in: sum[i] - at }; break; } [ax, az] = [bx, bz]; } }
      // arrows keep their place on the road because they are counted from the far end
      const L = sum[sum.length - 1]; let n = 0; for (let s = L - Math.floor((L - at - 5) / GAP) * GAP; s < L - 1 && n < MAX; s += GAP) { if (s < at + 5) continue; const [x, z] = point(s), [bx, bz] = point(Math.max(0, s - 2.5)), [fx, fz] = point(Math.min(L, s + 2.5)); arrows.setMatrixAt(n++, M.makeRotationY(Math.atan2(fx - bx, fz - bz)).setPosition(x, ground(x, z) + .07, z)); } arrows.count = n; arrows.instanceMatrix.needsUpdate = true;
      beam.visible = true; beam.position.set(goal.x, ground(goal.x, goal.z), goal.z); return false;
    },
  });
  // Move along the route; returns how far off it you are
  function follow(me) { let d = 1e9, best = at; for (let i = 1; i < S.pts.length; i++) { const a = S.pts[i - 1], b = S.pts[i], l = sum[i] - sum[i - 1], t = Math.min(l, Math.max(0, ((me.x - a.x) * (b.x - a.x) + (me.z - a.z) * (b.z - a.z)) / l)), q = Math.hypot(a.x + (b.x - a.x) * t / l - me.x, a.z + (b.z - a.z) * t / l - me.z); if (q < d - .01) { d = q; best = sum[i - 1] + t; } } at = best; return d; }
}
