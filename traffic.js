// Civilian traffic: smart cars in every colour, and smart taxis. One car length apart, right side of the road,
// and each junction is booked before entering, so they don't run into each other.
import * as THREE from 'three';
import { nodes, links, light } from './world.js';
import { DT, AXLE, TRACK, WHEEL_R, steady } from './physics.js';
import { tintedMesh } from './kit.js';
import { SKIN, HAIR, pick, palette, drawDriver } from './figures.js';

const HW = .78, HL = 1.47, LANE = 4.6, CAB = 0xf5b50c;
const COL = [0xf4f4f1, 0x17181b, 0xc21f1a, 0x1f4fa8, 0x9fa4a8, 0x2f7d4f, 0xe86a1c, 0x6b2f8a, 0x4fb4d8, 0xe8d44a, 0xd9688f, 0x5a3a28, 0x0f5c63];

// Police patrols drive along with the traffic, all over the city, until something happens. The last `beat` cars are theirs.
export function makeTraffic(scene, kit, figs, phys, near, buildCop, N = 26, beat = 4) {
  const { R, world } = phys, cars = [], inside = nodes.map(() => new Set());
  for (let i = 0; i < N + beat; i++) {
    const patrol = i >= N, taxi = !patrol && i % 3 === 0, body = world.createRigidBody(R.RigidBodyDesc.dynamic().setLinearDamping(.15).setAngularDamping(1).setCanSleep(false).setAdditionalMassProperties(860, { x: 0, y: .22, z: 0 }, { x: 760, y: 820, z: 520 }, { x: 0, y: 0, z: 0, w: 1 }));
    const cols = [[.78, .38, 1.4, .72, 0], [.62, .3, .85, 1.3, -.25]].map(([x, y, z, cy, cz]) => world.createCollider(R.ColliderDesc.roundCuboid(x - .1, y - .1, z - .1, .1).setTranslation(0, cy, cz).setDensity(0).setFriction(.3).setRestitution(.12), body));
    const feet = []; for (const x of [-1, 1]) for (const z of [-1, 1]) feet.push(world.createCollider(R.ColliderDesc.ball(WHEEL_R).setTranslation(x * .62, WHEEL_R, z * AXLE).setDensity(0).setFriction(.6).setCollisionGroups(0x00100001), body));
    body.setEnabled(false);
    const model = patrol ? buildCop() : null; if (model) model.group.visible = false;
    cars.push({ i, taxi, patrol, model, body, cols, feet, tint: new THREE.Color(taxi ? CAB : COL[(i * 5 + (i >> 2)) % COL.length]), kind: patrol ? 'cop' : figs.kinds[(i * 7 + 2) % figs.kinds.length], pal: null, v: 0, yaw: 0, w: 0, spin: 0, spin0: 0, state: 'off', path: [], hp: 100, p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion() });
  }
  // While driving normally, traffic never shoves other traffic; a wreck is solid to everyone.
  const solid = (c, wreck) => { c.feet.forEach(k => k.setCollisionGroups(wreck ? 0x00100021 : 0x00100001)); c.cols.forEach(k => k.setCollisionGroups(wreck ? 0x0010ffff : 0x0010ffef)); };
  const read = c => { const p = c.body.translation(), q = c.body.rotation(); c.p1.set(p.x, p.y, p.z); c.q1.set(q.x, q.y, q.z, q.w); };
  const leave = c => { for (const s of inside) s.delete(c); };

  /* Path = lane points, a stop point, a curve through the junction, then the next lane */
  function lane(c, a, b, from) { const A = nodes[a], B = nodes[b], L = Math.hypot(B.x - A.x, B.z - A.z), tx = (B.x - A.x) / L, tz = (B.z - A.z) / L, P = t => ({ x: A.x + tx * t - tz * LANE, z: A.z + tz * t + tx * LANE }); for (let t = from; t < L - 15; t += 6) c.path.push(P(t)); c.path.push(Object.assign(P(L - 10.9), { stop: true, node: b, tx, tz, ns: Math.abs(tz) > .5 })); c.a = a; c.b = b; }
  function next(c) {
    const st = [...c.path].reverse().find(q => q.stop), { tx, tz } = st, q = nodes[c.b], opts = q.out.filter(n => n !== c.a).map(n => { const M = nodes[n], l = Math.hypot(M.x - q.x, M.z - q.z), ux = (M.x - q.x) / l, uz = (M.z - q.z) / l; return { n, ux, uz, right: ux * -tz + uz * tx }; });
    const bag = opts.flatMap(o => Math.abs(o.right) < .5 ? [o, o, o] : o.right > 0 ? [o, o] : [o]), ch = pick(bag); st.kind = Math.abs(ch.right) < .5 ? 'on' : ch.right > 0 ? 'right' : 'left';
    const g = st.kind === 'right' ? 7.1 : 8.4, p = { x: q.x - tx * g - tz * LANE, z: q.z - tz * g + tx * LANE }, s = { x: q.x + ch.ux * g - ch.uz * LANE, z: q.z + ch.uz * g + ch.ux * LANE }, d = Math.hypot(s.x - p.x, s.z - p.z) * (st.kind === 'on' ? .33 : .39), n = st.kind === 'left' ? 9 : 6; st.exit = s;
    for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t, c1 = { x: p.x + tx * d, z: p.z + tz * d }, c2 = { x: s.x - ch.ux * d, z: s.z - ch.uz * d }; c.path.push({ x: u ** 3 * p.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * s.x, z: u ** 3 * p.z + 3 * u * u * t * c1.z + 3 * u * t * t * c2.z + t ** 3 * s.z, turn: st.kind !== 'on', done: k === n ? c.b : undefined }); }
    lane(c, c.b, ch.n, 13);
  }
  function placeAt(c, a, b, t) {
    leave(c); c.path = []; lane(c, a, b, t); const s = c.path[0], e = c.path.at(-1), yaw = Math.atan2(e.tx, e.tz); if (c.path.length > 1) c.path.shift(); Object.assign(c, { yaw, v: 5, vt: 5, w: 0, book: null, state: 'drive', wreck: 0, dead: false, burn: 0, hp: 100, driver: true, slump: false, flee: 0, wait: 0, honk: 0, still: 0, pal: c.patrol ? palette(pick(SKIN), pick(HAIR), 0x5f82b4, 0x141b2e) : palette(pick(SKIN), pick(HAIR), pick(COL), 0x26303c) }); solid(c, false);
    c.body.setEnabled(true); c.body.setTranslation({ x: s.x, y: .02, z: s.z }, true); c.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); c.body.setLinvel({ x: 0, y: 0, z: 0 }, true); c.body.setAngvel({ x: 0, y: 0, z: 0 }, true); read(c); c.p0.copy(c.p1); c.q0.copy(c.q1); c.cx = c.cz = undefined;
  }
  function respawn(c, me, look, near_) {
    for (let k = 0; k < 40; k++) { const l = pick(links), f = Math.random() < .5, a = f ? l.b : l.a, b = f ? l.a : l.b, A = nodes[a], B = nodes[b], L = Math.hypot(B.x - A.x, B.z - A.z), t = 13 + Math.random() * (L - 32), tx = (B.x - A.x) / L, tz = (B.z - A.z) / L, x = A.x + tx * t - tz * LANE, z = A.z + tz * t + tx * LANE, d = Math.hypot(x - me.x, z - me.z);
      if (d > 210 || d < near_ && !(d > 40 && look && ((x - me.x) * look.x + (z - me.z) * look.z) / d < -.2)) continue; if (cars.some(o => o !== c && o.state !== 'off' && Math.hypot(o.p1.x - x, o.p1.z - z) < (c.patrol && o.patrol ? 70 : 11))) continue; placeAt(c, a, b, t); return; }
  }
  const S = { cars, limit: N, close: 27, blockers: [], horn: null, time: 0, onBoom: null }; let think = 0;

  // May this car enter the junction now?
  function clear(c, st) {
    if (c.flee > 0) return true; if (light(st.ns, S.time) !== 'green') return false;
    for (const o of inside[st.node]) { if (o === c) continue; const k = o.book; if (!k) continue; const dot = k.tx * st.tx + k.tz * st.tz; if (dot > .5) continue; if (dot < -.5 && k.kind !== 'left' && st.kind !== 'left') continue; return false; }
    if (st.kind === 'left' && c.wait < 7) for (const o of cars) { if (o === c || o.state !== 'drive') continue; const q = o.path.find(q => q.stop); if (!q || q.node !== st.node || q.tx * st.tx + q.tz * st.tz > -.5 || q.kind === 'left') continue; const d = Math.hypot(q.x - o.p1.x, q.z - o.p1.z); if (d < 5 + o.v * 2.4 && (o.v > 1 || d < 4)) return false; }
    for (const o of cars) if (o !== c && o.state !== 'off' && o.v < 2.5 && Math.hypot(o.p1.x - st.exit.x, o.p1.z - st.exit.z) < 5) return false; // don't block the box
    return true;
  }
  function plan(c) {
    const p = c.p1, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), i = c.path.findIndex(q => q.stop && !q.go), st = c.path[i]; let vt = c.flee > 0 ? 16 : c.path.slice(0, 4).some(q => q.turn) ? 4.2 : 11, who = null;
    if (st && i < 5) { const d = (st.x - p.x) * fx + (st.z - p.z) * fz - HL; if (d < 3 + c.v * c.v / 7 + c.v * .4) { if (st.kind && clear(c, st)) { st.go = true; c.book = st; inside[st.node].add(c); } else vt = Math.min(vt, Math.sqrt(2 * 3.6 * Math.max(0, d - .2))); } }
    const see = (x, z, r, o, ov = 0) => { const dx = x - p.x, dz = z - p.z, f = dx * fx + dz * fz, s = dx * fz - dz * fx; if (f < .4 || f > HL + 5 + c.v * 1.7 || Math.abs(s) > HW + r + .2) return; const gap = f - HL - r, v = Math.sqrt(ov * ov + 2 * 4.2 * Math.max(0, gap - 1.5)); const w = gap < 1.5 ? Math.min(v, ov * .9) : v; if (w < vt) { vt = w; who = o; } };
    for (const o of cars) if (o !== c && o.state !== 'off' && Math.abs(o.p1.x - p.x) < 34 && Math.abs(o.p1.z - p.z) < 34) { const ox = Math.sin(o.yaw), oz = Math.cos(o.yaw), al = o.state === 'drive' ? Math.max(0, ox * fx + oz * fz) * o.v : 0; see(o.p1.x, o.p1.z, .7, o, al); see(o.p1.x + ox * .85, o.p1.z + oz * .85, .7, o, al); see(o.p1.x - ox * .85, o.p1.z - oz * .85, .7, o, al); }
    for (const b of S.blockers) see(b.x, b.z, b.r, b);
    c.vt = vt < .3 ? 0 : vt; const green = !st || light(st.ns, S.time) === 'green'; c.braking = c.vt < c.v - .4 || c.v < .3;
    if (c.v < .5 && green) c.wait += .1; else if (c.v > 2) c.wait = 0; if (c.v < .5 && who?.me && c.wait > 1.8 && c.honk <= 0) { c.honk = 3 + Math.random() * 4; S.horn = p; }
    c.still = c.v < .5 ? c.still + .1 : 0;
  }
  function step(c) {
    const b = c.body;
    if (c.state === 'crash') { c.wreck -= DT; if (b.translation().y < .5) steady(b, 520, .6); const v = b.linvel(), q = b.rotation(), up = 1 - 2 * (q.x * q.x + q.z * q.z); c.yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); c.v = v.x * Math.sin(c.yaw) + v.z * Math.cos(c.yaw); c.spin0 = c.spin; c.spin += c.v / WHEEL_R * DT; if (up > .8) { const s = v.x * Math.cos(c.yaw) - v.z * Math.sin(c.yaw), k = Math.min(1, DT * 5); b.setLinvel({ x: v.x - Math.cos(c.yaw) * s * k - v.x * DT * .9, y: v.y, z: v.z + Math.sin(c.yaw) * s * k - v.z * DT * .9 }, true); } if (c.wreck <= 0 && up > .9 && Math.abs(c.v) < 1 && !c.dead && c.driver) resume(c); return; }
    let guard = 0; while (c.path.filter(q => q.stop).length < 2 && guard++ < 4) next(c);
    const p = b.translation(), q4 = b.rotation(); c.yaw = Math.atan2(2 * (q4.x * q4.z + q4.w * q4.y), 1 - 2 * (q4.x * q4.x + q4.y * q4.y)); const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    while (c.path.length > 2) { const q = c.path[0], f = (q.x - p.x) * fx + (q.z - p.z) * fz; if (f > .6 || q.stop && !q.go) break; c.path.shift(); if (q.done !== undefined) { inside[q.done].delete(c); if (c.book?.node === q.done) c.book = null; } }
    const look = c.path[0].turn ? 1.7 + c.v * .15 : 2.4 + c.v * .32; let q = c.path[0]; for (const w of c.path) { q = w; if (Math.hypot(w.x - p.x, w.z - p.z) > look) break; }
    let e = Math.atan2(q.x - p.x, q.z - p.z) - c.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); const lim = c.v * .55; c.w += (Math.max(-lim, Math.min(lim, e * (1.1 + c.v * .42))) - c.w) * Math.min(1, DT * 12);
    c.v = Math.max(0, c.v + Math.max(-9.5 * DT, Math.min((c.flee > 0 ? 6 : 2.8) * DT, c.vt - c.v))); const v = b.linvel(), a = b.angvel(); c.cx = fx * c.v; c.cz = fz * c.v; b.setLinvel({ x: c.cx, y: Math.min(v.y, 1), z: c.cz }, true); b.setAngvel({ x: a.x * .9, y: c.w, z: a.z * .9 }, true); c.spin0 = c.spin; c.spin += c.v / WHEEL_R * DT;
  }
  function resume(c) {
    const p = c.p1, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); let best = null, bd = 1e9; for (const l of links) for (const f of [0, 1]) { const a = f ? l.b : l.a, b = f ? l.a : l.b, A = nodes[a], B = nodes[b], L = Math.hypot(B.x - A.x, B.z - A.z), tx = (B.x - A.x) / L, tz = (B.z - A.z) / L, t = (p.x - A.x) * tx + (p.z - A.z) * tz; if (t < 4 || t > L - 12) continue; const d = Math.abs((p.x - A.x) * -tz + (p.z - A.z) * tx - LANE) + (1 - (fx * tx + fz * tz)) * 14; if (d < bd) { bd = d; best = { a, b, t, L }; } }
    if (!best) { c.wreck = 2; return; } leave(c); c.book = null; c.path = []; lane(c, best.a, best.b, Math.max(11, best.t + 6)); c.state = 'drive'; c.v = 0; c.vt = 0; c.wait = 0; solid(c, false);
  }
  phys.before.push(() => { S.time += DT; if ((think += DT) > .1) { think = 0; for (const c of cars) if (c.state === 'drive') plan(c); } for (const c of cars) if (c.state !== 'off') step(c); });

  /* Drawing: full parts up close, lighter single meshes further off */
  const MAX = 9, parts = near.parts.map(({ geo, mat, cast, paint, wheel }) => { const m = new THREE.InstancedMesh(geo, mat, wheel ? MAX * 4 : MAX); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; if (/window|light|glass/.test(geo.name)) m.renderOrder = 8; if (paint) m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(m); return { m, paint, wheel }; });
  const mk = (n, k) => { const m = tintedMesh(kit, n, k); scene.add(m); return m; }, mid = mk('smart1', N), far = mk('smart2', N), w1 = mk('swheel1', N * 4), w2 = mk('swheel2', N * 4), sign = mk('taxikit', N); far.castShadow = w1.castShadow = w2.castShadow = false;
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), WW = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), E = new THREE.Euler(), wp = new THREE.Vector3(), wq = new THREE.Quaternion(), burnt = new THREE.Color(.03, .028, .026), iq = new THREE.Quaternion(), lo = new THREE.Vector3(), ld = new THREE.Vector3(), t3 = new THREE.Vector3();
  return Object.assign(S, {
    crash(c, t = 4) { if (c.state === 'off') return; if (c.state === 'drive') { c.state = 'crash'; leave(c); c.book = null; solid(c, true); } c.wreck = Math.max(c.wreck || 0, t); },
    // Bullets: glass lets you hit the driver, metal wears the car down
    shoot(c, o, d, dmg) {
      iq.copy(c.q1).invert(); lo.copy(o).sub(c.p1).applyQuaternion(iq); ld.copy(d).applyQuaternion(iq); if (c.driver) for (const [y, r] of [[1.24, .17], [.98, .24]]) { t3.set(.36, y, -.12).sub(lo); const t = t3.dot(ld), m = Math.hypot(lo.x + ld.x * t - .36, lo.y + ld.y * t - y, lo.z + ld.z * t + .12); if (m < r && lo.y + ld.y * t > .93) { c.driver = false; c.slump = true; S.crash(c, 9); return 'driver'; } }
      c.hp -= dmg; c.flee = 9; if (c.hp <= 0 && !c.dead && !c.burn) { c.burn = 3.2; if (c.driver) c.flee = 0; S.crash(c, 9); } return 'body';
    },
    // You took this one: it leaves the traffic
    take(c) { leave(c); c.book = null; c.state = 'off'; c.body.setEnabled(false); },
    wreckIt(c) { c.dead = true; c.driver = false; c.burn = 0; c.hp = 0; S.crash(c, 9); },
    capture() { for (const c of cars) { if (c.state === 'off') continue; c.p0.copy(c.p1); c.q0.copy(c.q1); read(c); if (c.state === 'drive' && c.cx !== undefined) { const v = c.body.linvel(); if (Math.hypot(v.x - c.cx, v.z - c.cz) > 1.8) S.crash(c, 3); } } },
    update(dt, me, look, fx) { for (const c of cars) { if (c.state !== 'off') { c.honk -= dt; c.flee = c.patrol ? 0 : c.flee - dt; if (c.hp < 50 && Math.random() < dt * (c.burn || c.dead ? 26 : 9)) { t3.set((Math.random() - .5) * .7, .95, 1.1).applyQuaternion(c.q1).add(c.p1); if (c.burn || c.dead && c.wreck > -6) fx.puff(t3.x, t3.y, t3.z, 0, 1.6 + Math.random(), 0, .5 + Math.random() * .4, .45, [1, .5, .1], 1.2, 0, .8); fx.puff(t3.x, t3.y + .3, t3.z, (Math.random() - .5) * .5, 1.7, (Math.random() - .5) * .5, .6, 1.6, c.burn || c.dead ? [.06, .06, .06] : [.45, .45, .46], .5); } if (c.burn > 0 && (c.burn -= dt) <= 0) { S.wreckIt(c); S.onBoom?.(c); } }
      const d = Math.hypot(c.p1.x - me.x, c.p1.z - me.z), behind = look && ((c.p1.x - me.x) * look.x + (c.p1.z - me.z) * look.z) / (d || 1) < -.1; if (c.i >= S.limit && !c.patrol) { if (c.state !== 'off' && (d > 40 || behind)) { leave(c); c.book = null; c.state = 'off'; c.body.setEnabled(false); } } else if (c.state === 'off') respawn(c, me, look, S.time < .5 ? 20 : 95); else if (d > 225 || c.p1.y < -3 || (c.state === 'crash' && c.wreck < -12 || c.still > 40) && (d > 85 || behind && d > 28)) { leave(c); c.book = null; c.state = 'off'; c.body.setEnabled(false); } } },
    hitboxes() { return cars.filter(c => c.state !== 'off').map(c => ({ pos: c.p1, vel: c.body.linvel(), f: { x: Math.sin(c.yaw), z: Math.cos(c.yaw) }, hw: HW, hl: HL, car: c })); },
    draw(a, eye, dir) {
      let n0 = 0, n1 = 0, n2 = 0, a1 = 0, a2 = 0, s = 0; const seen = []; for (const c of cars) { if (c.model) c.model.group.visible = false; if (c.state === 'off') continue; const x = c.p1.x - eye.x, z = c.p1.z - eye.z, d = Math.hypot(x, z); if (d > 290 || d > 20 && x * dir.x + z * dir.z < d * .12) continue; seen.push([d, c]); } seen.sort((p, q) => p[0] - q[0]);
      for (const [d, c] of seen) {
        M.compose(P.lerpVectors(c.p0, c.p1, a), Q.slerpQuaternions(c.q0, c.q1, a), one); P.y += .02; M.elements[13] += .02; const tint = c.dead ? burnt : c.tint, sp = c.spin0 + (c.spin - c.spin0) * a, full = d < S.close && n0 < MAX && !c.model, wheel = (k, x, z) => WW.multiplyMatrices(M, W.compose(wp.set(x * TRACK, WHEEL_R, z * AXLE), wq.setFromEuler(E.set(x > 0 ? sp : -sp, (x > 0 ? 0 : Math.PI) + (z > 0 ? THREE.MathUtils.clamp(c.w * 2 / Math.max(1.5, c.v), -.5, .5) : 0), 0, 'YXZ')), one)), WH = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
        if (c.model) { const g = c.model.group; g.visible = true; g.position.copy(P); g.quaternion.copy(Q); g.updateMatrix(); c.model.wheels.forEach((w, i) => { w.hub.rotation.y = i < 2 ? THREE.MathUtils.clamp(c.w * 2 / Math.max(1.5, c.v), -.5, .5) : 0; w.spin.rotation.x = sp; }); c.model.flash(0, false, 0); if (d < 60 && !c.dead) for (const side of [false, true]) if (side || c.driver || c.slump) drawDriver(figs, 'cop', M, c.pal, side ? 0 : c.w * .25, d > 9, !side && c.slump, side); continue; }
        if (full) { for (const q of parts) if (q.wheel) WH.forEach(([x, z], k) => q.m.setMatrixAt(n0 * 4 + k, wheel(k, x, z))); else { q.m.setMatrixAt(n0, M); if (q.paint) q.m.setColorAt(n0, tint); } n0++; }
        else if (d < S.close * 2.8) { mid.setMatrixAt(n1, M); mid.tint.setXYZ(n1++, tint.r, tint.g, tint.b); for (const [x, z] of WH) w1.setMatrixAt(a1++, wheel(0, x, z)); } else { far.setMatrixAt(n2, M); far.tint.setXYZ(n2++, tint.r, tint.g, tint.b); if (d < 170) for (const [x, z] of WH) w2.setMatrixAt(a2++, wheel(0, x, z)); }
        if (c.taxi && d < 150 && !c.dead) sign.setMatrixAt(s++, M); if (full && (c.driver || c.slump) && !c.dead) drawDriver(figs, c.kind, M, c.pal, c.w * .25, d > 8, c.slump);
      }
      for (const q of parts) { q.m.count = q.wheel ? n0 * 4 : n0; q.m.visible = n0 > 0; q.m.instanceMatrix.needsUpdate = true; if (q.paint && q.m.instanceColor) q.m.instanceColor.needsUpdate = true; } for (const [m, n] of [[mid, n1], [far, n2], [w1, a1], [w2, a2], [sign, s]]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.tint.needsUpdate = true; }
    },
  });
}
