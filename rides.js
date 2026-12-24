// Any car can be yours: what a stolen car looks like, and the cars you leave standing in the street.
import * as THREE from 'three';
import { AXLE, WHEEL_R } from './physics.js';
import { makeDresser, STANDARD } from './garage.js';

// Puts the right paint, parts and police livery on a light car model
export function makeRider(kit, cars) {
  return {
    make() { const model = cars.makeGuest(); return { model, dress: makeDresser(kit, model), kits: {}, big: 1, lift: 0 }; },
    wear(c, t, look) {
      c.dress(t.mine ? look : t.look || { paint: '#' + t.paint.toString(16).padStart(6, '0') }); for (const k in c.kits) c.kits[k].visible = false;
      if (t.kit) { const m = c.kits[t.kit] ??= new THREE.Mesh(kit.geo[t.kit], kit.plain); if (!m.parent) { m.castShadow = true; c.model.shell.add(m); } m.visible = true; }
      cars.policeSkin(c.model, !!t.police); c.big = t.wheel || 1; c.lift = t.lift || 0; c.model.wheels.forEach(w => { w.hub.scale.setScalar(c.big); w.hub.position.y = WHEEL_R * c.big; }); c.model.shell.position.y = c.lift;
    },
  };
}
export const stolenRide = (tint, taxi, toys) => { const paint = '#' + tint.getHexString(), t = taxi && toys.find(q => q.id === 'taxi'); return { id: 'stolen', stolen: true, name: taxi ? 'Taxi' : 'Stolen smart', paint: tint.getHex(), look: { ...STANDARD, paint }, kit: taxi ? 'taxikit' : undefined, top: 145, power: 1.1, grip: 1, i: t ? t.i : 0 }; };

const MAX = 5;
export function makeLot(phys, rider, mycar) {
  const { R, world } = phys, list = [], pool = [], Q = new THREE.Quaternion();
  const drop = c => { list.splice(list.indexOf(c), 1); world.removeRigidBody(c.body); c.g.model.group.visible = false; pool.push(c.g); };
  return { list,
    // Leave a car where it stands
    leave(ride, p, q, v, home = false) { // home: parked at the police station, always there
      if (p.y < -1) return; while (!home && list.filter(c => !c.home).length >= MAX) drop(list.filter(c => !c.ride.mine && !c.home).sort((a, b) => b.p.distanceTo(p) - a.p.distanceTo(p))[0] || list.find(c => !c.home));
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + .03, p.z).setRotation(q).setLinvel(v.x, 0, v.z).setLinearDamping(.5).setAngularDamping(1.5).setAdditionalMassProperties(860, { x: 0, y: .22, z: 0 }, { x: 760, y: 820, z: 520 }, { x: 0, y: 0, z: 0, w: 1 }));
      for (const [x, y, z, cy, cz] of [[.78, .38, 1.4, .72, 0], [.62, .3, .85, 1.3, -.25]]) world.createCollider(R.ColliderDesc.roundCuboid(x - .1, y - .1, z - .1, .1).setTranslation(0, cy, cz).setDensity(0).setFriction(.3).setRestitution(.12).setCollisionGroups(0x0004ffff), body);
      for (const x of [-1, 1]) for (const z of [-1, 1]) world.createCollider(R.ColliderDesc.ball(WHEEL_R).setTranslation(x * .62, WHEEL_R, z * AXLE).setDensity(0).setFriction(.7).setCollisionGroups(0x00100021), body);
      const g = pool.pop() || rider.make(); rider.wear(g, ride, mycar()); g.model.group.visible = true; list.push({ ride, home, body, g, p: new THREE.Vector3(p.x, p.y, p.z), yaw: 0 });
    },
    drop, forget(f) { for (const c of [...list]) if (f(c.ride)) drop(c); }, clear() { for (const c of [...list]) if (!c.home) drop(c); },
    update(eye) { for (const c of [...list]) { const p = c.body.translation(), q = c.body.rotation(); if (p.y < -3) { drop(c); continue; } c.p.set(p.x, p.y, p.z); c.yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); const G = c.g.model.group; G.visible = eye.distanceTo(c.p) < 260; G.position.copy(c.p); G.position.y += .02; G.quaternion.copy(Q.set(q.x, q.y, q.z, q.w)); c.g.model.cop?.flash(0, false, 0); } },
    boxes() { return list.map(c => ({ pos: c.p, vel: c.body.linvel(), f: { x: Math.sin(c.yaw), z: Math.cos(c.yaw) }, hw: .78, hl: 1.47 })); },
  };
}
