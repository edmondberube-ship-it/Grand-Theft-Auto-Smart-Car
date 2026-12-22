// Your own car: colours, parts and engine, chosen in the garage and always saved.
import * as THREE from 'three';
import { tintedMesh } from './kit.js';

const C = (id, name, hex, price = 0) => ({ id, name, hex, price });
const COLOURS = [C('white', 'White', 0xffffff), C('silver', 'Silver', 0xaeb4b8), C('grey', 'Graphite', 0x4a4f55), C('black', 'Black', 0x17181b), C('red', 'Red', 0xc4170f), C('orange', 'Orange', 0xee6410), C('yellow', 'Yellow', 0xf6c012), C('lime', 'Lime', 0x7fc41e), C('green', 'Racing green', 0x14532d), C('teal', 'Teal', 0x0f8c8c), C('sky', 'Sky blue', 0x4db4e6), C('blue', 'Blue', 0x1b4fc0), C('navy', 'Navy', 0x14234a), C('purple', 'Purple', 0x6a2fa0), C('pink', 'Pink', 0xf07aa8), C('gold', 'Gold', 0xd9a024)];
export const MENU = [
  { id: 'paint', name: 'Paint', each: 40, swatch: true, own: true, list: COLOURS },
  { id: 'finish', name: 'Finish', list: [{ id: 'gloss', name: 'Gloss', price: 0 }, { id: 'satin', name: 'Satin', price: 60 }, { id: 'matte', name: 'Matte', price: 90 }, { id: 'metal', name: 'Metallic', price: 120 }, { id: 'chrome', name: 'Chrome', price: 300 }] },
  { id: 'frame', name: 'Frame', each: 30, swatch: true, own: true, list: [C('std', 'Silver', 0x9aa2a6), ...COLOURS.filter(c => c.id !== 'silver')] },
  { id: 'wheels', name: 'Wheels', each: 50, swatch: true, own: true, list: [C('std', 'Silver', 0xffffff), C('dark', 'Gunmetal', 0x5a5f66), C('black', 'Black', 0x1c1d20), C('gold', 'Gold', 0xe0a030), C('bronze', 'Bronze', 0x9a5a2a), C('red', 'Red', 0xd02318), C('blue', 'Blue', 0x2c62d8), C('pink', 'Pink', 0xf07aa8), C('lime', 'Lime', 0x8fd022)] },
  { id: 'glass', name: 'Windows', list: [{ id: 'clear', name: 'Clear', price: 0 }, { id: 'smoke', name: 'Smoke', price: 50 }, { id: 'dark', name: 'Limo black', price: 90 }, { id: 'gold', name: 'Gold mirror', price: 140 }, { id: 'blue', name: 'Blue mirror', price: 140 }] },
  { id: 'stripe', name: 'Stripes', list: [{ id: 'none', name: 'None', price: 0 }, { id: 'p_twin', name: 'Twin', price: 60 }, { id: 'p_solo', name: 'Wide', price: 60 }, { id: 'p_side', name: 'Side', price: 60 }, { id: 'p_flames', name: 'Flames', price: 120 }] },
  { id: 'stripeC', name: 'Stripe colour', each: 20, swatch: true, own: true, list: [COLOURS[3], ...COLOURS.filter(c => c.id !== 'black')] },
  { id: 'back', name: 'Spoiler', list: [{ id: 'none', name: 'None', price: 0 }, { id: 'p_duck', name: 'Lip', price: 80 }, { id: 'p_wing', name: 'Big wing', price: 160 }] },
  { id: 'body', name: 'Body kit', list: [{ id: 'none', name: 'None', price: 0 }, { id: 'p_lip', name: 'Splitter and skirts', price: 150 }, { id: 'p_arch', name: 'Wide arches', price: 180 }, { id: 'both', name: 'Full kit', price: 300 }] },
  { id: 'roof', name: 'Roof', list: [{ id: 'none', name: 'None', price: 0 }, { id: 'p_rack', name: 'Rack', price: 70 }, { id: 'p_lamps', name: 'Spotlights', price: 90 }, { id: 'p_scoop', name: 'Air scoop', price: 90 }] },
  { id: 'pipes', name: 'Exhaust', list: [{ id: 'none', name: 'Standard', price: 0 }, { id: 'p_exh2', name: 'Twin', price: 80 }, { id: 'p_exhs', name: 'Side pipes', price: 160 }] },
  { id: 'glow', name: 'Underglow', swatch: true, list: [C('none', 'Off', 0x000000), C('white', 'White', 0xdfe8ff, 120), C('red', 'Red', 0xff2a18, 120), C('green', 'Green', 0x2aff5a, 120), C('blue', 'Blue', 0x2a7bff, 120), C('purple', 'Purple', 0xa040ff, 120), C('pink', 'Pink', 0xff4fb0, 120), C('gold', 'Gold', 0xffb020, 120)] },
  { id: 'engine', name: 'Engine', list: [{ id: 'std', name: 'Standard, 135 km/h', price: 0, top: 135, power: 1 }, { id: 'sport', name: 'Sport, 165 km/h', price: 250, top: 165, power: 1.45 }, { id: 'turbo', name: 'Turbo, 200 km/h', price: 500, top: 200, power: 1.95, voice: { pitch: 1.05, gain: 1.1, whine: .04 } }, { id: 'v8', name: 'V8, 245 km/h', price: 900, top: 245, power: 2.5, voice: { pitch: .64, gain: 1.6, whine: .06 } }] },
  { id: 'tyres', name: 'Tyres', list: [{ id: 'std', name: 'Standard', price: 0, grip: 1 }, { id: 'sport', name: 'Sport grip', price: 150, grip: 1.18 }, { id: 'race', name: 'Racing grip', price: 320, grip: 1.4 }] },
];
export const menuOf = Object.fromEntries(MENU.map(m => [m.id, m]));
export const STANDARD = Object.fromEntries(MENU.map(m => [m.id, m.list[0].id])); STANDARD.stripeC = 'black';
const item = (k, v) => menuOf[k].list.find(o => o.id === v), hexOf = (k, v) => /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : (item(k, v) || menuOf[k].list[0]).hex;
export const valid = (k, v) => !!menuOf[k] && (!!item(k, v) || !!menuOf[k].own && /^#[0-9a-f]{6}$/i.test(v));
export const priceOf = (k, v) => v === STANDARD[k] ? 0 : item(k, v)?.price || menuOf[k].each || 0;
export const nameOf = (k, v) => item(k, v)?.name || 'Your colour';

export function makeDresser(kit, model) {
  const paint = model.group.getObjectByName('paint').material, glass = model.group.getObjectByName('window').material, maps = paint.roughnessMap, frame = { value: new THREE.Color(0x9aa2a6) }, raw = paint.userData.raw ??= { value: 0 }, parts = {};
  // The paint texture is white where the body colour goes, mid grey on the safety frame and black on the trim
  paint.onBeforeCompile = s => { s.uniforms.frameC = frame; s.uniforms.rawC = raw; s.fragmentShader = 'uniform vec3 frameC; uniform float rawC;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ float l = dot(sampledDiffuseColor.rgb, vec3(.333)); float f = smoothstep(.16, .26, l) * (1. - smoothstep(.50, .66, l)); diffuseColor.rgb = mix(diffuseColor.rgb, frameC, f * (1. - rawC)); }'); }; paint.customProgramCacheKey = () => 'mypaint'; paint.needsUpdate = true;
  let rim = null; for (const w of model.wheels) w.spin.traverse(o => { if (o.isMesh) { rim ??= o.material.clone(); o.material = rim; } });
  for (const k of ['p_twin', 'p_solo', 'p_side', 'p_flames', 'p_duck', 'p_wing', 'p_lip', 'p_arch', 'p_rack', 'p_lamps', 'p_scoop', 'p_exh2', 'p_exhs', 'p_blower']) { const m = parts[k] = tintedMesh(kit, k, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.visible = false; model.shell.add(m); }
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; { const x = cv.getContext('2d'), im = x.createImageData(64, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) { const u = Math.abs(i / 31.5 - 1), v = Math.abs(j / 63.5 - 1), d = Math.max(0, Math.hypot(Math.max(0, u - .5), Math.max(0, v - .62)) / .48), a = Math.max(0, 1 - d) ** 1.7; im.data.set([255, 255, 255, a * 255], (j * 64 + i) * 4); } x.putImageData(im, 0, 0); }
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 4.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })); glow.position.y = .05; glow.renderOrder = 6; glow.visible = false; model.group.add(glow);
  const tint = (m, h) => { const c = new THREE.Color(h); m.tint.setXYZ(0, c.r, c.g, c.b); m.tint.needsUpdate = true; };
  return function dress(look) {
    const L = { ...STANDARD, ...look }; paint.color.set(hexOf('paint', L.paint)); frame.value.set(hexOf('frame', L.frame)); rim.color.set(hexOf('wheels', L.wheels));
    const [r, m, cc] = { gloss: [1, 1, .6], satin: [1.9, .6, .15], matte: [3.2, 0, 0], metal: [.75, 1, 1], chrome: [.12, 1, 1] }[L.finish] || [1, 1, .6]; paint.roughness = r; paint.metalness = m; paint.clearcoat = cc; paint.envMapIntensity = L.finish === 'chrome' ? 1.9 : 1;
    // the metalness map is dark on paint, so metal looks set their own floor
    const metal = { metal: .55, chrome: 1 }[L.finish] || 0; if (metal) { paint.metalnessMap = null; paint.roughnessMap = null; paint.metalness = metal; paint.roughness = L.finish === 'chrome' ? .06 : .3; } else { paint.metalnessMap = paint.roughnessMap = maps; } if (paint.userData.metal !== !!metal) { paint.userData.metal = !!metal; paint.needsUpdate = true; }
    const [gc, go, gm] = { clear: [0xffffff, .5, 1], smoke: [0x9a9a9a, .78, 1], dark: [0x2a2a2a, .97, 1], gold: [0xffc060, .93, 1], blue: [0x60a8ff, .93, 1] }[L.glass] || [0xffffff, .5, 1]; glass.color.set(gc); if (L.glass === 'gold' || L.glass === 'blue') glass.color.multiplyScalar(4); glass.opacity = go; glass.metalness = gm;
    const on = new Set([L.stripe, L.back, L.roof, L.pipes, ...(L.body === 'both' ? ['p_lip', 'p_arch'] : [L.body]), ...(L.engine === 'v8' ? ['p_blower'] : [])]); for (const k in parts) { parts[k].visible = on.has(k); tint(parts[k], /p_(twin|solo|side|flames)/.test(k) ? hexOf('stripeC', L.stripeC) : hexOf('paint', L.paint)); }
    glow.visible = L.glow !== 'none'; glow.material.color.set(hexOf('glow', L.glow));
    const e = item('engine', L.engine) || item('engine', 'std'), t = item('tyres', L.tyres) || item('tyres', 'std'); return { top: e.top, power: e.power, grip: t.grip, voice: e.voice };
  };
}

