// Townspeople. They follow sidewalks and crosswalks, go around anything solid, and panic, fall or get back up.
import * as THREE from 'three';
import { walk, ground, push, CYCLE } from './world.js';
import { SKIN, HAIR, pick, palette } from './figures.js';

const SHIRT = [0xe2452f, 0xf3b92e, 0x1f8fa0, 0xf7f1e3, 0x5b7fb5, 0xe88fa5, 0x3f7d57, 0x39465a, 0x23252b, 0x8a5fa8, 0x9aa0a6], PANTS = [0x2f4a70, 0x24354e, 0x5a4a3c, 0xc9b48c, 0x2b2b32, 0x6d7f90, 0x17181c];
const safeToCross = (ns, t) => { const p = (t + (ns ? 0 : CYCLE / 2)) % CYCLE; return p > 11.5 && p < 18.5; };

export function makePeople(figs, phys, fx, N = 62) {
  const { R, world } = phys, list = [];
  for (let i = 0; i < N + 18; i++) {
    const cop = i >= N, kind = cop ? 'cop' : figs.kinds[i % figs.kinds.length], tone = Math.floor(Math.random() * 5), pal = cop ? palette(SKIN[tone], HAIR[0], 0x5f82b4, 0x141b2e) : palette(SKIN[tone], kind === 'tourist' && Math.random() < .6 ? 0xb9b4ae : tone > 2 ? pick([HAIR[0], HAIR[4], HAIR[1]]) : pick(HAIR), pick(SHIRT), pick(PANTS));
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setLinearDamping(.12).setAngularDamping(1.1).setCcdEnabled(true));
    world.createCollider(R.ColliderDesc.roundCuboid(.20, .72, .08, .05).setMass(62).setFriction(1.1).setRestitution(.02).setCollisionGroups(0x00020021), body); body.setEnabled(false);
    list.push({ body, kind, pal, role: cop ? 'cop' : 'civ', state: cop ? 'off' : 'walk', hp: 100, x: 0, y: 0, z: 0, yaw: 0, phase: Math.random(), run: 0, moving: 1, scale: .93 + Math.random() * .12, lie: Math.random() < .5 ? 'lieA' : 'lieB', t: 0, panic: 0, stun: 0, bumped: 0, off: [(Math.random() - .5) * 1.7, (Math.random() - .5) * 1.7], p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion(), pose: null });
  }
  // People who stay in one place: shopkeepers and shoppers
  function addStatic({ kind, x, z, yaw, shirt, pants = 0x24354e, job, shop }) {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setLinearDamping(.12).setAngularDamping(1.1).setCcdEnabled(true)); world.createCollider(R.ColliderDesc.roundCuboid(.20, .72, .08, .05).setMass(62).setFriction(1.1).setRestitution(.02).setCollisionGroups(0x00020021), body); body.setEnabled(false);
    const p = { body, kind, pal: palette(pick(SKIN), pick(HAIR), shirt, pants), role: 'clerk', job, shop, home: { x, z, yaw }, act: null, mix: {}, state: 'walk', hp: 100, x, y: ground(x, z) + .02, z, yaw, face: yaw, phase: Math.random(), clock: Math.random() * 9, run: 0, moving: 0, scale: .96 + Math.random() * .08, lie: 'lieA', t: 0, panic: 0, stun: 0, bumped: 0, reflex: .1, off: [0, 0], p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Quaternion(), q1: new THREE.Quaternion() }; list.push(p); return p;
  }
  const goHome = p => { Object.assign(p, { state: 'walk', hp: 100, x: p.home.x, z: p.home.z, y: ground(p.home.x, p.home.z) + .02, yaw: p.home.yaw, face: p.home.yaw, act: null, mix: {}, panic: 0, stun: 0, t: 0 }); p.rise = p.flinch = undefined; p.body.setEnabled(false); };
  const near = (me, a, b) => { const o = []; walk.forEach((w, i) => { const d = Math.hypot(w.x - me.x, w.z - me.z); if (d > a && d < b) o.push(i); }); return o; };
  function spawn(p, me, a = 50, b = 135, look) {
    const nodes = near(me, a, b); p.state = 'walk'; p.hp = 100; p.t = p.panic = p.stun = p.run = p.turn = 0; p.vel = 1; p.hiding = p.pause = 0; p.rise = p.flinch = undefined; p.gait = { woman: 'walkF', dress: 'walkF', dad: 'walkS', tourist: 'walkS' }[p.kind] || 'walk'; p.pace = { walkF: 1.28, walkS: 1.05, walk: 1.38 }[p.gait] * (.88 + Math.random() * .26); p.timid = Math.random() < .3; p.phone = Math.random() < .55; p.clock = Math.random() * 9; p.reflex = Math.random() < .4 ? .03 : .08 + Math.random() * .25; p.body.setEnabled(false);
    for (let k = 0; k < 25; k++) { const i = nodes.length ? pick(nodes) : pick([...walk.keys()]), e = pick(walk[i].n.filter(n => !n.cross)) || walk[i].n[0], t = Math.random(), w = walk[i], v = walk[e.to]; p.from = i; p.to = e.to; p.cross = null; p.x = w.x + (v.x - w.x) * t + p.off[0]; p.z = w.z + (v.z - w.z) * t + p.off[1]; if (Math.hypot(p.x - me.x, p.z - me.z) > a * .8 && !(look && k < 20 && ((p.x - me.x) * look.x + (p.z - me.z) * look.z) > 25 && Math.hypot(p.x - me.x, p.z - me.z) < 80)) break; }
    [p.x, p.z] = push(p.x, p.z, .3); p.y = ground(p.x, p.z); p.stuck = 0;
  }
  function advance(p) { const w = walk[p.to], o = w.n.filter(n => n.to !== p.from), e = o.length ? pick(o) : w.n[0]; p.from = p.to; p.to = e.to; p.cross = e.cross || null; }
  const rag = p => { const t = p.body.translation(), r = p.body.rotation(); p.p1.set(t.x, t.y, t.z); p.q1.set(r.x, r.y, r.z, r.w); };
  function fall(p, vx, vy, vz, spin) {
    if (p.hp <= 0) api.onDeath?.(p); p.state = 'down'; p.t = 0; p.rest = 0; p.limp = 0; p.frozen = p.pooled = false; const b = p.body; b.setEnabled(true); b.setLinearDamping(.12); b.setAngularDamping(1.1); b.setTranslation({ x: p.x, y: p.y + .95, z: p.z }, true); b.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true); b.setLinvel({ x: vx, y: vy, z: vz }, true); b.setAngvel({ x: vz * spin + (Math.random() - .5) * 3, y: (Math.random() - .5) * 6, z: -vx * spin + (Math.random() - .5) * 3 }, true); rag(p); p.p0.copy(p.p1); p.q0.copy(p.q1);
  }
  // Frighten someone: they turn and run from (x, z), and some crouch instead
  function fright(p, x, z, sec) { const fresh = !p.panic; p.panic = Math.max(p.panic, sec * (.8 + Math.random() * .4)); if (p.role !== 'civ' || !fresh) return; p.pause = 0; const w = walk[p.to]; if (w && (w.x - p.x) * (x - p.x) + (w.z - p.z) * (z - p.z) > 0 && walk[p.from]?.n.some(n => n.to === p.to)) [p.to, p.from] = [p.from, p.to]; if (p.cross) p.stuck = 0; }
  // Punches and bullets. Returns true when this one was fatal.
  function hurt(p, dmg, dx, dz, force, y = 1.2) {
    if (p.state === 'down' && p.hp > 0) { p.hp -= dmg; fx.blood(p.p1.x, p.p1.y + .1, p.p1.z, dx * force, dz * force, 14); fx.spill(p.p1.x, ground(p.p1.x, p.p1.z), p.p1.z, dx, dz, 6, .9); if (p.hp <= 0) { p.t = 0; api.onDeath?.(p); return true; } return false; }
    if (p.state !== 'walk') return false; p.hp -= dmg; fx.blood(p.x, p.y + y, p.z, dx * force, dz * force, dmg > 60 ? 22 : 13); fx.spill(p.x, ground(p.x, p.z), p.z, dx, dz, dmg > 60 ? 10 : 5, dmg > 60 ? 1.2 : .8); p.flinch = 0; p.panic = 9; p.stun = .35; p.x += dx * .15; p.z += dz * .15;
    if (p.hp <= 0) { fall(p, dx * force, 1.2 + force * .25, dz * force, .5); return true; } return false;
  }
  /* cars: [{pos, vel, f (forward), hw, hl, player}] */
  function update(dt, cars, me, foot, items, time, onHit, look) {
    for (const p of list) {
      if (p.state === 'off') continue;
      if (p.state === 'down') {
        p.t += dt; const v = p.body.linvel(), w = p.body.angvel(), sp = Math.hypot(v.x, v.y, v.z), low = p.p1.y - ground(p.p1.x, p.p1.z) < .55;
        if (!p.frozen) { // come to a stop: slide, settle, then lie still for good
          if (low) { p.limp = Math.min(1, p.limp + dt * 3.2); p.body.setLinearDamping(2.2); p.body.setAngularDamping(7); if (p.hp <= 40 && sp > 1.2 && (p.trail = (p.trail || 0) + sp * dt) > .3) { p.trail = 0; fx.smear(p.p1.x, ground(p.p1.x, p.p1.z), p.p1.z, Math.atan2(v.x, v.z), .34 + Math.random() * .25); } }
          p.rest = low && sp < .35 && Math.hypot(w.x, w.y, w.z) < .8 ? p.rest + dt : 0; if (p.rest > .25 || p.t > 5) { p.frozen = true; p.body.setLinvel({ x: 0, y: 0, z: 0 }, false); p.body.setAngvel({ x: 0, y: 0, z: 0 }, false); p.body.setEnabled(false); p.p0.copy(p.p1); p.q0.copy(p.q1); } }
        const far = Math.hypot(p.p1.x - me.x, p.p1.z - me.z);
        if (p.hp <= 0) { if (!p.pooled && p.limp >= 1) { p.pooled = true; fx.pool(p.p1.x, ground(p.p1.x, p.p1.z), p.p1.z, 2.5 + Math.random() * .9); } if (p.t > 16 && far > 50 || p.t > 60) { if (p.role === 'cop') { p.state = 'off'; p.body.setEnabled(false); } else if (p.role === 'clerk') goHome(p); else spawn(p, me, 50, 135, look); } }
        else if (p.t > 3.6 + p.reflex * 4 && p.role === 'clerk') goHome(p); else if (p.t > 3.6 + p.reflex * 4) { p.state = 'walk'; p.body.setEnabled(false); p.x = p.p1.x; p.z = p.p1.z; [p.x, p.z] = push(p.x, p.z, .3); p.y = ground(p.x, p.z); p.panic = 8; p.stun = 1.25; p.rise = 0; const u = new THREE.Vector3(0, 1, 0).applyQuaternion(p.q1); p.yaw = Math.atan2(u.x, u.z); }
        continue;
      }
      p.bumped -= dt; p.stun -= dt; if (p.rise !== undefined && (p.rise += dt / 1.2) > 1) p.rise = undefined; if (p.flinch !== undefined && (p.flinch += dt / .42) > 1) p.flinch = undefined; p.panic = Math.max(0, p.panic - dt);
      if (p.role === 'clerk') { p.clock += dt; let dy = p.face - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.yaw += dy * Math.min(1, dt * 6); const act = p.panic > 1 && !p.act ? 'cower' : p.act || 'idle'; for (const k of ['idle', 'handsup', 'bagfill', 'give', 'cower']) p.mix[k] = (p.mix[k] ?? (k === 'idle' ? 1 : 0)) + ((k === act ? 1 : 0) - (p.mix[k] ?? 0)) * Math.min(1, dt * 7); continue; }
      if (p.role === 'civ' && Math.hypot(p.x - me.x, p.z - me.z) > 165) { spawn(p, me, 60, 135, look); continue; }
      let fx_ = 0, fz_ = 0, scare = false, gone = false;
      for (const c of cars) {
        const dx = p.x - c.pos.x, dz = p.z - c.pos.z, d2 = dx * dx + dz * dz; if (d2 > 500) continue;
        const sp = Math.hypot(c.vel.x, c.vel.z), along = dx * c.f.x + dz * c.f.z, side = dx * c.f.z - dz * c.f.x, dy = p.y - c.pos.y, ex = c.hw + .24 - Math.abs(side), ez = c.hl + .24 - Math.abs(along);
        if (ex > 0 && ez > 0 && dy > -1.7 && dy < 1.6) {
          const toward = sp > .5 ? (dx * c.vel.x + dz * c.vel.z) / (Math.hypot(dx, dz) || 1) : 0;
          if (sp > 4.5 && toward > 1) { const kill = sp > 10; p.hp = kill ? 0 : Math.max(8, p.hp - 45); if (kill || sp > 7) { fx.blood(p.x, p.y + 1, p.z, c.vel.x, c.vel.z, kill ? 26 : 9); fx.spill(p.x, ground(p.x, p.z), p.z, c.vel.x, c.vel.z, kill ? 13 : 4, kill ? 1.6 : .7); } const s = (Math.random() - .5) * sp * .5; fall(p, c.vel.x * .85 + c.vel.z / sp * s, 2 + Math.min(8, sp * .23), c.vel.z * .85 - c.vel.x / sp * s, .5); onHit(p, c, sp, kill ? 'kill' : 'knock'); gone = true; break; }
          if (sp > 1.2 && p.bumped <= 0) { p.bumped = 1.2; p.panic = Math.max(p.panic, 2.5); onHit(p, c, sp, 'bump'); }
          if (ex < ez) { const s = Math.sign(side || 1) * ex; p.x += c.f.z * s; p.z -= c.f.x * s; } else { const s = Math.sign(along || 1) * ez; p.x += c.f.x * s; p.z += c.f.z * s; } continue; // solid: slide out of the car
        }
        if (sp > 4 && !c.lawful) { const ahead = (dx * c.vel.x + dz * c.vel.z) / sp, miss = (dx * c.vel.z - dz * c.vel.x) / sp; if (ahead > -2 && ahead < 2 + sp * p.reflex && Math.abs(miss) < 2.3) { scare = true; const s = Math.sign(miss || 1); fx_ += c.vel.z / sp * s + c.vel.x / sp * .3; fz_ += -c.vel.x / sp * s + c.vel.z / sp * .3; } }
      }
      if (gone || p.role === 'cop') continue;
      const w = walk[p.to]; let gx = w.x + p.off[0] - p.x, gz = w.z + p.off[1] - p.z, l = Math.hypot(gx, gz) || 1, v = p.panic ? 3.9 : p.pace;
      if (l < .9) advance(p); let sx = gx / l, sz = gz / l;
      if (p.cross && !p.panic) { const a = walk[p.from], b = walk[p.to], t = ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / 302; if (t < .12 && !safeToCross(p.cross === 'ns', time)) v = 0; else v = 1.6; } // wait for the light
      if (scare) { const q = Math.hypot(fx_, fz_) || 1; sx = fx_ / q; sz = fz_ / q; v = 3.4; }
      else if (v) for (const c of cars) { // walk round parked or slow cars instead of into them
        const nx = p.x + sx * 1.5 - c.pos.x, nz = p.z + sz * 1.5 - c.pos.z; if (nx * nx + nz * nz > 30) continue; const al = nx * c.f.x + nz * c.f.z, si = nx * c.f.z - nz * c.f.x; if (Math.abs(al) > c.hl + .6 || Math.abs(si) > c.hw + .6) continue;
        const px = p.x - c.pos.x, pz = p.z - c.pos.z, pa = px * c.f.x + pz * c.f.z, ps = px * c.f.z - pz * c.f.x; if (Math.hypot(c.vel.x, c.vel.z) > 2) { if (!p.panic) v = 0; break; }
        if (Math.abs(ps) > c.hw) { const g = Math.sign(sx * c.f.x + sz * c.f.z + pa * .05 || 1), k = Math.sign(ps) * .25; sx = c.f.x * g + c.f.z * k; sz = c.f.z * g - c.f.x * k; } else { const g = Math.sign(sx * c.f.z - sz * c.f.x + ps * .3 || 1), k = Math.sign(pa) * .25; sx = c.f.z * g + c.f.x * k; sz = -c.f.x * g + c.f.z * k; } break;
      }
      if (p.stun > 0) v = 0; if (p.role === 'civ' && !scare) { if (p.panic > 1 && p.timid && !p.hiding && Math.random() < dt * .7) p.hiding = 3 + Math.random() * 3; if (p.hiding > 0) { p.hiding -= dt; v = 0; if (p.panic <= 0) p.hiding = 0; } if (!p.panic && !p.cross) { if (p.pause > 0) { p.pause -= dt; v = 0; } else if (Math.random() < dt * .012) p.pause = 4 + Math.random() * 7; } } if (p.side > 0) { p.side -= dt; [sx, sz] = [sx * .3 - sz * p.dodge, sz * .3 + sx * p.dodge]; }
      p.vel = p.vel ?? 0; p.vel += Math.max(-9 * dt, Math.min(5.5 * dt, v - p.vel)); if (p.stun > 0) p.vel = 0; v = p.vel < .06 ? 0 : p.vel; // speed up and slow down like a person
      const ox = p.x, oz = p.z; p.x += sx * v * dt; p.z += sz * v * dt; let hit; [p.x, p.z, hit] = push(p.x, p.z, .3);
      for (const i of items) { const dx = p.x - i.p1.x, dz = p.z - i.p1.z, m = .34 + (i.type === 'crate' ? .55 : .34); if (dx * dx + dz * dz < m * m && Math.abs(i.p1.y - p.y - .4) < .9) { const d = Math.hypot(dx, dz) || .01; p.x += dx / d * (m - d); p.z += dz / d * (m - d); hit = true; } }
      if (foot) { const dx = p.x - foot.x, dz = p.z - foot.z, d = Math.hypot(dx, dz) || .01; if (d < .62 && Math.abs(foot.y - p.y) < 1.5) { p.x += dx / d * (.62 - d); p.z += dz / d * (.62 - d); } }
      for (const o of list) if (o !== p && o.state === 'walk') { const dx = p.x - o.x, dz = p.z - o.z, d = dx * dx + dz * dz; if (d < .3 && d > 1e-6) { const q = Math.sqrt(d); p.x += dx / q * (.55 - q) * .3; p.z += dz / q * (.55 - q) * .3; } }
      const went = Math.hypot(p.x - ox, p.z - oz); if (v && hit && went < v * dt * .55) { p.stuck += dt; if (p.stuck > .25 && !(p.side > 0)) { p.side = .9; p.dodge = p.dodge === 1 && p.stuck > 1.2 ? -1 : p.dodge || (Math.random() < .5 ? 1 : -1); } if (p.stuck > 5) { [p.to, p.from] = [p.from, p.to]; p.stuck = 0; p.dodge = 0; } } else p.stuck = Math.max(0, p.stuck - dt * .5);
      p.run += (THREE.MathUtils.smoothstep(v, 1.9, 3.2) - p.run) * Math.min(1, dt * 6); p.moving += (Math.min(1, v / 1.05) - p.moving) * Math.min(1, dt * 8);
      if (v) { let dy = Math.atan2(sx, sz) - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); p.turn = (p.turn || 0) + (Math.max(-6, Math.min(6, dy * 7)) - (p.turn || 0)) * Math.min(1, dt * 10); p.yaw += Math.abs(p.turn * dt) > Math.abs(dy) ? dy : p.turn * dt; } p.speed = went / Math.max(dt, 1e-4); p.phase += (v ? Math.min(v, p.speed + .2) : 0) * dt / ((v > 2.5 ? figs.stride.panic : figs.stride[p.gait]) * p.scale); p.clock = (p.clock || 0) + dt; p.y += (ground(p.x, p.z) - p.y) * Math.min(1, dt * 14);
    }
  }
  const M = new THREE.Matrix4(), L = new THREE.Matrix4().makeTranslation(0, -.9, 0), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), look3 = new THREE.Vector3();
  function draw(a, camera, gun) {
    camera.getWorldDirection(look3);
    for (const p of list) {
      if (p.state === 'off') continue; const down = p.state === 'down', px = down ? p.p1.x : p.x, pz = down ? p.p1.z : p.z, dx = px - camera.position.x, dz = pz - camera.position.z, d = Math.hypot(dx, dz);
      if (d > (p.role === 'clerk' ? 42 : 150) || d > 14 && dx * look3.x + dz * look3.z < d * .1) continue; S.setScalar(p.scale); const far = d > 17 * api.detail;
      if (down) { M.compose(P.lerpVectors(p.p0, p.p1, a), Q.slerpQuaternions(p.q0, p.q1, a), S).multiply(L); const k = p.limp * p.limp * (3 - 2 * p.limp); figs.add(p.kind, M, p.pal, 0, [['flail', p.t * .8 + p.phase, 1 - k], [p.lie, 0, k, true]], null, far); continue; }
      M.compose(P.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.yaw), S); if (p.role === 'clerk') { const s = Object.values(p.mix).reduce((a, b) => a + b, 0) || 1, rate = { idle: .32, handsup: 1.5, bagfill: 1, give: 1, cower: 1.6 }; figs.add(p.kind, M, p.pal, 0, s === 1 && !Object.keys(p.mix).length ? [['idle', p.clock * .32, 1]] : Object.entries(p.mix).map(([k, w]) => [k, p.clock * rate[k], w / s, k === 'give']), p.flinch !== undefined ? [['flinch', p.flinch * 11, Math.sin(Math.PI * Math.min(1, p.flinch * 1.15)), false, 0]] : null, far); continue; }
      const m = p.moving, r = p.run, arm = p.role === 'cop';
      const still = 1 - m, up = p.rise !== undefined ? 1 - THREE.MathUtils.smoothstep(p.rise, .82, 1) : 0, hide = p.hiding > 0 ? 1 : 0; p.hid = (p.hid || 0) + (hide - (p.hid || 0)) * .14; const h = p.hid * (1 - up), rest = (1 - up) * (1 - h), call = p.phone && p.pause > 0 && !p.panic ? 1 : 0; p.call = (p.call || 0) + (call - (p.call || 0)) * .1;
      const over = []; if (arm) { p.aimW = (p.aimW || 0) + ((p.aim ? 1 : 0) - (p.aimW || 0)) * .16; if (p.aimW > .02) over.push(['aim1', 0, p.aimW, false, 0]); } if (p.flinch !== undefined) over.push(['flinch', p.flinch * 11, Math.sin(Math.PI * Math.min(1, p.flinch * 1.15)), false, 0]);
      const row = figs.add(p.kind, M, p.pal, 0, [['getup', (p.rise ?? 1) * 27, up, true], ['cower', (p.clock || 0) * 1.6, h], ['idle', (p.clock || 0) * .32, still * rest * (1 - p.call)], ['phone', (p.clock || 0) * .3, still * rest * p.call], [p.gait || 'walk', p.phase, m * (1 - r) * rest], [arm ? 'jog' : 'panic', p.phase, m * r * rest]], over.length ? over : null, far); if (arm && row !== undefined) gun(row, M, 'aim1', 'pistol');
    }
  }
  // Pulled out of a car: someone far away takes the driver's place and lands on the street next to it
  function pull(kind, pal, x, z, yaw, dx, dz, dead, me) {
    let best = null, bd = 30; for (const p of list) if (p.role === 'civ' && p.state === 'walk' && !p.shop) { const d = Math.hypot(p.x - me.x, p.z - me.z) + (p.kind === kind ? 200 : 0); if (d > bd) { bd = d; best = p; } } if (!best) return null; const p = best;
    spawn(p, me, 0, 40); [p.x, p.z] = push(x, z, .3); p.y = ground(p.x, p.z); p.yaw = yaw; if (p.kind === kind && pal) p.pal = pal; let n = 0, nd = 1e9; walk.forEach((w, i) => { const d = Math.hypot(w.x - p.x, w.z - p.z); if (d < nd) { nd = d; n = i; } }); p.to = n; p.from = walk[n].n[0].to; p.cross = null; fall(p, dx * 2.6, 1.6, dz * 2.6, .5); if (dead) p.hp = 0; return p;
  }
  const api = { list, spawn, hurt, pull, addStatic, fright, onDeath: null, detail: 1, limit: N,
    setLimit(n, me) { api.limit = n; list.forEach((p, i) => { if (p.role !== 'civ') return; if (i >= n) { p.state = 'off'; p.body.setEnabled(false); } else if (p.state === 'off') spawn(p, me, 40, 135); }); }, fall, update, draw, capture() { for (const p of list) if (p.state === 'down' && !p.frozen) { p.p0.copy(p.p1); p.q0.copy(p.q1); rag(p); } },
    // nearest person along a ray, standing or knocked down but alive
    ray(o, d, max, skip) { let best = null, bt = max; const h = Math.hypot(d.x, d.z) || 1e-6; for (const p of list) { if (p.state === 'down' && p.hp > 0 && p !== skip) { const X = p.p1.x - o.x, Y = p.p1.y - o.y, Z = p.p1.z - o.z, t = X * d.x + Y * d.y + Z * d.z; if (t > 0 && t < bt + .2 && Math.hypot(X - d.x * t, Y - d.y * t, Z - d.z * t) < .5) { bt = t; best = { p, t, head: false }; } continue; } if (p.state !== 'walk' || p === skip) continue; const dx = p.x - o.x, dz = p.z - o.z, t = (dx * d.x + dz * d.z) / (h * h), m = Math.hypot(dx - d.x * t, dz - d.z * t); if (t < 0 || t - .2 > bt || m > .32) continue; const y = o.y + d.y * t - p.y; if (y < 0 || y > 1.85) continue; bt = t; best = { p, t, head: y > 1.48 && m < .2 }; } return best; },
    begin(me) { list.forEach((p, i) => { if (p.role !== 'civ') return; if (i < api.limit) spawn(p, me, 14, 130); else p.state = 'off'; }); }, reset(me) { for (const p of list) { if (p.role === 'cop') { p.state = 'off'; p.body.setEnabled(false); } else if (p.role === 'clerk') goHome(p); else if (p.state === 'down') spawn(p, me, 20, 130); } } };
  return api;
}
