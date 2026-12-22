// Playing together. Everyone in a room shares where they are and what they do; each player's own game draws the others.
// Everything that arrives comes from other people's pages, so it is checked and clamped before use.
import * as THREE from 'three';
import { DT, WHEEL_R } from './physics.js';
import { palette, drawDriver } from './figures.js';
import { GUNS, SMALL } from './weapons.js';
import { MENU, STANDARD, valid } from './garage.js';
import { TOYS } from './shops.js';
import { makeRider } from './rides.js';
import { ground, onLand, spawn } from './world.js';
import { joinRoom } from './p2p.js';
import { packLook, unpackLook, pieces, paint, OUTFIT } from './look.js';

const COLOURS = [0xe2452f, 0x2f7de0, 0xf3b92e, 0x3fae5a, 0xa04fd0, 0xf07aa8, 0x18a5a5, 0xf08a24], MAX = 7, LAG = .13;
const num = (v, lo, hi, d = 0) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const clean = s => String(s ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 14);
export const makeCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
export const WEB = 'web'; // the reason that sends people to the web version
export const cleanCode = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
// One chat line: plain text, no control characters or invisible direction marks
export const cleanLine = s => String(s ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
const pack = look => MENU.map(m => look[m.id]).join(','), unpack = s => { const a = String(s ?? '').split(','), o = { ...STANDARD }; MENU.forEach((m, i) => { if (valid(m.id, a[i])) o[m.id] = a[i]; }); return o; };

export function makeNet({ scene, kit, cars, figs, phys, fx, arms }) {
  const { R, world } = phys, list = new Map(), N = { on: false, code: '', name: 'Player', id: 'me', list, kills: 0, now: 0, status: '', onHurt: null, onEvent: null, onChange: null, onChat: null, live: false };
  const rider = makeRider(kit, cars); let room = null, off = [], seq = 0, events = [], sendT = 0, api = null, lines = [], lineNo = 0, lineT = -9;

  /* One other player */
  function tag(name, hex) { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 320; c.height = 72; x.font = '800 38px Overpass, sans-serif'; const w = Math.min(300, x.measureText(name).width + 36); x.fillStyle = '#1d2a33d9'; x.beginPath(); if (x.roundRect) x.roundRect(160 - w / 2, 8, w, 56, 16); else x.rect(160 - w / 2, 8, w, 56); x.fill(); x.fillStyle = '#' + new THREE.Color(hex).getHexString(); x.fillRect(160 - w / 2 + 12, 54, w - 24, 5); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, 160, 34, 284); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: false, transparent: true, sizeAttenuation: true })); s.renderOrder = 20; s.scale.set(2.2, .5, 1); scene.add(s); return s; }
  function add(id, first) {
    let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const used = new Set([...list.values()].map(r => r.ci)); let ci = h % COLOURS.length; while (used.has(ci) && used.size < COLOURS.length) ci = (ci + 1) % COLOURS.length;
    const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -80, 0)); for (const [hx, hy, hz, y, z] of [[.78, .38, 1.4, .72, 0], [.62, .3, .85, 1.3, -.25]]) world.createCollider(R.ColliderDesc.roundCuboid(hx - .1, hy - .1, hz - .1, .1).setTranslation(0, y, z).setFriction(.3).setRestitution(.2).setCollisionGroups(0x0004ffff), body); body.setEnabled(false);
    const r = { id, ci, name: '', hex: COLOURS[ci], pal: palette(0xe3ab82, 0x3a2417, COLOURS[ci], 0x2f4256), body_: pieces(OUTFIT), wore: '', tag: null, snaps: [], off: null, seen: 0, body, car: null, mode: 0, hp: 100, kills: 0, pos: new THREE.Vector3(0, -80, 0), quat: new THREE.Quaternion(), yaw: 0, sp: 0, steer: 0, pitch: 0, gun: 0, aim: 0, aimW: 0, phase: 0, run: 0, spin: 0, vel: new THREE.Vector3(), look: '', toy: -1, throwT: 9, fresh: true, soft: true, born: N.now }; list.set(id, r); feed(r, first); N.onChange?.('join', r); return r;
  }
  function drop(id) { const r = list.get(id); if (!r) return; list.delete(id); world.removeRigidBody(r.body); if (r.tag) { scene.remove(r.tag); r.tag.material.map.dispose(); } if (r.car) { scene.remove(r.car.model.group); } N.onChange?.('left', r); }
  function feed(r, d) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.p) || !Array.isArray(d.q)) return; const p = d.p, q = d.q, t = num(d.t, 0, 1e9), s = { t, m: num(d.m, 0, 2) | 0, p: new THREE.Vector3(num(p[0], -340, 340), num(p[1], -20, 60), num(p[2], -360, 360)), q: new THREE.Quaternion(num(q[0], -1, 1), num(q[1], -1, 1), num(q[2], -1, 1), num(q[3], -1, 1, 1)).normalize(), y: num(d.y, -10, 10), s: num(d.s, -120, 120), a: num(d.a, -1, 1) };
    const skew = N.now - t; if (r.off === null || Math.abs(skew - r.off) > 1.5) { r.off = skew; r.snaps.length = 0; } else r.off = Math.min(r.off + .004, skew); const l = r.snaps.at(-1); if (l && t <= l.t) return void readEvents(r, d); if (l && l.p.distanceTo(s.p) > 14) r.snaps.length = 0; r.snaps.push(s); if (r.snaps.length > 24) r.snaps.shift();
    const name = clean(d.n) || 'Player'; if (name !== r.name) { r.name = name; if (r.tag) { scene.remove(r.tag); r.tag.material.map.dispose(); } r.tag = tag(name, r.hex); } r.mode = s.m; r.hp = num(d.h, 0, 100, 100); r.kills = num(d.k, 0, 9999) | 0; r.gun = num(d.g, 0, GUNS.length - 1) | 0; r.aim = d.i ? 1 : 0; r.pitch = num(d.w, -1.3, 1.3); r.aimYaw = num(d.o, -3.2, 3.2); r.toyNo = num(d.c, 0, TOYS.length - 1) | 0; r.lookS = typeof d.l === 'string' ? d.l.slice(0, 220) : ''; if (Array.isArray(d.u)) { const w = d.u.slice(0, 10).join().slice(0, 160); if (w !== r.wore) { r.wore = w; const o = unpackLook(d.u); r.body_ = pieces(o); paint(r.pal, o); } } readChat(r, d.x); r.heard = N.now; readEvents(r, d);
  }
  function readChat(r, x) { const l = Array.isArray(x) ? x.slice(-3).filter(m => Array.isArray(m) && Number.isSafeInteger(m[0]) && typeof m[1] === 'string') : []; if (r.chatNo === undefined) { r.chatNo = l.reduce((m, e) => Math.max(m, e[0]), 0); return; } for (const [no, text] of l) if (no > r.chatNo) { r.chatNo = no; const t = cleanLine(text); if (t) { r.say = t; r.sayT = N.now + 6; N.onChat?.(r, t); } } }
  function readEvents(r, d) { if (!Array.isArray(d.e)) return; const l = d.e.slice(-14).filter(e => Array.isArray(e) && Number.isInteger(e[0]) && typeof e[1] === 'string'); if (r.fresh) { r.fresh = false; r.seen = l.reduce((m, e) => Math.max(m, e[0]), 0); return; } for (const e of l) if (e[0] > r.seen) { r.seen = e[0]; const d = e.slice(2); N.onEvent?.(r, e[1], d); } }

  /* Sampling a little in the past, so movement is smooth even when messages bunch up */
  const A = new THREE.Vector3(), C = new THREE.Vector3(), B = new THREE.Quaternion(), M = new THREE.Matrix4(), G = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  function sample(r) { const s = r.snaps, t = N.now - r.off - LAG; if (!s.length) return null; let i = s.length - 1; while (i > 0 && s[i].t > t) i--; const a = s[i], b = s[Math.min(i + 1, s.length - 1)]; if (a === b) { const p = s[i - 1], k = p ? Math.min(.25, Math.max(0, t - a.t)) / Math.max(.03, a.t - p.t) : 0; A.copy(a.p); if (p && k > 0) A.addScaledVector(C.subVectors(a.p, p.p), k); B.copy(a.q); return a; } const k = Math.min(1, Math.max(0, (t - a.t) / Math.max(.001, b.t - a.t))); A.lerpVectors(a.p, b.p, k); B.slerpQuaternions(a.q, b.q, k); return b; }
  phys.before.push(() => { if (!N.on) return; for (const r of list.values()) { const me = phys.car.body.translation(), gap = Math.hypot(r.pos.x - me.x, r.pos.z - me.z); if (r.jumped) r.soft = true; r.jumped = false; if (gap > 3.4) r.soft = false; const drive = r.mode === 0 && r.snaps.length > 0 && !r.soft; /* never appear inside someone */ if (drive !== r.body.isEnabled()) { r.body.setEnabled(drive); if (drive) { r.body.setTranslation(r.pos, true); r.body.setRotation(r.quat, true); } } if (drive) { const p = r.body.translation(); C.set(p.x, p.y, p.z).lerp(r.pos, .3); r.body.setNextKinematicTranslation(C); r.body.setNextKinematicRotation(r.quat); } } });

  function carOf(r) { // their own car, dressed the way they saved it
r.car ??= rider.make(); const key = r.toyNo + '|' + r.lookS; if (key !== r.look) { r.look = key; const t = TOYS[r.toyNo]; rider.wear(r.car, t, t.mine ? unpack(r.lookS) : null); r.big = r.car.big; r.lift = r.car.lift; } r.car.model.cop?.flash(N.now, true, .4); return r.car;
  }

  const state = me => ({ v: 1, t: r2(N.now), n: N.name, m: me.mode, p: [r2(me.p.x), r2(me.p.y), r2(me.p.z)], q: [r3(me.q.x), r3(me.q.y), r3(me.q.z), r3(me.q.w)], y: r2(me.yaw), s: r2(me.speed), a: r2(me.steer), w: r2(me.pitch), o: r2(me.aimYaw || 0), g: me.gun, i: me.aim ? 1 : 0, h: Math.round(me.hp), k: N.kills, c: me.toy, l: pack(me.look), u: packLook(me.outfit), x: lines, e: events });
  function onPeers({ peers, left }) { const mine = peers.find(p => p.sameTab); if (mine) N.id = mine.peer; for (const p of left) { drop(p.peer); } for (const p of peers) { if (p.sameTab || p.kind !== 'viewer') continue; const d = p.presence; if (!d || d.v !== 1) continue; const r = list.get(p.peer); if (r) { if (r.raw !== d) { r.raw = d; feed(r, d); } } else if (list.size < MAX) { add(p.peer, d).raw = d; } } }

  return Object.assign(N, {
    // Resolves to '' when it worked, or to the reason it did not
    async join(code, name) {
      code = cleanCode(code); if (code.length < 3) return 'Codes have at least 3 letters'; N.leave(); N.name = clean(name) || 'Player'; let why = '';
      // Inside Claude the game uses Claude's own rooms, because pages there can't reach each other. Everywhere else players connect directly, without any account.
      try {
        const wait = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
        if (window.claude?.use) { api ??= await wait(window.claude.use('room'), 20000); if (!api) return WEB; room = await wait(api.join('smart-' + code.toLowerCase()), 12000); } else room = await joinRoom(code.toLowerCase());
      } catch (e) { room = null; why = { not_permitted: WEB, not_granted: WEB, limit_reached: 'Too many rooms are open. Try again in a moment', full: 'This room is full. Eight people can play together', blocked: 'Your internet blocks playing together. Try another Wi-Fi or a phone hotspot' }[e?.code] ?? 'Could not connect. Check your internet and try again'; }
      if (!room) return why; Object.assign(N, { on: true, code, live: true, kills: 0 }); events = []; lines = []; off = [room.onPeers(onPeers, () => { N.live = false; N.onChange?.('lost'); })]; N.onChange?.('start'); return '';
    },
    leave() { for (const f of off) try { f(); } catch { /* already gone */ } off = []; try { room?.leave(); } catch { /* already gone */ } room = null; for (const id of [...list.keys()]) drop(id); if (N.on) { N.on = false; N.code = ''; N.onChange?.('end'); } },
    send(kind, data = []) { if (!N.on) return; events.push([++seq, kind, ...data.map(v => typeof v === 'number' ? r2(v) : v)]); if (events.length > 14) events.shift(); sendT = 0; },
    hit(r, dmg, dx, dz) { N.send('h', [r.id, Math.round(dmg), dx, dz]); },
    // Resolves the text that was sent, or '' when there was nothing to send or it came too soon. The last three lines travel together, so none gets lost.
    chat(text) { const t = cleanLine(text); if (!N.on || !N.live || !t || N.now - lineT < .3) return ''; lineT = N.now; lines = [...lines, [++lineNo, t]].slice(-3); sendT = 0; return t; },
    update(dt, me) {
      N.now += dt; if (!N.on) return;
      if ((sendT -= dt) <= 0) { sendT = 1 / 15; if (room) { const s = state(me); room.presence(s).catch(() => {}); } }
      for (const r of list.values()) { const s = sample(r); if (!s) continue; const px = r.pos.x, pz = r.pos.z; if (r.pos.distanceTo(A) > 14 || r.pos.y < -50) { r.pos.copy(A); r.quat.copy(B); r.jumped = true; } else { r.pos.lerp(A, 1 - Math.exp(-28 * dt)); r.quat.slerp(B, 1 - Math.exp(-24 * dt)); } const dy = Math.atan2(Math.sin(s.y - r.yaw), Math.cos(s.y - r.yaw)); r.yaw += dy * (1 - Math.exp(-16 * dt)); const k = 1 - Math.exp(-9 * dt); r.vel.x += ((r.pos.x - px) / Math.max(dt, .004) - r.vel.x) * k; r.vel.z += ((r.pos.z - pz) / Math.max(dt, .004) - r.vel.z) * k; r.steer += (s.a - r.steer) * k; r.sp += (s.s - r.sp) * k; r.spin += r.sp / WHEEL_R * dt; r.aimW += ((r.aim && r.gun ? 1 : 0) - r.aimW) * (1 - Math.exp(-14 * dt)); if (r.say && N.now > r.sayT) r.say = ''; if (N.now - r.heard > 25) drop(r.id); }
    },
    draw(dt, eye, look) {
      for (const r of N.on ? list.values() : []) {
        if (!r.snaps.length) continue; const d = eye.distanceTo(r.pos), drive = r.mode === 0, ahead = (r.pos.x - eye.x) * look.x + (r.pos.z - eye.z) * look.z > -4; if (drive || r.car) { const c = carOf(r), g = c.model.group; g.visible = drive && d < 320; if (g.visible) { g.position.copy(r.pos); g.position.y += .02; g.quaternion.copy(r.quat); c.model.shell.position.y = r.lift; g.updateMatrix(); c.model.wheels.forEach((w, i) => { w.hub.scale.setScalar(r.big); w.hub.position.y = .307 * r.big; w.hub.rotation.y = i < 2 ? r.steer : 0; w.spin.rotation.x = r.spin; }); if (d < 60 && ahead) { const id = GUNS[r.gun].id, m = drawDriver(figs, r.body_, g.matrix, r.pal, r.steer, d > 12, false, false, SMALL.includes(id) ? { w: r.aimW, yaw: r.aimYaw || 0, pitch: r.pitch } : null); if (m) arms.show(id, m); } } }
        if (r.mode && ahead && d < 160) { // on foot, or down
          M.compose(r.pos, B.setFromAxisAngle(Y, r.yaw), one); const sp = Math.hypot(r.vel.x, r.vel.z), mv = Math.min(1, sp / 1.4), run = THREE.MathUtils.smoothstep(sp, 2.6, 4.4), far = d > 18; r.phase += sp * dt / figs.stride.jog;
          if (r.mode === 2) figs.add(r.body_, M.multiply(G.makeTranslation(0, .16, .9)).multiply(G.makeRotationX(-Math.PI / 2)).multiply(G.makeTranslation(0, -.9, 0)), r.pal, 0, [['lieA', 0, 1, true]], null, far);
          else { const g = GUNS[r.gun], over = []; if (g.grip) { if (g.grip !== 'aim1') over.push(['carry', 0, 1 - r.aimW, false, 0]); over.push([g.grip, 0, r.aimW, false, r.pitch]); } else if (r.punchT < .42) over.push(['punch', r.punchT / .36 * 12, 1, false, 0]); r.punchT = (r.punchT ?? 9) + dt; const row = figs.add(r.body_, M, r.pal, 0, [['idle', N.now * .32, 1 - mv], ['walk', r.phase * 1.35, mv * (1 - run)], ['jog', r.phase, mv * run]], over.length ? over : null, far); if (g.grip && row !== undefined) { figs.gun(row, M, g.grip, G); arms.show(g.id, G); } }
        }
        if (r.tag) { const k = Math.max(1, d / 9); r.tag.visible = d < 260; r.tag.scale.set(2.2 * k, .5 * k, 1); r.tag.position.set(r.pos.x, r.pos.y + (drive ? 2.05 : 2.15) + .25 * k, r.pos.z); }
      }
    },
    hide() { for (const r of list.values()) { if (r.car) r.car.model.group.visible = false; if (r.tag) r.tag.visible = false; } },
    // nearest player along a shot: standing, or behind the wheel
    ray(o, d, max) { let best = null; for (const r of N.on ? list.values() : []) { if (r.mode === 2 || !r.snaps.length) continue; const spots = r.mode === 1 ? [[0, 1.62, 0, .17, 1], [0, 1.1, 0, .33, 0], [0, .5, 0, .26, 0]] : [[.36, 1.24, -.12, .19, 1], [.36, .98, -.12, .26, 0]]; for (const [x, y, z, rad, head] of spots) { A.set(x, y, z); if (!r.mode) A.applyQuaternion(r.quat); A.add(r.pos).sub(o); const t = A.dot(d); if (t < .2 || t > max + .4) continue; if (A.addScaledVector(d, -t).length() < rad && (!best || t < best.t)) best = { t, rem: r, head: !!head }; } } return best; },
    boxes() { const o = []; if (N.on) for (const r of list.values()) if (r.mode === 0 && r.snaps.length) { const s = Math.sin(r.yaw), c = Math.cos(r.yaw); o.push({ pos: r.pos, vel: { x: r.vel.x, y: 0, z: r.vel.z }, f: { x: s, z: c }, hw: .78, hl: 1.45, remote: r }); } return o; },
    others: () => N.on ? [...list.values()] : [],
  });
}
