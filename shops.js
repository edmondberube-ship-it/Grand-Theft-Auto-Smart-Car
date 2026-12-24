// Money, the toy car shop, toy cars that grow into real ones, and the supermarkets you can rob.
import * as THREE from 'three';
import { tintedMesh } from './kit.js';
import { shops, inside, shopAt, ground, push, onLand } from './world.js';
import { AXLE, TRACK, WHEEL_R } from './physics.js';
import { pick } from './figures.js';
import { GUNS, byId } from './weapons.js';
import { OUTFIT, tidy } from './look.js';
import { makeDresser, makeSaves, STANDARD, MENU, valid, priceOf } from './garage.js';

// top km/h, power and grip compare with the standard car
export const TOYS = [
  { id: 'mine', name: 'My smart', price: 0, paint: 0xffffff, mine: true, top: 135, power: 1, grip: 1 },
  { id: 'red', name: 'Cherry', price: 80, paint: 0xc4170f, top: 140, power: 1.05, grip: 1 },
  { id: 'blue', name: 'Ocean', price: 80, paint: 0x1f54c4, top: 140, power: 1.05, grip: 1 },
  { id: 'taxi', name: 'City Taxi', price: 120, paint: 0xf5b50c, kit: 'taxikit', top: 145, power: 1.1, grip: 1 },
  { id: 'pizza', name: 'Pizza Runner', price: 160, paint: 0xf1ead8, kit: 'k_pizza', top: 150, power: 1.15, grip: 1.05 },
  { id: 'ice', name: 'Ice Cream', price: 160, paint: 0xf49bb6, kit: 'k_ice', top: 145, power: 1.15, grip: 1.05 },
  { id: 'bee', name: 'Bumblebee', price: 200, paint: 0xf7bd13, kit: 'k_bee', top: 155, power: 1.25, grip: 1.1 },
  { id: 'fire', name: 'Fire Rescue', price: 260, paint: 0xc0140c, kit: 'k_fire', top: 160, power: 1.35, grip: 1.1 },
  { id: 'off', name: 'Trail Boss', price: 320, paint: 0x5c6e33, kit: 'k_off', top: 150, power: 1.5, grip: 1.3, lift: .1, wheel: 1.22 },
  { id: 'race', name: 'Racer 7', price: 400, paint: 0x1a49c0, kit: 'k_race', top: 190, power: 1.7, grip: 1.3 },
  { id: 'flame', name: 'Hot Rod', price: 480, paint: 0x1c1c20, kit: 'k_flame', top: 185, power: 1.9, grip: 1.15, flames: [[.62, .5, -.9], [-.62, .5, -.9]], voice: { pitch: .8, gain: 1.2, whine: 0 } },
  { id: 'royal', name: 'Royal VIP', price: 600, paint: 0xe9ad2c, kit: 'k_crown', top: 180, power: 1.7, grip: 1.25 },
  { id: 'rocket', name: 'Rocket', price: 750, paint: 0xe4e6ea, kit: 'k_rocket', top: 230, power: 2.2, grip: 1.3, flames: [[.98, .78, -1.45], [-.98, .78, -1.45]], jet: true, voice: { pitch: 1.3, gain: .9, whine: .04 } },
  { id: 'hellcat', name: 'Hellcat Smart', price: 1000, paint: 0xa30d10, kit: 'k_hell', top: 260, power: 2.7, grip: 1.45, flames: [[.34, .27, -1.62], [-.34, .27, -1.62]], burnout: true, voice: { pitch: .62, gain: 1.7, whine: .075 }, special: true },
  { id: 'police', name: 'Police car', price: 0, paint: 0xffffff, top: 180, power: 1.6, grip: 1.25, police: true, stolen: true }, // only by stealing one
].map((t, i) => ({ ...t, i, colour: new THREE.Color(t.paint) }));
export const toyById = Object.fromEntries(TOYS.map(t => [t.id, t]));
const LIKE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], SPOTS = [[-6, 3], [-6, 1], [-6, -1], [-6, -3], [-4.2, -4.05], [-2.1, -4.05], [0, -4.05], [2.1, -4.05], [6, 3.2], [6, 2.1], [6, 1], [6, -.1]]; // where each toy stands in the shop
const SC = .26, HERO = .62; // toy sizes on show

