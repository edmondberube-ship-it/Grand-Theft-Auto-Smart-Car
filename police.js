// Wanted level, police cars and officers. Cars follow the streets to where you were last seen; officers get out to chase you on foot.
import * as THREE from 'three';
import { roads, ground, push, viaDoor } from './world.js';
import { DT, AXLE as AX, TRACK as TR, WHEEL_R as WR, steady } from './physics.js';
import { SKIN, HAIR, pick, palette, drawDriver } from './figures.js';

const REST = .25, SAG = .075, MAX = 8;
const WANT = [0, 1, 2, 3, 5, 7], LOSE = [0, 14, 24, 38, 52, 70], REST_ = [0, 20, 17, 13, 9, 6], // seconds out of sight before they give up, and before a beaten car is replaced
  CREW_HP = 55, CAR_HP = 130; // cars after you at each star level, two officers in each
export const LONG = 300;
export const STARS_AT = [4, 9, 17, 30, 50]; // crime points for each star: one accident is never enough

/* Road map: every road sample is a node; crossings join roads together */
const nodes = roads.flatMap((r, ri) => r.pts.map((p, i) => ({ x: p.x, z: p.z, tx: p.tx, tz: p.tz, r: ri, i, n: [], shift: 0, d: 0 })));
{ let o = 0; for (const r of roads) { const n = r.pts.length; for (let i = 0; i < n; i++) { if (i + 1 < n || r.closed) { const a = o + i, b = o + (i + 1) % n; nodes[a].n.push(b); nodes[b].n.push(a); } } o += n; }
  nodes.forEach((a, i) => nodes.forEach((b, j) => { if (a.r < b.r && Math.hypot(a.x - b.x, a.z - b.z) < 4) { a.n.push(j); b.n.push(i); } })); }
const nearest = (x, z) => { let d = 1e9, b = 0; nodes.forEach((n, i) => { const q = (n.x - x) ** 2 + (n.z - z) ** 2; if (q < d) { d = q; b = i; } }); return b; };
const flood = from => { for (const n of nodes) n.d = 1e9; nodes[from].d = 0; const q = [from]; for (let h = 0; h < q.length; h++) for (const j of nodes[q[h]].n) if (nodes[j].d > 1e8) { nodes[j].d = nodes[q[h]].d + 1; q.push(j); } };

