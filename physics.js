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
  for (const b of boxes) if (!b.ramp) solid(R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2), b.x, CURB + (b.y0 || 0) + b.h / 2, b.z, .2);
  for (const d of discs) if (!d.pond) d.col = solid(R.ColliderDesc.cylinder(d.h / 2, d.r), d.x, CURB + d.h / 2, d.z, .2);
  for (const s of [-1, 1]) { solid(R.ColliderDesc.cuboid(EDGE_X, .6, .06), 0, CURB + .6, s * (EDGE_Z - .7), .2); solid(R.ColliderDesc.cuboid(.06, .6, EDGE_Z), s * (EDGE_X - .7), CURB + .6, 0, .2); }
  for (const r of ramps) {
    const w = r.W / 2, l = r.L / 2;
    const p = new Float32Array([-w, -.6, -l, w, -.6, -l, -w, 0, -l, w, 0, -l, -w, -.6, l, w, -.6, l, -w, r.H, l, w, r.H, l]);
    world.createCollider(R.ColliderDesc.convexHull(p).setTranslation(r.x, r.y, r.z).setRotation(quat(r.yaw)).setFriction(.7));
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

  const car = { body, v, wheels, steer: 0, speed: 0, air: 0, grounded: 4, slip: 0, spin: [0, 0, 0, 0], drop: [0, 0, 0, 0], flipped: 0, wet: 0, impact: 0, hits: 0, jump: null, spec: { top: MAX_KMH, power: 1, grip: 1 } };
  /* Lamp posts, traffic lights, hydrants and mailboxes snap off when a car hits them hard enough */
  const felled = [], movers = []; // movers(): other cars that can knock them down
  function knock(i, dx, dz, mine) { const f = poles[i]; if (!f || f.down) return; f.down = true; f.when = 0; f.disc.gone = true; f.disc.col.setEnabled(false); felled.push({ f, i, dx, dz, mine }); }
  function mow(b, mine) { const v = b.linvel(), sp = Math.hypot(v.x, v.z); if (sp < 5.5) return; const p = b.translation(); if (p.y > 1.4) return; const q = b.rotation(), fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y); for (let i = 0; i < poles.length; i++) { const f = poles[i]; if (f.down) continue; const dx = f.x - p.x, dz = f.z - p.z; if (dx * dx + dz * dz > 9) continue; const al = dx * fx + dz * fz, si = dx * fz - dz * fx, reach = sp * DT * 3 + .12 + f.disc.r; if (Math.abs(si) < .8 + reach * .6 && Math.abs(al) < 1.42 + reach && dx * v.x + dz * v.z > 0) { knock(i, v.x / sp, v.z / sp, mine); const k = b.mass() * (f.type === 'signal' ? .16 : .11); b.applyImpulse({ x: -v.x * k, y: 0, z: -v.z * k }, true); } } }
  function mend(eye, land) { for (const f of poles) if (f.down && (!eye || (f.when += 1 / 60) > 60 && Math.hypot(f.x - eye.x, f.z - eye.z) > 110)) { f.down = false; f.disc.gone = false; f.disc.col.setEnabled(true); land.raise(f); } }
  const before = []; // other systems that must act just before each step
  let takeoff = null, lastVel = { x: 0, y: 0, z: 0 };

  function place(x, z, yaw, lift = .1) {
    body.setTranslation({ x, y: ground(x, z) + lift, z }, true); body.setRotation(quat(yaw), true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    car.steer = car.air = car.flipped = car.wet = 0; takeoff = null; lastVel = { x: 0, y: 0, z: 0 };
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
    const lock = (.58 / (1 + (kmh / 48) ** 1.5) + .035) * (1 + .9 * ctl), target = input.steer * lock;
    car.steer += (target - car.steer) * Math.min(1, DT * (9 + 46 * ctl));
    if (ctl > .05 && car.grounded > 1 && Math.abs(fwd) > 2) { const a = body.angvel(), want = car.steer * fwd * .62, t = Math.max(-9, Math.min(9, (want - (a.x * up.x + a.y * up.y + a.z * up.z)) * 7)) * 700 * ctl * DT; body.applyTorqueImpulse({ x: up.x * t, y: up.y * t, z: up.z * t }, true); const g = -lat * 820 * 2.2 * ctl * DT * (input.handbrake ? .3 : 1); body.applyImpulse({ x: side.x * g, y: 0, z: side.z * g }, true); }
    let force = 0, brake = 0;
    if (input.throttle > 0) { if (fwd < -1) brake = 34; else force = input.throttle * 6400 * car.spec.power * Math.max(0, 1 - (kmh / car.spec.top) ** 2); }
    else if (input.throttle < 0) { if (fwd > 1.5) brake = 34; else force = input.throttle * 3600 * Math.max(0, 1 - kmh / 38); }
    else brake = 2.2;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      v.setWheelSteering(i, front ? car.steer : 0);
      v.setWheelEngineForce(i, input.handbrake && !front ? 0 : force * (front ? .4 : .6) / 2);
      v.setWheelBrake(i, input.handbrake && !front ? 26 : brake * (front ? 1 : .7));
      v.setWheelFrictionSlip(i, (front ? 2.1 : input.handbrake ? .95 : 2.05) * car.spec.grip * (1 + .4 * ctl));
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
    world.step();
    const n = body.linvel(); car.impact = Math.max(car.impact, Math.hypot(n.x - lastVel.x, n.y - lastVel.y, n.z - lastVel.z)); lastVel = n;
    car.flipped = up.y < .35 && Math.hypot(n.x, n.y, n.z) < 1.6 ? car.flipped + DT : 0;
    car.wet = p.y < -.75 ? car.wet + DT : 0;
    if (car.flipped > .8 && p.y > -.5) { const h = dir(0, 0, 1); place(p.x, p.z, Math.atan2(h.x, h.z), .35); return 'respawn'; } // back on its wheels, right where it is
    if (car.wet > .9 || p.y < -20) { respawn(); return 'respawn'; }
  }
  function countHits(who) { let fresh = 0; for (const i of items) if (!i.hit && !i.body.isSleeping()) { const q = i.body.translation(); if (Math.hypot(q.x - i.x, q.y - i.y, q.z - i.z) > .5) { i.hit = true; car.hits++; fresh++; } } return fresh; }

  place(spawn.x, spawn.z, spawn.yaw);
  const nearRoad = (x, z) => nearestRoad(x, z).d;
  return { before, felled, movers, knock, mend, nearRoad, R, world, car, items, step, place, respawn, resetProps, countHits, dir };
}