export function makeShops(scene, kit, model, people, phys, fx, sound, police, cars, arms) {
  const mk = (g, m = kit.plain) => { const o = new THREE.Mesh(kit.geo[g], m); o.castShadow = o.receiveShadow = true; return o; }, glass = new THREE.MeshStandardMaterial({ color: 0x9fc0c8, roughness: .05, metalness: .1, transparent: true, opacity: .16, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide });
  const toy = shops[0], built = shops.map(s => { const g = new THREE.Group(); g.position.set(s.x, .15, s.z); g.rotation.y = s.yaw; const near = mk(s.model), panes = mk(s.model + 'G', glass); panes.castShadow = false; panes.renderOrder = 7; if (panes.geometry) g.add(near, panes); let far = null; if (s.sign) g.add(mk(s.sign)); if (kit.geo[s.model + 'Far']) { g.add(far = mk(s.model + 'Far')); far.visible = false; } scene.add(g); return { s, g, near, panes, far }; });
  // The giant toy on the roof
  const roof = new THREE.Group(), key = mk('k_key'), big = tintedMesh(kit, 'smart1', 1), bw = tintedMesh(kit, 'swheel1', 4), I = new THREE.Matrix4(), W = new THREE.Matrix4(); big.setMatrixAt(0, I); big.tint.setXYZ(0, .8, .02, .012); [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([x, z], k) => bw.setMatrixAt(k, W.makeRotationY(x > 0 ? 0 : Math.PI).setPosition(x * TRACK, WHEEL_R, z * AXLE))); key.position.set(0, .95, -1.35); key.rotation.x = -Math.PI / 2; roof.add(big, bw, key); roof.position.set(0, 5.25, -.1); roof.rotation.y = -.35; roof.scale.setScalar(1.15); built[0].g.add(roof);
  // The guns on the wall of the gun shops are the real models
  const racks = shops.filter(s => s.type === 'guns'), wall = []; { const RM = new THREE.Matrix4(), SM = new THREE.Matrix4(), HANG = [['rifle', -3.35, 3.0, 1.45], ['sniper', -.55, 3.0, 1.45], ['rocket', 2.55, 2.95, 1.35], ['shotgun', -3.35, 2.15, 1.45], ['smg', -.35, 2.15, 1.6], ['revolver', 2.0, 2.15, 1.9], ['pistol', 3.1, 2.15, 1.9], ['rifle', -3.35, 1.32, 1.45], ['shotgun', -.55, 1.32, 1.45], ['smg', 2.4, 1.32, 1.6]];
    for (const g of GUNS) { const L = HANG.filter(h => h[0] === g.id); if (!L.length) continue; const m = new THREE.InstancedMesh(kit.geo[g.id], kit.skins[g.id] || kit.plain, L.length * racks.length); let n = 0; for (const s of racks) for (const [, x, y, k] of L) { const [wx, wz] = inside(s, x, -4.98); m.setMatrixAt(n++, RM.makeRotationY(s.yaw + Math.PI / 2).scale(new THREE.Vector3(k, k, k)).setPosition(wx, .15 + y, wz)); } m.frustumCulled = false; scene.add(m); wall.push(m); } }
  const lamp = new THREE.PointLight(0xfff0d8, 0, 17, 1.3); scene.add(lamp);

  /* Toys on show, on the shelves and in your hand */
  const N = 18, fine = tintedMesh(kit, 'smart1', 5), body = tintedMesh(kit, 'smart2', N), wh = tintedMesh(kit, 'swheel2', N * 4), kits = {}; for (const t of TOYS) if (t.kit) { const m = kits[t.kit] = new THREE.InstancedMesh(kit.geo[t.kit], kit.plain, 4); m.frustumCulled = false; m.castShadow = true; scene.add(m); } scene.add(fine, body, wh);
  const mini = tintedMesh(kit, 'smart3', 84), o3 = new THREE.Object3D(); { let n = 0; const add = (lx, y, lz, yaw) => { const [x, z] = inside(toy, lx, lz); o3.position.set(x, .15 + y, z); o3.rotation.set(0, toy.yaw + yaw, 0); o3.scale.setScalar(.115); o3.updateMatrix(); mini.setMatrixAt(n, o3.matrix); const c = TOYS[1 + n * 5 % 13].colour; mini.tint.setXYZ(n++, c.r, c.g, c.b); }; for (const y of [1.79, 2.39, 2.99]) { for (let i = 0; i < 11; i++) add(-6.46, y, -3.5 + i * .7, Math.PI / 2 - .35); for (let i = 0; i < 11; i++) add(-4.6 + i * .72, y, -4.46, -.35); for (let i = 0; i < 6; i++) add(6.46, y, -.2 + i * .72, -Math.PI / 2 + .35); } mini.count = n; mini.castShadow = false; scene.add(mini); }
  const show = SPOTS.map(([lx, lz], k) => { const [x, z] = inside(toy, lx, lz); return { t: TOYS[LIKE[k]], x, z, y: .15 + .86, yaw: toy.yaw + (lx < -5 ? Math.PI / 2 : lx > 5 ? -Math.PI / 2 : 0) - .5, s: SC }; }); { const [x, z] = inside(toy, 0, .2); show.push({ t: toyById.hellcat, x, z, y: .15 + .5, yaw: 0, s: HERO, spin: true }); }
  let nf = 0, nb = 0, nw = 0; const M = new THREE.Matrix4(), WM = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), E = new THREE.Euler(), V = new THREE.Vector3();
  function putToy(t, m, close) { const g = close && nf < 5 ? fine : body; if (g === body && nb >= N) return; const i = g === fine ? nf++ : nb++; g.setMatrixAt(i, m); g.tint.setXYZ(i, t.colour.r, t.colour.g, t.colour.b); const ws = t.wheel || 1; for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { WM.makeRotationY(x > 0 ? 0 : Math.PI).setPosition(x * TRACK, WHEEL_R, z * AXLE); if (ws > 1) WM.scale(V.set(ws, ws, ws)); wh.setMatrixAt(nw++, WM.premultiply(m)); } const k = t.kit && kits[t.kit]; if (k && k.count < 4) k.setMatrixAt(k.count++, m); }

  /* Turning the car you drive into the toy you threw */
  const skin = {}; for (const t of TOYS) if (t.kit) { const m = skin[t.kit] || (skin[t.kit] = mk(t.kit)); m.visible = false; m.position.y = -0; model.shell.add(m); }
  const dress = makeDresser(kit, model);
  function become(t) { S.driving = t; const mine = t.mine ? dress(S.mycar) : (dress(t.look || { paint: '#' + t.paint.toString(16).padStart(6, '0') }), null); cars.policeSkin(model, !!t.police); for (const k in skin) skin[k].visible = k === t.kit; const q = mine || t; Object.assign(phys.car.spec, { top: q.top, power: q.power, grip: q.grip }); sound.voice = q.voice || { pitch: 1, gain: 1, whine: 0 }; }

  /* Cash lying about */
  const bills = new THREE.InstancedMesh(kit.geo.cash, kit.plain, 40), halo = new THREE.InstancedMesh(new THREE.RingGeometry(.30, .38, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x63e07c, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false }), 40), drops = []; bills.castShadow = true; bills.frustumCulled = halo.frustumCulled = false; scene.add(bills, halo);
  const bag = mk('moneybag'); bag.visible = false; scene.add(bag);

  /* Staff and shoppers */
  const staff = (s, lx, lz, yaw, o) => { const [x, z] = inside(s, lx, lz); return people.addStatic({ x, z, yaw: s.yaw + yaw, shop: s, ...o }); };
  staff(shops[1], 3.4, -4.6, -.5, { kind: 'man', shirt: 0xd96a14, pants: 0x2b3440, job: 'mechanic' }); staff(toy, 4.6, -3.2, 0, { kind: 'dad', shirt: 0xf3b92e, job: 'keeper' }); staff(toy, -2.6, -1.6, 2.8, { kind: 'teen', shirt: 0x3f7d57, job: 'shopper' });
  for (const [i, s] of shops.entries()) { // people behind the counters, and a customer in most shops
    if (s.type === 'guns') { staff(s, -.4, -3.85, 0, { kind: i % 2 ? 'dad' : 'man', shirt: 0x56602f, pants: 0x2a2c26, job: 'seller' }); staff(s, 4.1, .6, Math.PI / 2, { kind: 'tourist', shirt: 0x8a6a3c, job: 'shopper' }); }
    if (s.type === 'burger') { staff(s, -1.6, -2.5, 0, { kind: i % 2 ? 'teen' : 'woman', shirt: 0xc4281a, pants: 0x1c1d21, job: 'seller' }); staff(s, 2.4, -2.6, .3, { kind: 'man', shirt: 0xc4281a, pants: 0x1c1d21, job: 'seller' }); staff(s, 1.5, -.35, Math.PI, { kind: 'teen', shirt: 0x3f7d57, job: 'shopper' }); }
    if (s.type === 'hair') { staff(s, 4.1, -4.65, 0, { kind: 'woman', shirt: 0x147072, pants: 0x17181c, job: 'seller' }); staff(s, 3.45, .1, Math.PI / 2, { kind: 'dad', shirt: 0x147072, pants: 0x17181c, job: 'seller' }); staff(s, -2.6, 2.6, -Math.PI / 2, { kind: 'woman', shirt: 0xd9b08c, job: 'shopper' }); }
    if (s.type === 'police') { for (const [x, z, y] of [[-1.2, -2.35, 0], [1.3, -2.35, 0], [7.3, -1.7, 0], [3.9, 1.2, -1.2]]) staff(s, x, z, y, { kind: 'cop', shirt: 0x5f82b4, pants: 0x141b2e, job: 'officer' }); staff(s, -10, -4.2, .4, { kind: 'man', shirt: 0xe8751c, pants: 0xe8751c, job: 'prisoner' }); staff(s, -7.2, -4.0, -.3, { kind: 'dad', shirt: 0xe8751c, pants: 0xe8751c, job: 'prisoner' }); staff(s, -9.9, .2, Math.PI / 2, { kind: 'woman', shirt: 0x3f7d57, job: 'visitor' }); }
    if (s.type === 'clothes') { staff(s, 4.2, -4.4, 0, { kind: 'woman', shirt: 0x2a2438, pants: 0x17181c, job: 'seller' }); staff(s, -3.0, -1.0, 0, { kind: 'dress', shirt: 0xe88fa5, job: 'shopper' }); }
  }
  const tills = shops.filter(s => s.type === 'market').map((s, i) => { const clerk = staff(s, 6.4, 2.75, 0, { kind: i ? 'woman' : 'man', shirt: i ? 0xb02a20 : 0x1d7a3c, job: 'clerk' }); staff(s, -5.2, -1.4, Math.PI / 2, { kind: i ? 'tourist' : 'dress', shirt: i ? 0x5b7fb5 : 0xe88fa5, job: 'shopper' }); staff(s, 2.6, -3.4, -Math.PI / 2, { kind: i ? 'dress' : 'dad', shirt: i ? 0x8a5fa8 : 0x9aa0a6, job: 'shopper' }); const [dx, dz] = inside(s, s.door, s.d / 2 - .15), door = mk('shutter'); door.position.set(dx, 2.75, dz); door.rotation.y = s.yaw; door.visible = false; scene.add(door);
    const wall = phys.world.createCollider(phys.R.ColliderDesc.cuboid(1, 1.3, .12).setTranslation(dx, 1.45, dz)); wall.setEnabled(false); return { s, clerk, door, wall, closed: 0, drop: 0, step: 'open', t: 0, pointed: 0 }; });

  const S = { outfit: { ...OUTFIT }, wardrobe: new Set(), view: 1, cash: 0, hot: 0, mycar: { ...STANDARD }, bought: new Set(), owned: new Set(['mine']), sel: 'mine', driving: TOYS[0], drops, tills, show, bubble: null, offer: null, grow: 1, flying: null };
  const save = makeSaves(() => ({ cash: S.cash - S.hot, owned: [...S.owned], look: S.mycar, bought: [...S.bought], guns: Object.fromEntries(GUNS.filter(g => g.mag && g.id !== 'pistol' && arms.own[g.id]).map(g => [g.id, arms.own[g.id].mag + arms.own[g.id].left])), outfit: S.outfit, wardrobe: [...S.wardrobe] }), d => {
    if (Array.isArray(d.wardrobe)) for (const w of d.wardrobe.slice(0, 80)) if (typeof w === 'string' && w.length < 24) S.wardrobe.add(w);
    if (d.guns && typeof d.guns === 'object') for (const g of GUNS) { const n = d.guns[g.id]; if (g.mag && g.id !== 'pistol' && Number.isFinite(n) && !arms.own[g.id]) { const all = Math.max(0, Math.min(9999, n | 0)), mag = Math.min(g.mag, all); arms.own[g.id] = { mag, left: all - mag }; } }
    S.outfit = tidy(d.outfit, S.outfit);
    S.cash = Math.max(0, d.cash | 0); S.hot = 0; if (Array.isArray(d.owned)) for (const k of d.owned) if (toyById[k] && !toyById[k].stolen) S.owned.add(k); if (Array.isArray(d.bought)) for (const b of d.bought) if (typeof b === 'string' && valid(...b.split(':'))) S.bought.add(b);
    if (d.look) for (const m of MENU) if (typeof d.look[m.id] === 'string' && valid(m.id, d.look[m.id])) S.mycar[m.id] = d.look[m.id]; if (S.driving.mine) become(S.driving); S.onLoad?.();
  });
  const say = (who, text, t) => { S.bubble = { who, text, t }; };
  const drop = (x, y, z, amt) => { if (drops.length >= 40) drops.shift(); const a = Math.random() * 6.28; drops.push({ x, y: y + .9, z, vx: Math.cos(a) * 1.3, vy: 2.6, vz: Math.sin(a) * 1.3, amt, t: 0, yaw: a, rest: false }); };
  people.onDeath = p => { const down = p.state === 'down', x = down ? p.p1.x : p.x, z = down ? p.p1.z : p.z; drop(x, ground(x, z), z, p.role === 'cop' ? 40 + Math.round(Math.random() * 6) * 10 : 20 + Math.round(Math.random() * 8) * 10); };

  // An open spot for a car near here, clear of walls, traffic and you
  function room(x, z, me, cars) { for (let r = 0; r < 9; r += .7) for (let k = 0; k < (r ? 14 : 1); k++) { const a = k / 14 * 6.283, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r; if (!onLand(cx, cz) || push(cx, cz, 1.75)[2] || Math.hypot(cx - me.x, cz - me.z) < 2.5 || cars.some(c => Math.hypot(c.x - cx, c.z - cz) < 3.5)) continue; return [cx, cz]; } return null; }

  return Object.assign(S, {
    pay(n) { S.cash -= n; S.hot = Math.min(S.hot, S.cash); }, become, dress, drop, save, preview(look) { const q = dress(look); Object.assign(phys.car.spec, { top: q.top, power: q.power, grip: q.grip }); sound.voice = q.voice || { pitch: 1, gain: 1, whine: 0 }; },
    // The cart: what a new look still costs, and paying for all of it at once
    owe(k, v) { return v === S.mycar[k] || S.bought.has(k + ':' + v) ? 0 : priceOf(k, v); }, total(look) { return MENU.reduce((n, m) => n + S.owe(m.id, look[m.id]), 0); },
    buyLook(look) { const p = S.total(look); if (S.cash < p) return false; S.cash -= p; S.hot = Math.min(S.hot, S.cash); for (const m of MENU) { S.bought.add(m.id + ':' + S.mycar[m.id]); S.bought.add(m.id + ':' + look[m.id]); S.mycar[m.id] = look[m.id]; } save(); return true; }, ringUp(n, hot) { S.cash += n; if (hot) S.hot += n; save(); },
    lose() { const n = S.hot; S.cash -= n; S.hot = 0; save(); return n; }, keep() { const n = S.hot; S.hot = 0; save(); return n; },
    // On foot near a toy: what E would do
    look(player, dir) { S.offer = null; if (!player.on || player.dead || shopAt(player.x, player.z) !== toy) return null; let bd = .25; for (const s of show) { const dx = s.x - player.x, dz = s.z - player.z, d = Math.hypot(dx, dz), f = (dx * dir.x + dz * dir.z) / d; if (d < (s.spin ? 2.5 : 1.9) && f - d * .15 > bd - .3) { bd = f - d * .15 + .3; S.offer = s.t; } } return S.offer; },
    buy(t) { if (S.owned.has(t.id)) return 'owned'; if (S.cash < t.price) return 'poor'; S.cash -= t.price; S.hot = Math.min(S.hot, S.cash); S.owned.add(t.id); save(); return 'bought'; },
    toss(t, from, dir) { S.flying = { t, p: from.clone(), v: new THREE.Vector3(dir.x * 8.5, dir.y * 8.5 + 3.4, dir.z * 8.5), yaw: Math.atan2(dir.x, dir.z), spin: 0, age: 0 }; },
    fly(dt, player, cars, done) {
      const f = S.flying; if (!f) return; f.age += dt; f.spin += dt * 9; f.v.y -= 15 * dt; const l = f.v.length() * dt, d = V.copy(f.v).normalize(), h = phys.world.castRay(new phys.R.Ray(f.p, d), l + .15, true, phys.R.QueryFilterFlags.ONLY_FIXED); if (h && Math.abs(d.y) < .75 && f.p.y > ground(f.p.x, f.p.z) + .4) { f.v.x *= -.3; f.v.z *= -.3; } else f.p.addScaledVector(f.v, dt);
      if (f.p.y > ground(f.p.x, f.p.z) + .06 && f.age < 4) return; S.flying = null; if (shopAt(f.p.x, f.p.z)) return done('inside'); const r = room(f.p.x, f.p.z, player, cars); if (!r) return done('tight');
      const q = phys.car.body.translation(); for (let i = 0; i < 14; i++) fx.puff(q.x + (Math.random() - .5) * 2, q.y + .6, q.z + (Math.random() - .5) * 2, 0, 1, 0, 1, .7, [.85, .85, .86], .3); become(f.t); phys.place(r[0], r[1], f.yaw); S.grow = 0; for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28; fx.puff(r[0], ground(...r) + .3, r[1], Math.cos(a) * 4, .6 + Math.random() * 1.6, Math.sin(a) * 4, .8 + Math.random() * .6, .8, f.t.special ? [1, .55, .2] : [.95, .95, .97], .4); } done('landed', f.t);
    },
    size() { const g = S.grow - 1; return g >= 0 ? 1 : Math.max(.16, 1 + 3.6 * g ** 3 + 2.6 * g ** 2); }, // pops up a little too big, then settles
    isShut: s => tills.some(r => r.s === s && r.closed > 0), shut(p) { for (const r of tills) if (r.closed > 0 && r.wall.isEnabled()) { const [x, z] = inside(r.s, r.s.door, r.s.d / 2 + 1); if (Math.hypot(p.x - x, p.z - z) < 4) return `Closed after the robbery. Opens in ${Math.floor(r.closed / 60)}:${String(Math.floor(r.closed % 60)).padStart(2, '0')}`; } return ''; },
    // Robbed shops close for five minutes, once you are out of the door
    closing(dt, player) { for (const r of tills) { if (r.closed > 0) r.closed -= dt; const out = !player.on || shopAt(player.x, player.z) !== r.s && Math.hypot(player.x - r.door.position.x, player.z - r.door.position.z) > 1.5, down = r.closed > 0 && (r.wall.isEnabled() || out); if (down !== r.wall.isEnabled()) { r.wall.setEnabled(down); if (down) sound.burst(.35, 900, .7, 1, 1, 'bandpass'); } r.drop += ((down ? 1 : 0) - r.drop) * Math.min(1, dt * 3.5); r.door.visible = r.drop > .02; r.door.position.y = .15 + 2.62 * (1 - r.drop); r.door.scale.y = Math.max(.03, r.drop); if (r.closed <= 0 && r.step === 'empty' && r.t > 6) { r.step = 'open'; r.t = 0; r.clerk.act = null; } } },
    // aimed: the shop person your ready gun points at. Returns nothing; talks through on(event, data)
    rob(dt, player, aimed, on) {
      for (const r of tills) {
        const c = r.clerk, here = player.on && shopAt(player.x, player.z) === r.s, hit = aimed === c && here && !player.dead; r.t += dt; r.pointed = hit ? r.pointed + dt : 0; if (hit) r.last = 0; else r.last = (r.last ?? 9) + dt;
        if (here) c.face = Math.atan2(player.x - c.x, player.z - c.z) ; else c.face = c.home.yaw; const go = s => { r.step = s; r.t = 0; };
        if (c.state !== 'walk') { if (r.step !== 'open' && r.step !== 'empty') { bag.visible = false; go('open'); } continue; } if (here && (hit || r.step !== 'open' && r.step !== 'empty')) for (const p of people.list) if (p.shop === r.s && p !== c) p.panic = 4;
        if (r.step === 'open') { c.act = null; if (r.pointed > .3) { go('hands'); c.act = 'handsup'; say(c, 'Okay, okay! I’ll give you the money!', 2.4); sound.yelp(.3, 1); on('start', r); } }
        else if (r.step === 'hands') { if (r.t > 1.7) { go('fill'); c.act = 'bagfill'; } }
        else if (r.step === 'fill') { if (r.last > 3 && !r.warned) { r.warned = true; say(c, 'Are you still robbing me?', 1.8); } if (Math.floor(r.t * 2.2) !== r.tick) { r.tick = Math.floor(r.t * 2.2); sound.click(1500 + Math.random() * 900); } if (r.t > .5 && r.t < .6) say(c, 'I’m filling the bag, don’t shoot!', 2.6); if (r.t > 4.4) { go('give'); c.act = 'give'; say(c, 'Here, take it! Just go!', 2.4); } }
        else if (r.step === 'give') { if (r.t > .75) { go('toss'); r.from = [c.x + Math.sin(c.yaw) * .55, c.y + 1.2, c.z + Math.cos(c.yaw) * .55]; } }
        else if (r.step === 'toss') { if (r.t > .55) { bag.visible = false; const n = 400 + Math.round(Math.random() * 20) * 10; S.cash += n; S.hot += n; save(); c.act = 'handsup'; go('empty'); r.closed = 300; sound.coin(true); on('paid', { r, n }); } }
        else if (r.step === 'empty') { if (r.t > 3) c.act = here && r.t < 60 ? 'handsup' : null; if (r.pointed > .4 && r.t > 5 && !(S.bubble?.t > 0)) say(c, 'The till is empty! You took it all!', 2.2); }
        if (!here && ['hands', 'fill', 'give'].includes(r.step)) { bag.visible = false; r.warned = false; c.act = null; go('empty'); r.closed = 60; on('left', r); }
        // the bag, on the counter while it fills, then flying into your hands
        if (r.step === 'fill' || r.step === 'give') { bag.visible = true; const k = r.step === 'fill' ? .55 + .45 * Math.min(1, r.t / 4.2) : 1, f = r.step === 'give' ? Math.min(1, r.t * 2.5) : 0, rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), sx = Math.sin(c.yaw), sz = Math.cos(c.yaw); bag.position.set(c.x + sx * (.42 + .16 * f) + rx * .12 * (1 - f), c.y + 1.0 + .12 * f, c.z + sz * (.42 + .16 * f) + rz * .12 * (1 - f)); bag.scale.set(k, .7 + .3 * k, k); bag.rotation.y = c.yaw; }
        else if (r.step === 'toss') { const u = Math.min(1, r.t / .55); bag.scale.setScalar(1); bag.position.set(r.from[0] + (player.x - r.from[0]) * u, r.from[1] + (player.y + 1.1 - r.from[1]) * u + Math.sin(u * Math.PI) * .5, r.from[2] + (player.z - r.from[2]) * u); bag.rotation.y += dt * 8; }
      }
    },
    update(dt, clock, me, foot, eye, got, hand) {
      S.grow = Math.min(1, S.grow + dt / .75); if (S.bubble && (S.bubble.t -= dt) <= 0) S.bubble = null;
      let best = 1e9, bs = null; for (const b of built) { if (b.s.id === 'garage') b.g.visible = true; const d = Math.hypot(b.s.x - eye.x, b.s.z - eye.z); if (d < best) { best = d; bs = b.s; } if (b.far) { b.near.visible = b.panes.visible = d < 95 * S.view; b.far.visible = !b.near.visible; } b.g.visible = d < 420; } for (const m of wall) m.visible = racks.some(s => Math.hypot(s.x - eye.x, s.z - eye.z) < 45); lamp.intensity = best < 45 && !S.isShut(bs) ? 26 : 0; lamp.position.set(bs.x, 3.7, bs.z); key.rotation.z = clock * .9;
      // toys
      nf = nb = nw = 0; for (const k in kits) kits[k].count = 0; const dt_ = Math.hypot(toy.x - eye.x, toy.z - eye.z), inn = dt_ < 38; mini.visible = inn;
      if (hand) putToy(hand.t, hand.m, true); if (S.flying) { const f = S.flying; putToy(f.t, M.compose(P.copy(f.p), Q.setFromEuler(E.set(f.spin, f.yaw, 0, 'YXZ')), S3.setScalar(.2)), true); }
      if (inn) { const L = [...show].sort((a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z)); L.forEach((s, i) => { const hot = S.offer === s.t; putToy(s.t, M.compose(P.set(s.x, s.y + (hot ? .05 + .02 * Math.sin(clock * 5) : 0), s.z), Q.setFromAxisAngle(UP, s.spin ? clock * .5 : s.yaw + (hot ? clock * 1.2 : 0)), S3.setScalar(s.s * (hot && !s.spin ? 1.15 : 1))), i < 3 || s.spin); }); }
      for (const [m, n] of [[fine, nf], [body, nb], [wh, nw]]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; m.tint.needsUpdate = true; } for (const k in kits) { kits[k].visible = kits[k].count > 0; kits[k].instanceMatrix.needsUpdate = true; }
      // cash
      for (let i = drops.length; i--;) { const d = drops[i]; d.t += dt; if (!d.rest) { d.vy -= 13 * dt; d.x += d.vx * dt; d.z += d.vz * dt; d.y += d.vy * dt; [d.x, d.z] = push(d.x, d.z, .2); const g = ground(d.x, d.z) + .02; if (d.y < g) { d.y = g; if (d.vy < -2.5) { d.vy *= -.3; d.vx *= .5; d.vz *= .5; } else d.rest = true; } } if (d.t > .5 && Math.hypot(d.x - me.x, d.z - me.z) < (foot ? 1.25 : 2.1) && Math.abs(d.y - me.y) < 2) { drops.splice(i, 1); S.cash += d.amt; save(); sound.coin(false); got(d.amt); } else if (d.t > 120) drops.splice(i, 1); }
      drops.forEach((d, i) => { const up = d.rest ? .10 + .05 * Math.sin(clock * 3 + i) : 0; bills.setMatrixAt(i, M.compose(P.set(d.x, d.y + up, d.z), Q.setFromAxisAngle(UP, d.yaw + (d.rest ? clock * 1.3 : 0)), S3.setScalar(1.5))); halo.setMatrixAt(i, M.makeTranslation(d.x, d.y + .015, d.z)); }); bills.count = halo.count = drops.length; bills.instanceMatrix.needsUpdate = halo.instanceMatrix.needsUpdate = true;
    },
    reset() { S.flying = null; bag.visible = false; S.bubble = null; for (const r of tills) { r.step = r.step === 'empty' ? 'empty' : 'open'; r.clerk.act = null; } },
  });
}
