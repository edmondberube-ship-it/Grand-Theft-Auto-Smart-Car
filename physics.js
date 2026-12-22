// Vehicle and rigid-body simulation (Rapier). One fixed step at a time; slow motion is just fewer steps per second.
import { blocks, boxes, discs, poles, ramps, props, spawn, ground, nearestRoad, EDGE_X, EDGE_Z, CURB } from './world.js';

export const DT = 1 / 120, WHEEL_R = .307, AXLE = .9847, TRACK = .72;
const REST = .25, SAG = .075;
export const MAX_KMH = 135;

// Holds a car upright: a spring and damper against rolling sideways. Speed, bumps and shunts can lean it but not tip it.
export function steady(b, inertia, hold = 1) {
  const q = b.rotation(), up = 1 - 2 * (q.x * q.x + q.z * q.z); if (up < .1) return; const a = b.angvel(), roll = 2 * (q.x * q.y + q.w * q.z), fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  const t = -(roll * 70 + (a.x * fx + a.y * fy + a.z * fz) * 13) * inertia * hold * DT; b.applyTorqueImpulse({ x: fx * t, y: fy * t, z: fz * t }, true);
}

export function createPhysics(R) {
  const world = new R.World({ x: 0, y: -11.5, z: 0 });
  world.timestep = DT;
  const quat = yaw => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

  // Collision groups: 1 world and loose things, 2 people knocked down, 4 vehicles, 8 you on foot
  const solid = (d, x, y, z, f = .8) => world.createCollider(d.setTranslation(x, y, z).setFriction(f));
  solid(R.ColliderDesc.cuboid(EDGE_X, 2, EDGE_Z), 0, -2, 0, .9);
  for (const b of blocks) solid(R.ColliderDesc.cuboid((b.x1 - b.x0) / 2, .5, (b.z1 - b.z0) / 2), (b.x0 + b.x1) / 2, CURB - .5, (b.z0 + b.z1) / 2, .9).setCollisionGroups(0x0020ffff); // kerbs have their own group so traffic tyres can roll over corners
  for (const b of boxes) if (!b.ramp) { b.col = solid(R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2), b.x, CURB + (b.y0 || 0) + b.h / 2, b.z, .2); if (b.f?.fence) b.col.setCollisionGroups(0x0040ffff); } // shots pass between the bars
  for (const d of discs) if (!d.pond) d.col = solid(R.ColliderDesc.cylinder(d.h / 2, d.r), d.x, CURB + d.h / 2, d.z, .2);
  for (const s of [-1, 1]) { solid(R.ColliderDesc.cuboid(EDGE_X, .6, .06), 0, CURB + .6, s * (EDGE_Z - .1), .2); solid(R.ColliderDesc.cuboid(.06, .6, EDGE_Z), s * (EDGE_X - .1), CURB + .6, 0, .2); }
  for (const r of ramps) {
    const w = r.W / 2, l = r.L / 2;
    const p = new Float32Array([-w, -.6, -l, w, -.6, -l, -w, 0, -l, w, 0, -l, -w, -.6, l, w, -.6, l, -w, r.H, l, w, r.H, l]);
    world.createCollider(R.ColliderDesc.convexHull(p).setTranslation(r.x, r.y, r.z).setRotation(quat(r.yaw)).setFriction(.7));
  }

  /* Posts, trees, fences and furniture only matter near you: far ones are switched off to keep each step short. Buildings and ground always stay. */
  const CELL = 40, cells = new Map(); let seenAt = [];
  for (const o of [...boxes, ...discs]) if (o.col && !(Math.max(o.w || 0, o.d || 0) > 7)) { const i = Math.floor(o.x / CELL), j = Math.floor(o.z / CELL), k = i * 999 + j; if (!cells.has(k)) cells.set(k, { x: (i + .5) * CELL, z: (j + .5) * CELL, on: true, list: [] }); cells.get(k).list.push(o); }
  function around(...at) { // at: x, z of everything that needs solid surroundings
    if (seenAt.length === at.length && at.every((v, i) => Math.abs(v - seenAt[i]) < 8)) return; seenAt = at;
    for (const c of cells.values()) { let d = 1e9; for (let i = 0; i < at.length; i += 2) d = Math.min(d, Math.hypot(c.x - at[i], c.z - at[i + 1])); const on = d < (c.on ? 145 : 125); if (on !== c.on) { c.on = on; for (const o of c.list) o.col.setEnabled(on && !o.gone); } }
  }

  /* Car. Body origin sits on the road surface, midway between the axles. */
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false).setLinearDamping(.02).setAngularDamping(.6)
    .setAdditionalMassProperties(820, { x: 0, y: .2, z: .05 }, { x: 640, y: 700, z: 480 }, { x: 0, y: 0, z: 0, w: 1 }));
  const shell = (hx, hy, hz, y, z) => world.createCollider(R.ColliderDesc.roundCuboid(hx - .1, hy - .1, hz - .1, .1).setTranslation(0, y, z).setDensity(0).setFriction(.25).setRestitution(.15).setCollisionGroups(0x0004ffff), body);
  shell(.78, .38, 1.4, .72, 0); shell(.62, .3, .85, 1.3, -.25);

  const v = world.createVehicleController(body);
  const wheels = [[TRACK, AXLE], [-TRACK, AXLE], [TRACK, -AXLE], [-TRACK, -AXLE]];
  wheels.forEach(([x, z], i) => {
    v.addWheel({ x, y: WHEEL_R + REST - SAG, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, WHEEL_R);
    v.setWheelSuspensionStiffness(i, 38); v.setWheelSuspensionCompression(i, 4.2); v.setWheelSuspensionRelaxation(i, 5.6);
    v.setWheelMaxSuspensionTravel(i, .2); v.setWheelMaxSuspensionForce(i, 30000); v.setWheelFrictionSlip(i, 1.9); v.setWheelSideFrictionStiffness(i, 1);
  });

  /* Props */
  const C = R.ColliderDesc, SHAPE = {
    crate: () => C.cuboid(.45, .45, .45).setMass(9).setFriction(.6), drum: () => C.cylinder(.48, .27).setMass(8).setFriction(.5),
    cone: () => C.cone(.37, .21).setTranslation(0, .37, 0).setMass(2.5).setFriction(.7), trash: () => C.cylinder(.46, .3).setMass(14).setFriction(.5),
    bag: () => C.ball(.33).setMass(5).setFriction(1).setRestitution(.05), newsbox: () => C.cuboid(.23, .5, .21).setMass(16).setFriction(.6),
  };
  const items = props.map(p => {
    const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(quat(p.yaw)).setLinearDamping(.12).setAngularDamping(p.type === 'bag' ? 3 : .4));
    world.createCollider(SHAPE[p.type](), b); b.sleep();
    return { ...p, body: b, hit: false };
  });

  const car = { body, v, wheels, steer: 0, hold: 0, speed: 0, air: 0, grounded: 4, slip: 0, spin: [0, 0, 0, 0], drop: [0, 0, 0, 0], flipped: 0, wet: 0, impact: 0, hits: 0, jump: null, crash: 0, jolt: 0, crashV: { x: 0, z: 0 }, spec: { top: MAX_KMH, power: 1, grip: 1 } };
  /* Things that give way to a car instead of stopping it. min: how fast (m/s) it takes; k: how much speed it costs.
     Posts, trees and fences tip over; rocks, benches and stalls are shoved along as loose objects. */
  const GIVES = { lamp: { min: 5.5, k: .11 }, signal: { min: 5.5, k: .16 }, parklamp: { min: 5, k: .08 }, hydrant: { min: 5, k: .1 }, mailbox: { min: 5, k: .08 }, tree: { min: 4.5, k: .1 }, bigtree: { min: 6, k: .2 },
    rock: { min: 4.5, k: .2, mass: 190, box: [1.35, .6, 1], y: .5 }, planter: { min: 4.5, k: .14, mass: 110, box: [.95, .42, .95], y: .42 }, cart: { min: 4.5, k: .12, mass: 90, box: [.85, .75, 1.2], y: .78 }, newsstand: { min: 5, k: .15, mass: 120, box: [1.3, 1.25, 1], y: 1.26 }, bench: { min: 3.5, k: .06, mass: 45, box: [.86, .4, .32], y: .42 }, bikerack: { min: 3.5, k: .05, mass: 30, box: [.76, .42, .06], y: .44 } };
  const felled = [], loose = [], movers = [], PC = 8, near = new Map(), pk = (i, j) => i * 4096 + j; // movers(): other cars that can knock them down
  poles.forEach((f, n) => { const m = 3.6; for (let i = Math.floor((f.x - m) / PC); i <= Math.floor((f.x + m) / PC); i++) for (let j = Math.floor((f.z - m) / PC); j <= Math.floor((f.z + m) / PC); j++) { const k = pk(i, j); if (!near.has(k)) near.set(k, []); near.get(k).push(n); } });
  function knock(i, dx, dz, mine, sp = 9) {
    const f = poles[i]; if (!f || f.down) return; f.down = true; f.when = 0; f.disc.gone = true; f.disc.col.setEnabled(false); const g = GIVES[f.type];
    if (g?.mass) { const s = f.s || 1, b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(f.x, CURB + .04, f.z).setRotation(quat(f.yaw)).setLinearDamping(.35).setAngularDamping(1.1)), [hx, hy, hz] = g.box; world.createCollider(C.roundCuboid(Math.max(.02, hx * s - .05), hy * s - .05, Math.max(.02, hz * s - .05), .05).setTranslation(0, g.y * s, 0).setMass(g.mass * s).setFriction(.8).setRestitution(.1), b); const v = Math.min(22, sp * .95 + 1); b.setLinvel({ x: dx * v, y: 1.2 + sp * .1, z: dz * v }, true); b.setAngvel({ x: dz * sp * .16, y: ((i * 7) % 5 - 2) * .4, z: -dx * sp * .16 }, true); const p = b.translation(), q = b.rotation(); loose.push({ f, body: b, p0: p, q0: q, p1: p, q1: q, moved: true }); }
    else if (f.fence) { const s = Math.sign(dx * f.nx + dz * f.nz) || 1; dx = f.nx * s; dz = f.nz * s; }
    felled.push({ f, i, dx, dz, mine });
  }
  function mow(b, mine) {
    const v = b.linvel(), sp = Math.hypot(v.x, v.z); if (sp < 2.2) return; const p = b.translation(), L = near.get(pk(Math.floor(p.x / PC), Math.floor(p.z / PC))); if (!L || p.y > 1.4) return; const q = b.rotation(), fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), M = b.mass(); let held = false;
    for (const i of L) {
      const f = poles[i]; if (f.down) continue; const dx = f.x - p.x, dz = f.z - p.z; if (dx * dx + dz * dz > 14) continue;
      if (f.fence) { // a flat panel: it goes when the car drives into it, not when it slides along it
        const off = -(dx * f.nx + dz * f.nz), vn = v.x * f.nx + v.z * f.nz, fn = Math.abs(fx * f.nx + fz * f.nz), sn = Math.sqrt(Math.max(0, 1 - fn * fn)); if (vn * off >= 0 || Math.abs(vn) < 2.2) continue; if (Math.abs(off) > 1.42 * fn + .8 * sn + Math.abs(vn) * DT * 3 + .1 || Math.abs(dx * f.nz - dz * f.nx) > 1.5 + (.8 * fn + 1.42 * sn) * .75) continue;
        const s = Math.sign(vn); knock(i, f.nx * s, f.nz * s, mine, sp); if (f.type === 'rail') { if (!held) { held = true; b.applyImpulse({ x: -f.nx * vn * M * .9, y: 0, z: -f.nz * vn * M * .9 }, true); } } else b.applyImpulse({ x: -v.x * M * .02, y: 0, z: -v.z * M * .02 }, true); continue; // the railing at the water takes the car's speed, so it falls in and you do not
      }
      const g = GIVES[f.type]; if (sp < g.min) continue; const al = dx * fx + dz * fz, si = dx * fz - dz * fx, r = g.box ? Math.max(f.disc.r || .6, .4) : f.disc.r, reach = sp * DT * 3 + .12 + r;
      if (Math.abs(si) < .8 + (g.box ? r * .8 + .1 : reach * .6) && Math.abs(al) < 1.42 + reach && dx * v.x + dz * v.z > 0) { knock(i, v.x / sp, v.z / sp, mine, sp); b.applyImpulse({ x: -v.x * g.k * M, y: 0, z: -v.z * g.k * M }, true); }
    }
  }
  function mend(eye, land) { for (const f of poles) if (f.down && (!eye || (f.when += 1 / 60) > 60 && Math.hypot(f.x - eye.x, f.z - eye.z) > 110)) { const l = loose.findIndex(o => o.f === f); if (l >= 0) { const at = loose[l].body.translation(); if (eye && Math.hypot(at.x - eye.x, at.z - eye.z) < 110) continue; world.removeRigidBody(loose[l].body); loose.splice(l, 1); } f.down = false; f.disc.gone = false; f.disc.col.setEnabled(true); land.raise(f); } }
  const before = []; // other systems that must act just before each step
  let takeoff = null, lastVel = { x: 0, y: 0, z: 0 };

  function place(x, z, yaw, lift = .1) {
    body.setTranslation({ x, y: ground(x, z) + lift, z }, true); body.setRotation(quat(yaw), true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    car.steer = car.hold = car.air = car.flipped = car.wet = 0; takeoff = null; lastVel = { x: 0, y: 0, z: 0 }; car.jolt = car.crash = 0;
  }
  function respawn() { // nearest road, facing the way the car was pointing
    const p = body.translation(), f = dir(0, 0, 1), n = nearestRoad(p.x, p.z).p, s = Math.sign(f.x * n.tx + f.z * n.tz) || 1;
    place(n.x, n.z, Math.atan2(n.tx * s, n.tz * s), .4);
  }
  function resetProps() {
    for (const i of items) { i.body.setTranslation({ x: i.x, y: i.y, z: i.z }, false); i.body.setRotation(quat(i.yaw), false); i.body.setLinvel({ x: 0, y: 0, z: 0 }, false); i.body.setAngvel({ x: 0, y: 0, z: 0 }, false); i.body.sleep(); i.hit = false; }
    car.hits = 0;
  }
  const dir = (x, y, z) => { // rotate a local vector into the world
    const q = body.rotation(), tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
    return { x: x + q.w * tx + q.y * tz - q.z * ty, y: y + q.w * ty + q.z * tx - q.x * tz, z: z + q.w * tz + q.x * ty - q.y * tx };
  };

  // input: throttle -1..1, steer -1..1 (left positive), handbrake 0/1
  function step(input) {
    const vel = body.linvel(), f = dir(0, 0, 1), up = dir(0, 1, 0), side = dir(1, 0, 0);
    const fwd = vel.x * f.x + vel.y * f.y + vel.z * f.z, lat = vel.x * side.x + vel.y * side.y + vel.z * side.z, kmh = Math.abs(fwd) * 3.6;
    car.speed = fwd * 3.6; car.slip = lat;
    const ctl = input.ctl || 0; // slow motion: quicker steering, more lock, more grip and a helping hand round the bend
    // At speed a tap only nudges the car, for changing lanes. Holding the turn digs in: more lock, more grip and a little less speed, so street corners can be made
    const fast = Math.min(1, Math.max(0, (kmh - 45) / 50)), same = Math.abs(input.steer) > .55 && input.steer * (car.hold || input.steer) > 0; car.hold = same ? Math.sign(input.steer) * Math.min(1, Math.abs(car.hold) + DT / .36) : car.hold * (1 - Math.min(1, DT * 9)); if (!same && Math.abs(car.hold) < .05) car.hold = 0;
    const dig = input.throttle < -.1 && fwd < 0 ? 0 : fast * car.hold ** 2, help = Math.max(ctl, dig);
    const lock = (.58 / (1 + (kmh / 48) ** 1.5) + .035) * (1 + Math.max(.9 * ctl, 1.35 * dig)), target = input.steer * lock;
    car.steer += (target - car.steer) * Math.min(1, DT * (9 + 46 * ctl + 9 * fast));
    if (help > .05 && car.grounded > 1 && Math.abs(fwd) > 2) { const a = body.angvel(), side_ = dig > .05 && !input.handbrake && fwd > 6 ? Math.atan2(lat, fwd) : 0, most = 60 / Math.max(8, Math.abs(fwd)), want = (dig > ctl ? Math.max(-most, Math.min(most, car.steer * fwd * .62)) : car.steer * fwd * .62) + side_ * 5, t = Math.max(-9 - 16 * dig, Math.min(9 + 16 * dig, (want - (a.x * up.x + a.y * up.y + a.z * up.z)) * 7)) * 700 * help * DT; body.applyTorqueImpulse({ x: up.x * t, y: up.y * t, z: up.z * t }, true); const g = -lat * 820 * (2.2 * ctl + 5 * dig) * DT * (input.handbrake ? .3 : 1); body.applyImpulse({ x: side.x * g, y: 0, z: side.z * g }, true); }
    if (dig > .05 && car.grounded > 1 && kmh > 75) { const d = -Math.sign(fwd) * Math.abs(input.steer) * dig * Math.min(1, (kmh - 75) / 60) * 17 * 820 * DT; body.applyImpulse({ x: f.x * d, y: 0, z: f.z * d }, true); } // hard cornering costs speed
    let force = 0, brake = 0;
    if (input.throttle > 0) { if (fwd < -1) brake = 34; else force = input.throttle * 6400 * car.spec.power * Math.max(0, 1 - (kmh / car.spec.top) ** 2); }
    else if (input.throttle < 0) { if (fwd > 1.5) brake = 34; else force = input.throttle * 3600 * Math.max(0, 1 - kmh / 38); }
    else brake = 2.2;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      v.setWheelSteering(i, front ? car.steer : 0);
      v.setWheelEngineForce(i, input.handbrake && !front ? 0 : force * (front ? .4 : .6) / 2);
      v.setWheelBrake(i, input.handbrake && !front ? 26 : brake * (front ? 1 : .7));
      v.setWheelFrictionSlip(i, (front ? 2.1 : input.handbrake ? .95 : 2.05) * car.spec.grip * (1 + Math.max(.4 * ctl, .5 * dig)));
    }
    v.updateVehicle(DT, R.QueryFilterFlags.EXCLUDE_SENSORS, 0xffff0035, c => c.parent()?.handle !== body.handle);
    let g = 0;
    for (let i = 0; i < 4; i++) {
      const on = v.wheelIsInContact(i); g += on ? 1 : 0;
      const locked = input.handbrake && i > 1;
      car.spin[i] += locked ? 0 : (on ? fwd / WHEEL_R : fwd / WHEEL_R + input.throttle * 25) * DT;
      const len = on ? v.wheelSuspensionLength(i) : REST;
      car.drop[i] += (REST - SAG - len - car.drop[i]) * Math.min(1, DT * 40);
    }
    car.grounded = g;
    const p = body.translation();
    if (g === 0) {
      if (!takeoff) takeoff = { ...p };
      car.air += DT;
      if (car.air > .12) { // in the air: gently line the nose up with the flight path; brake tips it down, steering rolls it
        const k = 620 * DT * (1 + 1.6 * ctl), sp = Math.hypot(vel.x, vel.y, vel.z) || 1, av = body.angvel(), rate = av.x * side.x + av.y * side.y + av.z * side.z;
        const level = up.y > .3 && fwd > 4 ? (f.y - vel.y / sp * .45) * 3.2 - rate * .9 : 0;
        const a = (input.throttle < 0 ? 1 : level) * k, r = -input.steer * k * .12; if (Math.abs(input.steer) < .2) steady(body, 480, .25);
        body.applyTorqueImpulse({ x: side.x * a + f.x * r, y: side.y * a + f.y * r, z: side.z * a + f.z * r }, true);
      }
    } else {
      if (takeoff && car.air > .45 && up.y > .3) car.jump = { metres: Math.hypot(p.x - takeoff.x, p.z - takeoff.z), time: car.air };
      takeoff = null; car.air = 0; steady(body, 480);
      const d = -kmh * 14 * DT; body.applyImpulse({ x: up.x * d, y: up.y * d, z: up.z * d }, true); // downforce
    }
    for (const f of before) f(); mow(body, true); for (const m of movers) m(mow);
    for (const l of loose) if (!l.body.isSleeping()) { l.p0 = l.p1; l.q0 = l.q1; }
    const c0 = body.linvel(); world.step();
    for (const l of loose) if (!l.body.isSleeping()) { l.p1 = l.body.translation(); l.q1 = l.body.rotation(); l.moved = true; }
    const n = body.linvel(), jolt = Math.hypot(n.x - c0.x, n.z - c0.z); if (car.jolt < 2) car.crashV = { x: c0.x, z: c0.z }; car.jolt = car.jolt * .86 + (jolt > .4 ? jolt : 0); if (car.jolt > car.crash) car.crash = car.jolt; // a sudden stop against something that does not give car.impact = Math.max(car.impact, Math.hypot(n.x - lastVel.x, n.y - lastVel.y, n.z - lastVel.z)); lastVel = n;
    car.flipped = up.y < .35 && Math.hypot(n.x, n.y, n.z) < 1.6 ? car.flipped + DT : 0;
    car.wet = p.y < -.75 ? car.wet + DT : 0;
    if (car.flipped > .8 && p.y > -.5) { const h = dir(0, 0, 1); place(p.x, p.z, Math.atan2(h.x, h.z), .35); return 'respawn'; } // back on its wheels, right where it is
    if (car.wet > .9 || p.y < -20) { respawn(); return 'respawn'; }
  }
  function countHits(who) { let fresh = 0; for (const i of items) if (!i.hit && !i.body.isSleeping()) { const q = i.body.translation(); if (Math.hypot(q.x - i.x, q.y - i.y, q.z - i.z) > .5) { i.hit = true; car.hits++; fresh++; } } return fresh; }

  place(spawn.x, spawn.z, spawn.yaw);
  const nearRoad = (x, z) => nearestRoad(x, z).d;
  return { around, before, loose, felled, movers, knock, mend, nearRoad, R, world, car, items, step, place, respawn, resetProps, countHits, dir };
}
