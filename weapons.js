// The guns: how each behaves, what you carry, and what shots hit.
import * as THREE from 'three';
import { pickups, ground } from './world.js';
export const GUNS = [
  { id: 'fist', name: 'Fists', grip: null, dmg: 34, wait: .36, auto: true },
  { id: 'pistol', name: 'Glock 18C', grip: 'aim1', dmg: 28, wait: .085, auto: true, spread: .013, mag: 17, more: 68, range: 90, kick: .009, muzzle: [0, .042, .15], big: 1 },
  { id: 'revolver', name: 'Python revolver', grip: 'aim1', dmg: 80, wait: .5, spread: .007, mag: 6, more: 24, range: 110, kick: .035, muzzle: [0, .048, .245], big: 1.4 },
  { id: 'smg', name: 'MP5', grip: 'aimL', dmg: 20, wait: .07, auto: true, spread: .026, mag: 32, more: 128, range: 70, kick: .008, muzzle: [0, .033, .395], big: .9 },
  { id: 'shotgun', name: '870 shotgun', grip: 'aimL', dmg: 19, wait: .8, spread: .055, pellets: 9, mag: 6, more: 24, range: 38, kick: .05, muzzle: [0, .046, .69], big: 1.8 },
  { id: 'rifle', name: 'AK-47', grip: 'aimL', dmg: 34, wait: .1, auto: true, spread: .014, mag: 30, more: 120, range: 140, kick: .011, muzzle: [0, .036, .6], big: 1.2 },
  { id: 'sniper', name: 'AWM sniper', grip: 'aimL', dmg: 140, wait: 1.2, spread: .001, mag: 5, more: 15, range: 400, kick: .06, muzzle: [0, .042, .93], big: 1.6, zoom: 14 },
  { id: 'rocket', name: 'Rocket launcher', grip: 'aimR', dmg: 0, wait: 1.1, spread: .004, mag: 1, more: 5, range: 300, kick: .05, muzzle: [-.02, .12, .5], big: 2, rocket: true },
];
// Small enough to fire with one hand from the driver's seat
export const SMALL = ['pistol', 'revolver', 'smg'];
// Who made the weapon models
const CC = 'CC Attribution', SK = 'https://sketchfab.com/3d-models/';
export const CREDITS = [
  ['Glock 18C', 'Glock 18C', 'HorsetPol', 'Sketchfab Free Standard', SK + 'none-3e36ad594fa94a5caa71825ebd28eaea'],
  ['Python revolver', 'Low-Poly Python Revolver', 'notcplkerry', CC, SK + 'low-poly-python-revolver-80be25747ad244e198b889a40e55cec7'],
  ['MP5', 'MP5', 'LÉONARDO S2 (mikeyxpc)', CC, SK + 'mp5-744306effe634be99e390d91ff90e6f3'],
  ['870 shotgun', '870 MCS Shotgun', 'FelipeMSX', CC, SK + '870-mcs-shotgun-8fa7d482920e4eda8648766fb38596c0'],
  ['AK-47', 'AK-47 Classic Assault Rifle Kalashnikov', 'Márcio Costa', CC, SK + 'ak-47-classic-assault-rifle-kalashnikov-cf9c771eb89a47f797f55e6520f50cb6'],
  ['AWM sniper', 'AWM AWP', 'Joker Boss', CC, SK + 'awm-awp-81b77123321f471f95c20aa56c02c784'],
  ['Rocket launcher', 'Low Poly Weapons', 'Gunnar Correa', CC, SK + 'low-poly-weapons-2883d7fe0c9847fbb2e441ccc79e0e75'],
];
export const byId = Object.fromEntries(GUNS.map((g, i) => [g.id, { ...g, i }]));
byId.toy = { id: 'toy', name: 'Toy car', grip: 'aim1', dmg: 0, wait: 1.2, muzzle: [0, 0, .2], big: 0, i: 0 };

export function makeArmoury(scene, kit) {
  const S = { own: { fist: {}, toy: {}, pistol: { mag: 17, left: Infinity } }, gun: 'fist', last: 'pistol', wait: 0, reload: 0 };
  Object.defineProperty(S, 'def', { get: () => byId[S.gun] });
  const inst = {}; for (const g of GUNS) if (g.id !== 'fist') { const m = inst[g.id] = new THREE.InstancedMesh(kit.geo[g.id], kit.skins[g.id] || kit.plain, 12); m.castShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); }
  const ring = new THREE.InstancedMesh(new THREE.RingGeometry(.52, .66, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: .85, side: THREE.DoubleSide }), Math.max(1, pickups.length)); ring.count = pickups.length; ring.frustumCulled = false; scene.add(ring);
  const spots = pickups.map(p => ({ ...p, y: ground(p.x, p.z), back: 0 })), M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  const missile = new THREE.Mesh(kit.geo.missile, kit.plain); missile.visible = false; scene.add(missile); let shot = null;
  return Object.assign(S, {
    spots,
    select(id) { if (!S.own[id] || S.gun === id) return false; if (S.gun !== 'fist' && S.gun !== 'toy') S.last = S.gun; S.gun = id; S.reload = 0; S.wait = .15; return true; },
    begin() { for (const k in inst) inst[k].count = 0; }, show(id, m) { const q = inst[id]; if (q && q.count < 12) q.setMatrixAt(q.count++, m); },
    end() { for (const k in inst) if (inst[k].count) inst[k].instanceMatrix.needsUpdate = true; },
    floor(dt, t, me, eye, got) { spots.forEach((s, i) => { s.back -= dt; const d = Math.hypot(s.x - me.x, s.z - me.z); if (s.back > 0 || Math.hypot(s.x - eye.x, s.z - eye.z) > 160) { ring.setMatrixAt(i, hide); } else { ring.setMatrixAt(i, M.makeTranslation(s.x, s.y + .04, s.z)); const g = byId[s.gun], k = s.gun === 'pistol' || s.gun === 'revolver' ? 2.4 : 1.35; S.show(s.gun, M.compose(P.set(s.x, s.y + .95 + Math.sin(t * 2 + i) * .08, s.z), Q.setFromEuler(E.set(0, t * 1.4 + i, 0)), V.setScalar(k))); }
      if (s.back <= 0 && d < 1.7 && Math.abs(me.y - s.y) < 2) { s.back = 45; const g = byId[s.gun], fresh = !S.own[s.gun]; if (fresh) S.own[s.gun] = { mag: g.mag, left: g.more }; else S.own[s.gun].left += g.more; got(g, fresh); } }); ring.instanceMatrix.needsUpdate = true; },
    launch(o, d) { shot = { p: o.clone(), d: d.clone(), t: 0 }; missile.visible = true; },
    fly(dt, hits, boom, trail) { if (!shot) return; shot.t += dt; const L = 46 * dt, h = hits(shot.p, shot.d, L + .3); if (h !== null || shot.t > 5) { const p = shot.p.addScaledVector(shot.d, h ?? 0); shot = null; missile.visible = false; boom(p); return; } shot.p.addScaledVector(shot.d, L); missile.position.copy(shot.p); missile.lookAt(P.copy(shot.p).add(shot.d)); trail(shot.p); },
    reset() { for (const k in S.own) if (byId[k].mag) { S.own[k].mag = byId[k].mag; } S.reload = 0; },
  });
}