/* Saving: on this device straight away, and in your account so the same car is there on your other devices */
export function makeSaves(get, put) {
  const KEY = 'smart-garage'; let at = 0, cloud = null, timer = 0, busy = false, again = false;
  const local = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const first = local(); if (first) { at = +first.at || 1; put(first); }
  const send = async () => { if (!cloud) return; if (busy) { again = true; return; } busy = true; try { await cloud.set({ ...get(), at }); } catch { /* stays saved on this device */ } busy = false; if (again) { again = false; send(); } };
  (async () => { try { const use = window.claude?.use; if (!use) return; const [db, user] = await Promise.all([use('db'), use('user')]); if (!db || !user) return; const id = await user.id(); if (!id) return; const doc = db.collection('data/users/' + id).doc('garage'), snap = await doc.get(); cloud = doc; if (snap.exists) { const d = snap.data(), mine = get(), newer = !first || (+d.at || 0) > at; put({ ...d, cash: !first ? (+d.cash || 0) + mine.cash : newer ? d.cash : mine.cash, look: newer ? d.look : mine.look }); at = Math.max(at, +d.at || 0); try { localStorage.setItem(KEY, JSON.stringify({ ...get(), at })); } catch { /* storage is off */ } } if (snap.metadata?.fromCache) return; if (at) send(); } catch { /* not signed in: this device only */ } })();
  return () => { at = Date.now(); try { localStorage.setItem(KEY, JSON.stringify({ ...get(), at })); } catch { /* storage is off */ } clearTimeout(timer); timer = setTimeout(send, 2500); };
}
