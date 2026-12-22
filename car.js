// The smart cars: your white one in full detail, and the police version with its Blender-made livery and kit.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lite as small, fit } from './device.js';
import { AXLE, TRACK, WHEEL_R } from './physics.js';

// Models are .glb files stored as base64 in JSON, so they also load for people opening a shared link.
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer, json = async f => (await fetch(f)).json();
async function parts(file) { const g = await new GLTFLoader().parseAsync(bytes((await json(file)).glb), ''), p = {}; g.scene.traverse(o => { if (o.isMesh) p[o.name] = o; }); return p; }

export async function loadCars(scene, onStep) {
  const loader = new THREE.TextureLoader(), did = p => p.then(v => (onStep(), v));
  // UVs keep the original FBX orientation, so textures stay flipped the ordinary three.js way.
  const tex = (n, srgb) => did(loader.loadAsync('./' + n + '.webp').then(t => { t.image = fit(t.image, 1024); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }));
  const [full, lite, kit, mc, pc, mr, wc, wr, wn, gc, gr, gn] = await Promise.all([did(small ? Promise.resolve(null) : parts('./car.json')), did(parts('./car_lite.json')), json('./police_kit.json'), tex('main_color', 1), tex('police_color', 1), tex('main_rm'), tex('wheels_color', 1), tex('wheels_rm'), tex('wheels_normal'), tex('glass_color', 1), tex('glass_rm'), tex('glass_normal')]);
  const pbr = (map, rm, o = {}) => new THREE.MeshStandardMaterial({ map, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1, ...o });
  const glass = o => pbr(gc, gr, { normalMap: gn, transparent: true, depthWrite: false, envMapIntensity: 1.5, ...o });
  const paint = map => new THREE.MeshPhysicalMaterial({ map, roughnessMap: mr, metalnessMap: mr, roughness: 1, metalness: 1, clearcoat: .6, clearcoatRoughness: .16, side: THREE.DoubleSide });
  const lamp = () => new THREE.MeshStandardMaterial({ color: 0x8f0d0d, roughness: .18, emissive: 0xff0a06, emissiveIntensity: .15 });
  const trim = pbr(wc, wr, { normalMap: wn, side: THREE.DoubleSide }), interior = new THREE.MeshStandardMaterial({ color: 0x1c1b1e, roughness: .8, side: THREE.DoubleSide }), under = new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 1 });
  const sets = {
    mine: { paint: paint(mc), trim, interior, window: glass({ opacity: .6 }), headlight: glass({ emissive: 0xfff0d0, emissiveIntensity: .12 }), glassmisc: glass() },
    police: { paint: paint(pc), trim, interior, window: new THREE.MeshStandardMaterial({ color: 0x0b1116, roughness: .06, metalness: .2, transparent: true, opacity: .3, depthWrite: false, envMapIntensity: 1.5 }), headlight: glass({ emissive: 0xfff0d0, emissiveIntensity: .5 }), glassmisc: glass() },
  };
  function build(src, mats, tail) {
    const group = new THREE.Group(), shell = new THREE.Group(), wheels = [], own = {}; group.add(shell);
    for (const n in src) { const o = own[n] = src[n].clone(); o.castShadow = !/window|glassmisc|headlight/.test(n); o.receiveShadow = true; const m = n === 'taillight' ? tail : mats[n]; o.material = m || trim; if (m) { if (/window|light|glassmisc/.test(n)) o.renderOrder = 8; if (n !== 'paint') o.castShadow = false; shell.add(o); } else if (/^cal/.test(n)) o.castShadow = false; }
    for (const [f, s] of [['F', 'L'], ['F', 'R'], ['R', 'L'], ['R', 'R']]) {
      const hub = new THREE.Group(), spin = new THREE.Group(); hub.position.set(s === 'L' ? TRACK : -TRACK, WHEEL_R, f === 'F' ? AXLE : -AXLE);
      spin.add(own['spin' + f + s]); hub.add(spin); if (own['cal' + f + s]) hub.add(own['cal' + f + s]); group.add(hub); wheels.push({ hub, spin });
    }
    const u = new THREE.Mesh(new THREE.BoxGeometry(1.12, .42, 2.5), under); u.position.set(0, .5, 0); shell.add(u); // no daylight through the arches
    scene.add(group); return { group, shell, wheels };
  }
  // The same car split into parts for the traffic, drawn many times over with a different paint colour each
  const bake = o => { o.updateMatrixWorld(true); const g = new THREE.BufferGeometry(), src = o.geometry, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = src.attributes[k], out = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) { if (n === 2) out.set([a.getX(i), a.getY(i)], i * 2); else { v.fromBufferAttribute(a, i); k === 'position' ? v.applyMatrix4(o.matrixWorld) : v.applyMatrix3(nm).normalize(); out.set([v.x, v.y, v.z], i * 3); } } g.setAttribute(k, new THREE.BufferAttribute(out, n)); } g.setIndex(src.index); g.name = o.name; return g; };
  const clearGlass = new THREE.MeshStandardMaterial({ color: 0x18242b, roughness: .05, metalness: .1, transparent: true, opacity: .26, depthWrite: false, envMapIntensity: 1.4 }), traffic = { parts: ['paint', 'trim', 'interior', 'window', 'headlight', 'glassmisc', 'taillight', 'spinFL'].map(n => ({ geo: bake(lite[n]), mat: n === 'paint' ? paint(mc) : n === 'window' ? clearGlass : n === 'taillight' ? lamp() : n === 'spinFL' ? trim : sets.mine[n], cast: n === 'paint', paint: n === 'paint', wheel: n === 'spinFL' })) };
  const tail = lamp(), me = build(full || lite, sets.mine, tail);
  me.setBrake = on => { tail.emissiveIntensity += ((on ? 1.5 : .15) - tail.emissiveIntensity) * .3; };

  /* Police kit from Blender: lettering, checkers, light bar, bull bar, aerial */
  const std = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .35, ...o }), kitMat = { navy: std(0x233a68), white: std(0xf2f2ee), steel: std(0x202124, { metalness: .5 }), clear: std(0xe8edf2, { roughness: .1, emissive: 0xfff4dc, emissiveIntensity: .5 }), gold: std(0xf0b040) };
  const kitGeo = {}; for (const k in kit) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(kit[k].p)), v => v / 10000), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(kit[k].n)), v => v / 127), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(kit[k].i)), 1)); kitGeo[k] = g; }
  const gcv = document.createElement('canvas'); gcv.width = gcv.height = 64; { const x = gcv.getContext('2d'), r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64); } const glowTex = new THREE.CanvasTexture(gcv), policeTail = lamp();
  function lights(c) { const red = std(0x7a0808, { roughness: .12, emissive: 0xff1205 }), blue = std(0x0a1f7a, { roughness: .12, emissive: 0x1450ff });
    const own = []; for (const k in kitGeo) { const m = new THREE.Mesh(kitGeo[k], k === 'red' ? red : k === 'blue' ? blue : kitMat[k]); m.castShadow = k === 'steel'; m.receiveShadow = true; c.shell.add(m); own.push(m); }
    const glow = (hex, px) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: hex, blending: THREE.AdditiveBlending, depthWrite: false })); s.position.set(px, 1.78, -.156); s.scale.setScalar(2.1); s.renderOrder = 10; c.shell.add(s); return s; }, gR = glow(0xff2a18, .33), gB = glow(0x2a6bff, -.33);
    c.flash = (t, on, near) => { gR.material.opacity = gB.material.opacity = near; const a = on && t % .5 < .25, b = on && !a; red.emissiveIntensity = a ? 4 : .25; blue.emissiveIntensity = b ? 5 : .25; gR.visible = a; gB.visible = b; };
    return own;
  }
  function makePolice() { const c = build(lite, sets.police, policeTail); lights(c); return c; }
  // Turn any painted car into a police car and back
  function policeSkin(c, on) { if (!on && !c.cop) return; if (!c.cop) { const o = {}; o.shell = c.shell; o.own = lights(o); o.flash0 = o.flash; o.flash = (t, a, n) => { if (o.on) o.flash0(t, a, n); }; c.cop = o; } const p = c.group.getObjectByName('paint').material; p.map = on ? pc : mc; if (p.userData.raw) p.userData.raw.value = on ? 1 : 0; c.cop.on = on; for (const m of c.cop.own) m.visible = on; if (!on) c.cop.flash0(0, false, 0); }
  // Another player's car: the light model with its own materials, so it can be painted
  function makeGuest() { const m = { ...sets.mine, paint: sets.mine.paint.clone(), window: glass({ opacity: .6 }) }; m.paint.map = mc; return build(lite, m, lamp()); }
  return { me, policeSkin, makePolice, makeGuest, traffic };
}