export function makePolice(buildCar, figs, phys, people, fx, who, traffic) { // who() says where you are: {pos, vel, f, foot}
  const { R, world } = phys, officers = people.list.filter(p => p.role === 'cop');
  const cops = Array.from({ length: MAX }, () => {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, -60, 0).setCanSleep(false).setCcdEnabled(true).setLinearDamping(.02).setAngularDamping(.8).setAdditionalMassProperties(900, { x: 0, y: .2, z: .05 }, { x: 760, y: 820, z: 520 }, { x: 0, y: 0, z: 0, w: 1 }));
    for (const [hx, hy, hz, y, z] of [[.78, .38, 1.4, .72, 0], [.62, .3, .85, 1.3, -.25]]) world.createCollider(R.ColliderDesc.roundCuboid(hx - .1, hy - .1, hz - .1, .1).setTranslation(0, y, z).setDensity(0).setFriction(.25).setRestitution(.2).setCollisionGroups(0x0004ffff), body);
    const v = world.createVehicleController(body);
    [[TR, AX], [-TR, AX], [TR, -AX], [-TR, -AX]].forEach(([x, z], i) => { v.addWheel({ x, y: WR + REST - SAG, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, WR); v.setWheelSuspensionStiffness(i, 38); v.setWheelSuspensionCompression(i, 4.2); v.setWheelSuspensionRelaxation(i, 5.6); v.setWheelMaxSuspensionTravel(i, .2); v.setWheelMaxSuspensionForce(i, 40000); v.setWheelFrictionSlip(i, 2.1); v.setWheelSideFrictionStiffness(i, 1); });
    body.setEnabled(false); const model = buildCar(); model.group.visible = false;
    return { body, v, model, crew: [], hp: CAR_HP, burn: 0, on: false, steer: 0, spin: 0, spin0: 0, stuck: 0, back: 0, jams: 0, wait: 0, aim: { x: 0, z: 0 }, dist: 999, sees: false, close: false, p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion() };
  });
  const S = { cops, limit: MAX, chase: 0, spot: { x: 0, z: 0 }, stars: 0, robbery: false, wait: 6, heat: 0, calm: 0, hurtYou: null, seenAgo: 0, met: false, bust: 0, event: null, nearest: 999 };
  let last = { x: 0, z: 0 }, think = 0, clock = 0; const iq = new THREE.Quaternion(), lo = new THREE.Vector3(), ld = new THREE.Vector3(), t3 = new THREE.Vector3();
  const fwd = b => { const q = b.rotation(); return { x: 2 * (q.x * q.z + q.w * q.y), y: 2 * (q.y * q.z - q.w * q.x), z: 1 - 2 * (q.x * q.x + q.y * q.y) }; };
  const upY = b => { const q = b.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); };
  const read = c => { const p = c.body.translation(), q = c.body.rotation(); c.p1.set(p.x, p.y, p.z); c.q1.set(q.x, q.y, q.z, q.w); };
  const uniform = () => palette(pick(SKIN), pick(HAIR), 0x5f82b4, 0x141b2e), aboard = c => c.crew.filter(m => m.hp > 0 && !m.o), alive = c => c.crew.filter(m => m.hp > 0), outside = c => c.crew.some(m => m.o);
  const off = c => { c.on = false; for (const m of c.crew) if (m.o) { m.o.car = m.o.mate = null; if (m.o.state === 'walk') m.o.state = 'off'; m.o = null; } c.body.setEnabled(false); c.model.group.visible = false; };

  function send(c) { // appear on a road out of view, already pointing at you
    const { pos: p, f } = who(), good = [];
    nodes.forEach((n, i) => { const dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); if (d < (S.robbery ? 40 : 55) || d > (S.robbery ? 85 : 120)) return; if ((dx * f.x + dz * f.z) / d > .35 && d < 95) return; if (cops.some(o => o.on && Math.hypot(o.p1.x - n.x, o.p1.z - n.z) < 12)) return; good.push(i); });
    if (!good.length) return; const n = nodes[good[Math.floor(Math.random() * good.length)]], t = nodes[n.n.reduce((a, b) => nodes[b].d < nodes[a].d ? b : a)], y = Math.atan2(t.x - n.x, t.z - n.z);
    c.body.setEnabled(true); c.body.setTranslation({ x: n.x, y: ground(n.x, n.z) + .15, z: n.z }, true); c.body.setRotation({ x: 0, y: Math.sin(y / 2), z: 0, w: Math.cos(y / 2) }, true); c.body.setLinvel({ x: Math.sin(y) * 12, y: 0, z: Math.cos(y) * 12 }, true); c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(c, { on: true, dead: false, wreck: 0, left: 0, hp: CAR_HP, burn: 0, crew: [0, 1].map(() => ({ hp: CREW_HP, pal: uniform(), o: null, slump: false })), steer: 0, stuck: 0, back: 0, jams: 0, aim: { x: t.x, z: t.z }, sees: false, dist: 99 }); c.model.group.visible = true; read(c); c.p0.copy(c.p1); c.q0.copy(c.q1);
  }
  // A patrol car goes after you: it leaves the traffic exactly where it is
  function adopt(t) {
    const c = cops.find(c => !c.on); if (!c || !t.patrol || t.dead || t.state === 'off') return null; const p = t.body.translation(), q = t.body.rotation(), v = t.body.linvel(), hp = Math.min(CAR_HP, CAR_HP * t.hp / 100); traffic.take(t);
    c.body.setEnabled(true); c.body.setTranslation({ x: p.x, y: p.y + .06, z: p.z }, true); c.body.setRotation(q, true); c.body.setLinvel(v, true); c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(c, { on: true, dead: false, wreck: 0, left: 0, hp, burn: 0, crew: [t.pal, uniform()].map(pal => ({ hp: CREW_HP, pal, o: null, slump: false })), steer: 0, stuck: 0, back: 0, jams: 0, aim: { x: p.x + Math.sin(t.yaw) * 9, z: p.z + Math.cos(t.yaw) * 9 }, sees: false, dist: 99 }); c.model.group.visible = true; read(c); c.p0.copy(c.p1); c.q0.copy(c.q1); think = 0; return c;
  }
  const patrols = () => traffic.cars.filter(t => t.patrol && t.state !== 'off' && !t.dead);
  // Is a patrol car looking at you right now?
  function watched() { const { pos: p } = who(); return patrols().some(t => { const dx = p.x - t.p1.x, dy = p.y + .9 - t.p1.y - 1.3, dz = p.z - t.p1.z, l = Math.hypot(dx, dy, dz) || 1; return l < 55 && !world.castRay(new R.Ray({ x: t.p1.x, y: t.p1.y + 1.3, z: t.p1.z }, { x: dx / l, y: dy / l, z: dz / l }), l, true, R.QueryFilterFlags.ONLY_FIXED); }); }
  function plan() {
    const { pos: p, vel: v, foot } = who(); let seen = false; S.nearest = 999;
    for (const c of cops) if (c.on) {
      const q = c.body.translation(), dx = p.x - q.x, dz = p.z - q.z, dy = p.y - q.y + (foot ? -.3 : 0), d = Math.hypot(dx, dz) || 1; c.dist = d; S.nearest = Math.min(S.nearest, d);
      const l = Math.hypot(dx, dy, dz) || 1; c.sees = d < (S.robbery ? 95 : 60) && alive(c).length > 0 && !c.dead && !world.castRay(new R.Ray({ x: q.x, y: q.y + 1.3, z: q.z }, { x: dx / l, y: dy / l, z: dz / l }), l, true, R.QueryFilterFlags.ONLY_FIXED); if (c.sees || d < 14 && alive(c).length) seen = true;
    }
    for (const o of officers) if (o.state === 'walk') { const d = Math.hypot(p.x - o.x, p.z - o.z); if (d < 30) seen = true; }
    if (S.stars && seen) { last = { x: p.x, z: p.z }; S.spot = last; S.look = 0; S.seenAgo = 0; S.met = true; }
    flood(nearest(last.x, last.z));
    cops.forEach((c, k) => {
      if (!c.on) return; const q = c.body.translation();
      if (S.stars && c.sees && c.dist < 32) { const lead = Math.min(.3, c.dist / 60); c.aim = { x: p.x + v.x * lead + (k % 2 ? 1.9 : -1.9), z: p.z + v.z * lead }; return; }
      let i = nearest(q.x, q.z); const sp = Math.hypot(c.body.linvel().x, c.body.linvel().z), look = 3 + Math.round(sp * .11);
      for (let s = 0; s < look; s++) { let b = i; for (const j of nodes[i].n) if (S.stars ? nodes[j].d < nodes[b].d : nodes[j].d > nodes[b].d) b = j; if (b === i) break; i = b; }
      const n = nodes[i], sh = k % 2 ? 1.2 : -1.2; c.aim = { x: n.x - n.tz * sh, z: n.z + n.tx * sh };
    });
  }
  function drive(c) {
    const p = c.body.translation(), vel = c.body.linvel(), f = fwd(c.body), sp = vel.x * f.x + vel.y * f.y + vel.z * f.z, kmh = Math.abs(sp) * 3.6, t_ = who(), mine = Math.hypot(t_.vel.x, t_.vel.z) * 3.6;
    let e = Math.atan2(c.aim.x - p.x, c.aim.z - p.z) - Math.atan2(f.x, f.z); e = Math.atan2(Math.sin(e), Math.cos(e));
    const parked = outside(c) || !(c.crew[0].hp > 0); if (!parked && kmh > 6) for (const o of traffic.cars) { if (o.state === 'off') continue; const ox = o.p1.x - p.x, oz = o.p1.z - p.z, a = ox * f.x + oz * f.z, s = ox * f.z - oz * f.x; if (a > 0 && a < 5 + kmh * .24 && Math.abs(s) < 2) { e += (s > 0 ? -1 : 1) * (.55 - Math.abs(s) * .12) * (1 - a / (8 + kmh * .3)); break; } } // weave round traffic
    let gas = 1, steer = Math.max(-1, Math.min(1, e * 2.4)); if (Math.abs(e) > .5 && kmh > 38) gas = -1;
    const halt = parked || S.stars && (c.dist < 5.4 && mine < 12 || t_.foot && c.dist < 14); if (halt) gas = kmh > 6 ? -1 : 0; // box you in, or park and let the officer out
    if (halt) c.stuck = 0;
    if (c.back > 0) { c.back -= DT; gas = -1; steer = -steer; } else if (gas > 0 && kmh < 5) { c.stuck += DT; if (c.stuck > 1.1) { c.back = 1.2; c.stuck = 0; c.jams++; } } else { c.stuck = 0; if (kmh > 30) c.jams = 0; }
    const lock = .6 / (1 + (kmh / 50) ** 1.5) + .035; c.steer += (steer * lock - c.steer) * Math.min(1, DT * 9);
    const top = 78 + S.stars * 6 + (S.robbery ? 26 : 0); let force = 0, brake = 0; if (gas > 0) force = (S.robbery ? 7600 : 5900) * Math.max(0, 1 - (kmh / top) ** 2); else if (gas < 0) { if (sp > 1.5 && c.back <= 0) brake = 34; else force = -4200 * Math.max(0, 1 - kmh / 35); } else brake = 40;
    for (let i = 0; i < 4; i++) { c.v.setWheelSteering(i, i < 2 ? c.steer : 0); c.v.setWheelEngineForce(i, force / 4); c.v.setWheelBrake(i, brake); }
    c.v.updateVehicle(DT, R.QueryFilterFlags.EXCLUDE_SENSORS, 0xffff0035, k => k.parent()?.handle !== c.body.handle); c.spin0 = c.spin; c.spin += sp / WR * DT;
    c.body.applyImpulse({ x: 0, y: -kmh * 12 * DT, z: 0 }, true); steady(c.body, 520);
    if (p.y < -.6 || upY(c.body) < .25 && kmh < 4 || !parked && c.jams > 3 || S.stars && !parked && S.met && S.seenAgo < 1 && c.dist > 170) { c.wait += DT; if (c.wait > .8) { c.wait = 0; off(c); } } else c.wait = 0;
  }
  phys.before.push(() => {
    if ((think -= DT) <= 0) { think = .15; plan(); }
    for (const c of cops) if (c.on) { if (c.dead) { c.wreck = (c.wreck || 0) + DT; for (let i = 0; i < 4; i++) { c.v.setWheelEngineForce(i, 0); c.v.setWheelBrake(i, 20); } c.v.updateVehicle(DT, R.QueryFilterFlags.EXCLUDE_SENSORS, 0xffff0035, k => k.parent()?.handle !== c.body.handle); if (c.wreck > 14 && c.dist > 45 || c.wreck > 90) off(c); } else drive(c); }
  });
  return Object.assign(S, {
    // points: a knock-down .5, a death 1, shooting someone 1.5, hurting an officer 3
    adopt, patrols, watched,
    crime(n) { S.saw = false; if (!S.stars && n >= 1 && watched()) { n = Math.max(n, STARS_AT[0] - S.heat + .01); S.saw = true; S.gap = 0; } S.heat += n; S.calm = 0; const k = STARS_AT.filter(q => S.heat >= q).length, up = k > S.stars; if (up && !S.stars) S.met = false; S.stars = Math.max(k, S.stars); S.seenAgo = 0; const p = who().pos; last = { x: p.x, z: p.z }; S.spot = last; think = 0; return up; },
    // You took this police car: anyone inside is put out on the street and keeps after you
    take(c) {
      const T = who().pos; for (const m of aboard(c)) { const o = officers.find(o => o.state === 'off'); if (!o) break; const f = fwd(c.body), sd = m === c.crew[0] ? 1.5 : -1.5; Object.assign(o, { state: 'walk', hp: m.hp, pal: m.pal, mate: m, x: c.p1.x + f.z * sd, z: c.p1.z - f.x * sd, shoot: 1.8 + Math.random(), stun: 1.1, back: 0, hiding: 0, pause: 0, flinch: 0 }); [o.x, o.z] = push(o.x, o.z, .3); o.y = ground(o.x, o.z); o.yaw = Math.atan2(T.x - o.x, T.z - o.z); o.rise = undefined; m.o = o; }
      for (const m of c.crew) if (m.o) m.o.car = null; c.crew = []; off(c); S.had = Math.max(0, S.had - 1);
    },
    // A shop alarm: three stars at once, cars from close by, and tips about where you are for the first 40 seconds
    raid() { S.robbery = true; S.hunt = 40; S.tip = 0; S.gap = 0; this.crime(Math.max(1, STARS_AT[2] - S.heat)); S.gap = 0; },
    capture() { for (const c of cops) if (c.on) { c.p0.copy(c.p1); c.q0.copy(c.q1); read(c); } },
    update(dt, real = dt) { // game rules, in game time
      S.chase = S.stars ? S.chase + real : 0; if (S.chase > LONG) { S.chase = 0; S.robbery = false; S.stars = 0; S.heat = 0; S.event = 'gaveup'; S.quit = 0; for (const o of officers) o.aim = false; } // five minutes, and they give up
      clock += dt; const on = cops.filter(c => c.on), active = on.filter(c => !c.dead && alive(c).length);
      for (const c of on) { // empty and burning cars
        if (c.burn > 0 && (c.burn -= dt) <= 0) { c.dead = true; for (const m of c.crew) if (!m.o) m.hp = 0; S.onBoom?.(c); }
        if (c.hp < 60 || c.dead) { if (Math.random() < dt * (c.burn > 0 || c.dead && c.wreck < 9 ? 24 : 8)) { const x = c.p1.x + (Math.random() - .5), z = c.p1.z + (Math.random() - .5); if (c.burn > 0 || c.dead) fx.puff(x, c.p1.y + 1, z, 0, 1.8, 0, .6, .45, [1, .5, .1], 1.2, 0, .8); fx.puff(x, c.p1.y + 1.3, z, 0, 1.7, 0, .6, 1.6, [.12, .12, .12], .5); } }
        if (!c.dead && !alive(c).length) { c.left += dt; if (c.left > 25 && c.dist > 45 || c.left > 90) off(c); }
        else if (c.crew[0].hp <= 0 && c.crew[1].hp > 0 && !c.crew[1].o && !who().foot) { c.swap = (c.swap || 0) + dt; if (c.swap > 3) { c.swap = 0; c.crew.reverse(); } } // the partner takes the wheel
      }
      if (S.had > active.length) S.gap = Math.max(S.gap || 0, Math.min(S.robbery ? 9 : 20, REST_[S.stars])); S.had = active.length; // beaten a car? Nobody new turns up for a good while
      if (S.stars) {
        S.gap = (S.gap || 0) - dt; if (active.length < Math.min(S.limit, WANT[S.stars] + (S.robbery ? 1 : 0)) && S.gap <= 0 && (S.seenAgo < 9 || S.hunt > 0 && S.robbery || !S.met)) { const w = who().pos, t = patrols().map(t => [Math.hypot(t.p1.x - w.x, t.p1.z - w.z), t]).filter(e => e[0] < 130).sort((a, b) => a[0] - b[0])[0], c = cops.find(c => !c.on); if (c && !(t && adopt(t[1]))) send(c); S.gap = S.robbery ? 1 : 2.5; }
        S.seenAgo += dt; if (S.robbery) { S.tip = (S.tip || 0) - dt; if (S.tip < 0 && S.hunt > 0) { S.tip = 7; const p = who().pos; last = { x: p.x, z: p.z }; } S.hunt -= dt; if (S.hunt > 0) S.seenAgo = Math.min(S.seenAgo, S.wait - 8); } S.wait = LOSE[S.stars]; if (S.seenAgo > 5 && (S.look = (S.look || 0) - dt) < 0) { S.look = 7; const a = Math.random() * 6.28, r = 15 + Math.random() * Math.min(70, S.seenAgo * 2.2); last = { x: S.spot.x + Math.cos(a) * r, z: S.spot.z + Math.sin(a) * r }; } // they search the streets around where they lost you
         if (S.seenAgo > S.wait) { S.robbery = false; S.stars = 0; S.heat = 0; S.event = 'escaped'; S.quit = 0; }
        const w = who(), slow = w.foot ? officers.some(o => o.state === 'walk' && !(o.stun > 0) && Math.hypot(o.x - w.pos.x, o.z - w.pos.z) < 1.5 && Math.abs(w.pos.y - o.y) < 1.6) : Math.hypot(w.vel.x, w.vel.z) * 3.6 < 9 && active.some(c => c.dist < 6.5); S.bust = slow ? S.bust + dt : Math.max(0, S.bust - dt * 2);
        if (S.bust > (w.foot ? 2.6 : 4)) { S.event = 'busted'; S.bust = 0; }
      } else { S.gap = 2; S.had = 0; S.calm += dt; if (S.calm > 7) S.heat = Math.max(0, S.heat - dt * .12); S.bust = 0; if (on.length) { S.quit = (S.quit || 0) + dt; for (const c of active) if (c.dist > 60 || S.quit > 20 && c.dist > 30) off(c); } }
    },
    /* Officers on foot */
    walk(dt, items) {
      const w = who(), T = w.pos;
      for (const c of cops) if (c.on && !c.dead && S.stars && w.foot && c.dist < 16 && Math.hypot(c.body.linvel().x, c.body.linvel().z) < 3) for (const m of aboard(c)) { const o = officers.find(o => o.state === 'off'); if (!o) break; const f = fwd(c.body), q = c.p1, sd = m === c.crew[0] ? 1.35 : -1.35; o.state = 'walk'; o.hp = m.hp; o.pal = m.pal; o.mate = m; o.x = q.x + f.z * sd; o.z = q.z - f.x * sd; [o.x, o.z] = push(o.x, o.z, .3); o.y = ground(o.x, o.z); o.yaw = Math.atan2(T.x - o.x, T.z - o.z); o.car = c; o.shoot = 1.2 + Math.random(); o.stun = 0; o.back = 0; o.rise = o.flinch = undefined; o.hiding = o.pause = 0; m.o = o; }
      for (const o of officers) {
        if (o.state === 'off') continue; if (o.state === 'down') { if (o.mate && o.hp <= 0) { o.mate.hp = 0; o.mate.o = null; o.mate = o.car = null; } continue; } // gone for good: nobody replaces them
        const chase = S.stars && w.foot, c = o.car && !o.car.dead && o.car.on ? o.car : null, q = c?.p1, gx = chase ? (S.seenAgo < 1 ? T.x : last.x) : q ? q.x : o.x, gz = chase ? (S.seenAgo < 1 ? T.z : last.z) : q ? q.z : o.z; const [vx, vz] = viaDoor(o.x, o.z, gx, gz); let dx = vx - o.x, dz = vz - o.z, d = Math.hypot(dx, dz) || 1, v = 4.5; o.aim = false; const direct = vx === gx && vz === gz;
        if (chase && direct && S.stars >= 3 && d < 26 && d > 2.2) { const e = { x: o.x, y: o.y + 1.4, z: o.z }, l = Math.hypot(dx, T.y + 1.1 - e.y, dz), dir = { x: dx / l, y: (T.y + 1.1 - e.y) / l, z: dz / l }; const clear = !world.castRay(new R.Ray(e, dir), l - .4, true, R.QueryFilterFlags.ONLY_FIXED); if (clear) { o.aim = true; v = d > 13 ? 2.6 : 0; if ((o.shoot -= dt) < 0 && !(o.stun > 0)) { o.shoot = 1.7 + Math.random() * 1.3; S.hurtYou?.(o, dir, d); } } }
        if (chase && direct && d < 1.1) v = 0; if (!chase) { o.back = (o.back || 0) + dt; if (c ? direct && d < 2.3 || o.back > 14 : o.back > 14 && Math.hypot(T.x - o.x, T.z - o.z) > 30) { o.state = 'off'; if (o.mate) { o.mate.hp = o.hp; o.mate.o = null; } o.car = o.mate = null; continue; } } else o.back = 0;
        if (o.stun > 0) v = 0; o.vel = o.vel ?? 0; o.vel += Math.max(-10 * dt, Math.min(8 * dt, v - o.vel)); if (o.stun > 0) o.vel = 0; v = o.vel < .06 ? 0 : o.vel; let sx = dx / d, sz = dz / d; if (o.side > 0) { o.side -= dt; [sx, sz] = [sx * .3 - sz * o.dodge, sz * .3 + sx * o.dodge]; }
        const ox = o.x, oz = o.z; o.x += sx * v * dt; o.z += sz * v * dt; [o.x, o.z] = push(o.x, o.z, .3); for (const i of items) { const ix = o.x - i.p1.x, iz = o.z - i.p1.z, m = .7; if (ix * ix + iz * iz < m * m) { const k = Math.hypot(ix, iz) || .01; o.x += ix / k * (m - k); o.z += iz / k * (m - k); } }
        if (v && Math.hypot(o.x - ox, o.z - oz) < v * dt * .5) { o.stuck = (o.stuck || 0) + dt; if (o.stuck > .3 && !(o.side > 0)) { o.side = 1.1; o.dodge = Math.random() < .5 ? 1 : -1; o.stuck = 0; } }
        let dy = Math.atan2(o.aim || v < .1 ? dx : sx, o.aim || v < .1 ? dz : sz) - o.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.yaw += dy * Math.min(1, dt * 9); o.run += ((v > 2 ? 1 : 0) - o.run) * Math.min(1, dt * 7); o.moving += (Math.min(1, v / 1.2) - o.moving) * Math.min(1, dt * 7); o.phase += v * dt / figs.stride.jog; o.clock = (o.clock || 0) + dt; o.gait = 'walk'; o.flinch = o.flinch === undefined ? undefined : o.flinch + dt / .42 > 1 ? undefined : o.flinch; o.y += (ground(o.x, o.z) - o.y) * Math.min(1, dt * 14);
      }
    },
    blast(x, z, r) { for (const c of cops) if (c.on) { const d = Math.hypot(c.p1.x - x, c.p1.z - z); if (d < r) { if (d < r * .6 && !c.dead) { c.dead = true; c.wreck = 0; for (const m of c.crew) if (!m.o) m.hp = 0; } else c.hp -= 40; c.body.applyImpulse({ x: (c.p1.x - x) / (d || 1) * 7000 * (1 - d / r), y: 6500 * (1 - d / r), z: (c.p1.z - z) / (d || 1) * 7000 * (1 - d / r) }, true); c.body.applyTorqueImpulse({ x: (Math.random() - .5) * 3000, y: 0, z: (Math.random() - .5) * 3000 }, true); } } },
    // Bullets: hit an officer through the glass, or wear the car down until it burns
    shoot(c, o, d, dmg) {
      iq.copy(c.q1).invert(); lo.copy(o).sub(c.p1).applyQuaternion(iq); ld.copy(d).applyQuaternion(iq);
      for (const m of aboard(c)) for (const [y, r, k] of [[1.24, .18, 2.5], [.98, .25, 1]]) { const sx = m === c.crew[0] ? .36 : -.36; t3.set(sx, y, -.12).sub(lo); const t = t3.dot(ld); if (Math.hypot(lo.x + ld.x * t - sx, lo.y + ld.y * t - y, lo.z + ld.z * t + .12) < r && lo.y + ld.y * t > .92) { m.hp -= dmg * k; if (m.hp <= 0) m.slump = true; return m.hp <= 0 ? 'dead' : 'hurt'; } }
      if (!c.dead) { c.hp -= dmg * .55; if (c.hp <= 0 && !(c.burn > 0)) c.burn = 3; } return 'body';
    },
    clear() { cops.forEach(off); for (const o of officers) { o.state = 'off'; o.car = o.mate = null; o.body.setEnabled(false); } S.robbery = false; S.gap = 2; S.had = 0; S.stars = S.heat = S.bust = S.chase = 0; S.met = false; },
    draw(a, eye) { for (const c of cops) if (c.on) { const g = c.model.group; g.position.lerpVectors(c.p0, c.p1, a); g.position.y += .05; g.quaternion.slerpQuaternions(c.q0, c.q1, a); g.updateMatrix(); if (!c.dead) c.crew.forEach((m, i) => { if (!m.o && (m.hp > 0 || m.slump)) drawDriver(figs, 'cop', g.matrix, m.pal, i ? 0 : c.steer, eye.distanceTo(c.p1) > 9, m.hp <= 0, i === 1); }); c.model.wheels.forEach((w, i) => { w.hub.rotation.y = i < 2 ? c.steer : 0; w.spin.rotation.x = c.spin0 + (c.spin - c.spin0) * a; }); c.model.flash(clock + cops.indexOf(c) * .13, S.stars > 0 && !c.dead && alive(c).length > 0, Math.min(1, Math.max(0, eye.distanceTo(c.p1) / 5 - .7))); } },
    hitboxes() { return cops.filter(c => c.on).map(c => { const f = fwd(c.body), l = Math.hypot(f.x, f.z) || 1; return { pos: c.body.translation(), vel: c.body.linvel(), f: { x: f.x / l, z: f.z / l }, hw: .78, hl: 1.5 }; }); },
  });
}
