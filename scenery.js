// Everything you see except the car: sky, sea, land, roads, buildings, trees, props.
import * as THREE from 'three';
import { bytes, getJSON, tintedMesh } from './kit.js';
import { lite } from './device.js';
import { fixed, nodes, light, CURB } from './world.js';

export const SUN = new THREE.Vector3(-.52, .70, .46).normalize();

function canvas(w, h, draw, repeat = true, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const speckle = (g, w, h, n, a, dark = 0, light = 255) => { for (let i = 0; i < n; i++) { const v = Math.random() < .5 ? dark : light; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } };

export function makeSky(renderer, scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, gain: { value: 1 } },
    vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.99999; }',
    fragmentShader: `varying vec3 d; uniform vec3 sun; uniform float gain;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.;a*=.5;}return s;}
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.);
        vec3 c=mix(vec3(.86,.84,.80),vec3(.46,.68,.86),smoothstep(0.,.30,y)); c=mix(c,vec3(.12,.33,.64),smoothstep(.2,.95,y));
        float s=max(dot(v,sun),0.); c+=vec3(1.,.62,.3)*pow(s,7.)*.32+vec3(1.,.85,.6)*pow(s,90.)*.7;
        vec2 p=v.xz/(y+.12); float cl=smoothstep(.52,.86,fbm(p*.75+3.))*smoothstep(.02,.22,y);
        c=mix(c,mix(vec3(.93,.80,.78),vec3(1.12,1.02,.92),fbm(p*2.)+.25*s),cl*.75);
        c+=vec3(30.,24.,16.)*smoothstep(.9994,.9998,s);
        gl_FragColor=vec4(c*gain,1.); }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 24), mat); dome.frustumCulled = false; dome.renderOrder = 5;
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(dome.geometry, mat));
  const land = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8d8a86 })); land.position.y = -30; envScene.add(land);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(envScene, .04, 1, 2000).texture; scene.environmentIntensity = .85;
  scene.add(dome); return dome;
}


export async function makeScenery(scene, kit) {
  const [city, ...imgs] = await Promise.all([getJSON('./city.json'), ...['city_color', 'city_normal', 'city_rough', 'signs'].map(n => new THREE.ImageLoader().loadAsync('./' + n + '.webp'))]);
  const T = lite ? 256 : 512, slice = (im, i, srgb) => canvas(T, T, (g) => { const s = im.width / 4; g.drawImage(im, (i % 4) * s, Math.floor(i / 4) * s, s, s, 0, 0, T, T); }, true, srgb);
  const grain = canvas(512, 512, (g, w, h) => { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, h); speckle(g, w, h, 26000, .14); });
  const tar = canvas(1024, 1024, (g, w, h) => { g.fillStyle = '#625f5c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 0; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '20,20,24' : '110,108,106'},.10)`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 60 + Math.random() * 160, 40 + Math.random() * 90, Math.random() * 3, 0, 7); g.fill(); } speckle(g, w, h, 60000, .09); for (let i = 0; i < 0; i++) { let x = 80 + Math.random() * 860, y = 80 + Math.random() * 860; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += (Math.random() - .5) * 90, y += (Math.random() - .5) * 90); g.stroke(); } });
  const slab = canvas(512, 512, (g, w, h) => { g.fillStyle = '#a5a29c'; g.fillRect(0, 0, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = `hsl(38 5% ${66 + Math.random() * 3}%)`; g.fillRect(x * 256 + 3, y * 256 + 3, 250, 250); } speckle(g, w, h, 16000, .07); for (let i = 0; i < 0; i++) { g.fillStyle = 'rgba(40,38,38,.35)'; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 0, 7); g.fill(); } });
  const signTex = new THREE.Texture(imgs[3]); signTex.colorSpace = THREE.SRGBColorSpace; signTex.anisotropy = 8; signTex.needsUpdate = true;
  // Windows vary: some have blinds down, a few have the lights on
  const windows = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec2 cell = floor(vMapUv), fr = fract(vMapUv); float hh = fract(sin(dot(cell + floor(vViewPosition.x * 0.), vec2(41.3, 289.1))) * 43758.5), pane = 1. - smoothstep(.12, .3, roughnessFactor);
      if (hh < .16) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .34, .33), pane * step(1. - hh * 3.5, fr.y) * .5); float lit = step(.965, hh) * pane;`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += lit * vec3(.55, .38, .18);'); }; m.customProgramCacheKey = () => 'windows'; return m; };
  const lay = o => ({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, ...o });
  const special = {
    solid: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), asphalt: () => new THREE.MeshStandardMaterial({ map: tar, roughness: .92, envMapIntensity: .55 }), walk: () => new THREE.MeshStandardMaterial({ map: slab, roughness: .94, envMapIntensity: .75 }),
    path: () => new THREE.MeshStandardMaterial({ map: slab, vertexColors: true, roughness: .95, ...lay() }), earth: () => new THREE.MeshStandardMaterial({ map: grain, vertexColors: true, roughness: 1 }), mark: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, ...lay() }),
    water: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .07, metalness: .2 }), sign: () => new THREE.MeshStandardMaterial({ map: signTex, roughness: .5, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: .12 }), ad: () => new THREE.MeshStandardMaterial({ map: signTex, roughness: .4, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: .45 }),
  };
  for (const k in city.g) {
    const d = city.g[k], g = new THREE.BufferGeometry(), tile = /^t\d+$/.test(k) ? +k.slice(1) : -1;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bytes(d.p)), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(d.n)), v => v / 127), 3)); g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(bytes(d.c)), v => (v / 255) ** 2 * 2), 3)); if (d.u) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bytes(d.u)), 2)); const pos = g.attributes.position.array, cells = new Map(); for (let q = 0; q < d.q; q++) { const o = q * 12, key = d.q < 1500 ? 0 : Math.floor((pos[o] + pos[o + 6]) / 2 / 185 + .5) * 99 + Math.floor((pos[o + 2] + pos[o + 8]) / 2 / 205 + .5); if (!cells.has(key)) cells.set(key, []); const v = q * 4; cells.get(key).push(v, v + 1, v + 2, v, v + 2, v + 3); }
    let m; if (tile >= 0) { m = new THREE.MeshStandardMaterial({ map: slice(imgs[0], tile, true), normalMap: slice(imgs[1], tile, false), roughnessMap: slice(imgs[2], tile, false), vertexColors: true, roughness: 1, metalness: tile === 4 || tile === 5 ? .35 : .05, envMapIntensity: 1.15 }); if (tile < 8) windows(m); } else m = special[k]();
    for (const list of cells.values()) { // big layers are cut into neighbourhoods, so the ones you cannot see are skipped
      const c = new THREE.BufferGeometry(), b = new THREE.Box3(), v = new THREE.Vector3(); for (const n in g.attributes) c.setAttribute(n, g.attributes[n]); c.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1)); for (const i of list) b.expandByPoint(v.fromArray(pos, i * 3)); c.boundingBox = b; c.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
      const o = new THREE.Mesh(c, m); o.castShadow = !['asphalt', 'walk', 'earth', 'path', 'mark', 'water'].includes(k); o.receiveShadow = true; o.renderOrder = ['asphalt', 'walk', 'earth'].includes(k) ? -20 : ['path', 'mark', 'water'].includes(k) ? -18 : 0; scene.add(o); }
  }

  /* Street furniture and rooftops: copies grouped by neighbourhood so unseen ones are skipped */
  const groups = new Map(), o3 = new THREE.Object3D(); const FAR = { signal: 240, lamp: 260, tree: 320, bigtree: 340, hydrant: 110, mailbox: 150, meter: 90, bikerack: 90, bench: 150, planter: 160, parklamp: 200, escape: 150, acunit: 190, stoop: 120, subway: 220, fence: 130, rail: 150, cart: 180, newsstand: 220 };
  const addTo = (type, x, y, z, yaw, s = 1, f) => { const k = type + Math.floor(x / 105) + ',' + Math.floor(z / 105); if (!groups.has(k)) groups.set(k, { type, list: [] }); groups.get(k).list.push([x, y, z, yaw, s, f]); };
  for (const f of fixed) addTo(f.type, f.x, CURB, f.z, f.yaw, f.s, f); for (const [m, x, y, z, yaw] of city.inst) addTo(m, x, y, z, yaw);
  const chunks = []; for (const { type, list } of groups.values()) { const m = new THREE.InstancedMesh(kit.geo[type], kit.plain, list.length); let cx = 0, cz = 0; list.forEach(([x, y, z, yaw, s, f], i) => { if (f) f.slot = [m, i]; o3.position.set(x, y, z); o3.rotation.set(0, yaw, 0); o3.scale.setScalar(s); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); cx += x / list.length; cz += z / list.length; }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); m.boundingSphere.radius += 14; scene.add(m); chunks.push({ m, cx, cz, far: (FAR[type] || 420) + 40 }); }

  /* Traffic light lenses */
  const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(.1, 14).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }), nodes.length * 12), sig = fixed.filter(f => f.type === 'signal'), OFF = [0x2a0505, 0x2a1c04, 0x04240c].map(c => new THREE.Color(c)), ON = [0xff2a1c, 0xffb21c, 0x27ff6a].map(c => new THREE.Color(c)); lens.frustumCulled = false;
  const lp = new THREE.Vector3(); sig.forEach((f, i) => { for (let j = 0; j < 3; j++) { lp.set(-.142, 5.76 - j * .31, -4.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.yaw); o3.position.set(f.x + lp.x, CURB + lp.y, f.z + lp.z); o3.rotation.set(0, f.yaw, 0); o3.scale.setScalar(1); o3.updateMatrix(); lens.setMatrixAt(i * 3 + j, o3.matrix); } }); scene.add(lens);
  let shown = ''; const lights = t => { const a = light(true, t), b = light(false, t); if (a + b === shown) return; shown = a + b; sig.forEach((f, i) => { const s = i % 2 ? a : b; ['red', 'yellow', 'green'].forEach((n, j) => lens.setColorAt(i * 3 + j, s === n ? ON[j] : OFF[j])); }); lens.instanceColor.needsUpdate = true; };

  /* River */
  const waves = canvas(256, 256, (g, w, h) => {
    const im = g.createImageData(w, h), H = (x, y) => { const a = x / w * 6.2832, b = y / h * 6.2832; return Math.sin(a * 3 + 2 * Math.sin(b * 2)) + Math.sin(b * 4 + 1.5 * Math.sin(a * 3)) + .6 * Math.sin(a * 7 + b * 5) + .5 * Math.sin(b * 9 - a * 6) + .3 * Math.sin(a * 15 + b * 13); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; im.data[i] = 128 + 78 * (H(x - 1, y) - H(x + 1, y)); im.data[i + 1] = 128 + 78 * (H(x, y - 1) - H(x, y + 1)); im.data[i + 2] = 235; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }, true, false);
  waves.repeat.set(97, 113);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(1600, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x24505c, roughness: .16, metalness: .15, normalMap: waves, normalScale: new THREE.Vector2(.25, .25) })); sea.position.y = -1.6; scene.add(sea);
  /* Falling posts: tip over the way they were hit, bounce once, lie still */
  const tips = [], axis = new THREE.Vector3(), lean = new THREE.Matrix4(), base = new THREE.Matrix4(), q4 = new THREE.Quaternion(), qb = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3(), lensAt = new Map(sig.map((f, i) => [f, i]));
  function pose(f, a, dx, dz) { const [m, i] = f.slot; q4.setFromAxisAngle(axis.set(dz, 0, -dx), a); lean.makeRotationFromQuaternion(q4); base.compose(at.set(0, 0, 0), q4.setFromAxisAngle(axis.set(0, 1, 0), f.yaw), one.setScalar(f.s || 1)); lean.multiply(base).setPosition(f.x, CURB + .06 * Math.min(1, a), f.z); m.setMatrixAt(i, lean); m.instanceMatrix.needsUpdate = true;
    if (lensAt.has(f)) { const n = lensAt.get(f); for (let j = 0; j < 3; j++) { base.makeTranslation(-.142, 5.76 - j * .31, -4.3).premultiply(lean); lens.setMatrixAt(n * 3 + j, base); } lens.instanceMatrix.needsUpdate = true; } }
  const L = { view: 1, fell(f, dx, dz) { if (f.type === 'rail') tips.push({ f, dx, dz, a: .02, v: 2.4, lie: 1.02 }); else tips.push({ f, dx, dz, a: .02, v: f.fence ? 3 : 1.1, lie: 1.52 }); },
    loose(list, k) { for (const l of list) { if (!l.moved) continue; l.moved = !l.body.isSleeping(); const [m, i] = l.f.slot; lean.compose(at.set(l.p0.x + (l.p1.x - l.p0.x) * k, l.p0.y + (l.p1.y - l.p0.y) * k, l.p0.z + (l.p1.z - l.p0.z) * k), q4.set(l.q0.x, l.q0.y, l.q0.z, l.q0.w).slerp(qb.set(l.q1.x, l.q1.y, l.q1.z, l.q1.w), k), one.setScalar(l.f.s || 1)); m.setMatrixAt(i, lean); m.instanceMatrix.needsUpdate = true; } }, raise(f) { for (let i = tips.length; i--;) if (tips[i].f === f) tips.splice(i, 1); pose(f, 0, 0, 1); }, update(dt, t, eye) { for (let i = tips.length; i--;) { const p = tips[i]; p.v += dt * (2.2 + 9 * Math.sin(p.a)); p.a += p.v * dt; if (p.a > p.lie) { p.a = p.lie; if (p.v > 1.2) p.v *= -.22; else { pose(p.f, p.lie, p.dx, p.dz); tips.splice(i, 1); continue; } } pose(p.f, Math.max(.01, p.a), p.dx, p.dz); } waves.offset.x += dt * .02; waves.offset.y += dt * .013; lights(t); for (const c of chunks) c.m.visible = Math.hypot(c.cx - eye.x, c.cz - eye.z) < c.far * L.view; } }; return L;
}

/* Smashable things, drawn as instances and placed from the physics each frame */
export function makeProps(scene, items, kit) {
  const INK = [0xd8432e, 0x2f6fb5, 0xf0c02c, 0xf2f0ea, 0x2c8a57], tc = new THREE.Color();
  const sets = ['crate', 'drum', 'cone', 'trash', 'newsbox'].map(k => { const list = items.filter(i => i.type === k), im = tintedMesh(kit, k, list.length); list.forEach((_, n) => { tc.set(INK[n % 5]); im.tint.setXYZ(n, tc.r, tc.g, tc.b); }); scene.add(im); return { list, im }; });
  for (const i of items) { i.p0 = new THREE.Vector3(); i.p1 = new THREE.Vector3(); i.q0 = new THREE.Quaternion(); i.q1 = new THREE.Quaternion(); }
  const read = i => { const p = i.body.translation(), q = i.body.rotation(); i.p1.set(p.x, p.y, p.z); i.q1.set(q.x, q.y, q.z, q.w); };
  items.forEach(i => { read(i); i.p0.copy(i.p1); i.q0.copy(i.q1); });
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1); let first = true;
  return {
    capture() { for (const i of items) if (!i.body.isSleeping() || i.live) { i.p0.copy(i.p1); i.q0.copy(i.q1); read(i); i.live = i.p0.distanceToSquared(i.p1) > 1e-10 || !i.body.isSleeping(); i.dirty = true; } },
    snap() { items.forEach(i => { read(i); i.p0.copy(i.p1); i.q0.copy(i.q1); i.dirty = true; }); },
    draw(a, eye) { for (const { list, im } of sets) { let n = 0; list.forEach((i, k) => { if ((i.p1.x - eye.x) ** 2 + (i.p1.z - eye.z) ** 2 > 14400) return; im.setMatrixAt(n, M.compose(P.lerpVectors(i.p0, i.p1, a), Q.slerpQuaternions(i.q0, i.q1, a), one)); tc.set(INK[k % 5]); im.tint.setXYZ(n++, tc.r, tc.g, tc.b); }); im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = im.tint.needsUpdate = true; } },
  };
}
