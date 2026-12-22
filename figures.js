// Draws the Blender-made people. One instanced mesh per character; each person has a row of bone matrices in a texture.
import * as THREE from 'three';
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const SKIN = [0xf2c9a8, 0xe3ab82, 0xc98d62, 0x9c6844, 0x70482f], HAIR = [0x2a1c14, 0x4a2f1c, 0x7a4a24, 0xc99a52, 0x17171b, 0x9a948e];
export const palette = (skin, hair, top, bottom) => [skin, hair, top, bottom].map(h => new THREE.Color(h));

let files = null; // read once, also for the mirror
export async function loadFigures(scene, max = 180, only = null) {
  files ??= Promise.all(['./people.json', './player.json'].map(async f => (await fetch(f)).json())).then(([a, b]) => { Object.assign(a.people, b); return a; }); const data = await files, B = data.bones.length, F = B * 12, W = B * 3;
  const clips = {}; for (const k in data.clips) clips[k] = { n: data.clips[k].n, m: new Float32Array(bytes(data.clips[k].m)) };
  const buf = new Float32Array(W * 4 * max), tex = new THREE.DataTexture(buf, W, max, THREE.RGBAFormat, THREE.FloatType);
  const head = `attribute vec4 aCol, aJ, aW; attribute vec2 iRow; attribute vec3 iA, iB, iC, iD; uniform highp sampler2D bones; varying vec3 vC; varying float vGlow;
    mat4 bone(float b){ ivec2 p = ivec2(int(b + .5) * 3, int(iRow.x + .5)); return transpose(mat4(texelFetch(bones, p, 0), texelFetch(bones, p + ivec2(1, 0), 0), texelFetch(bones, p + ivec2(2, 0), 0), vec4(0., 0., 0., 1.))); }
    mat4 skin(){ return bone(aJ.x) * aW.x + bone(aJ.y) * aW.y + bone(aJ.z) * aW.z + bone(aJ.w) * aW.w; }\n`;
  const patch = (m, depth) => { m.onBeforeCompile = s => {
    s.uniforms.bones = { value: tex }; s.vertexShader = head + s.vertexShader.replace('#include <begin_vertex>', `mat4 sk = skin(); vec3 transformed = (sk * vec4(position, 1.)).xyz; ${depth ? '' : 'float r = floor(aCol.a * 4. + .5); vC = aCol.rgb * 1.2 * (r < .5 ? vec3(1.) : r < 1.5 ? iA : r < 2.5 ? iB : r < 3.5 ? iC : iD); vGlow = iRow.y;'}`);
    if (!depth) { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = mat3(skin()) * normal;'); s.fragmentShader = 'varying vec3 vC; varying float vGlow;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vC;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vC * vGlow;'); }
  }; return m; };
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: .78 })), shadow = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), true), sets = {};
  const lists = {}; for (const k in data.people) { lists[k] = data.people[k]; lists[k + '~'] = data.people[k].lod; }
  for (const k in lists) {
    if (only && !only(k)) continue;
    const d = lists[k], g = new THREE.BufferGeometry(), P = new Int16Array(bytes(d.p)), pos = new Float32Array(P.length); for (let i = 0; i < P.length; i++) pos[i] = P[i] / 10000;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(d.nr)), v => v / 127), 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(bytes(d.c)), 4, true)); g.setAttribute('aJ', new THREE.BufferAttribute(new Uint8Array(bytes(d.j)), 4)); g.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(bytes(d.w)), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.i)), 1));
    const n = /^[mf]_/.test(k) ? 12 : 34, at = {}; for (const [a, s] of [['iRow', 2], ['iA', 3], ['iB', 3], ['iC', 3], ['iD', 3]]) { at[a] = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); at[a].setUsage(THREE.DynamicDrawUsage); g.setAttribute(a, at[a]); }
    const im = new THREE.InstancedMesh(g, mat, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.customDepthMaterial = shadow; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.count = 0; scene.add(im); sets[k] = { im, at, n };
  }
  let row = 0;
  /* Upper body overlay: aim or punch with the arms while the legs keep walking. Follows the hips, and tilts up and down. */
  const upper = data.bones.map(b => !/hips|thigh|shin|foot/.test(b)), tmp = new Float32Array(F), handR = data.bones.indexOf('handR');
  const PIVOT = 1.12, hipY = .95;
  function overlay(o, clip, f, loop, w, pitch, turn = 0, lean = 0) {
    const c = clips[clip], i = Math.floor(f), t = f - i, a = (loop ? i % c.n : Math.min(c.n - 1, i)) * F, b = (loop ? (i + 1) % c.n : Math.min(c.n - 1, i + 1)) * F; for (let j = 0; j < F; j++) tmp[j] = c.m[a + j] * (1 - t) + c.m[b + j] * t;
    const dx = buf[o + 1] * hipY + buf[o + 3] - tmp[1] * hipY - tmp[3], dy = buf[o + 5] * hipY + buf[o + 7] - tmp[5] * hipY - tmp[7], dz = buf[o + 9] * hipY + buf[o + 11] - tmp[9] * hipY - tmp[11], cs = Math.cos(-pitch), sn = Math.sin(-pitch), hx = buf[o + 1] * hipY + buf[o + 3], hy = buf[o + 5] * hipY + buf[o + 7], hz = buf[o + 9] * hipY + buf[o + 11], ct = Math.cos(turn), st = Math.sin(turn), cl = Math.cos(lean), sl = Math.sin(lean);
    for (let k = 0; k < B; k++) { if (!upper[k]) continue; const q = k * 12; for (let j = 0; j < 4; j++) { let X = tmp[q + j] + (j === 3 ? dx : 0); const y = tmp[q + 4 + j] - (j === 3 ? PIVOT : 0), z = tmp[q + 8 + j], t3 = j === 3 ? 1 : 0; let Y = y * cs - z * sn + t3 * (PIVOT + dy), Z = y * sn + z * cs + t3 * dz; if (turn || lean) { X -= hx * t3; Y -= hy * t3; Z -= hz * t3; const x1 = X * ct + Z * st, z1 = Z * ct - X * st; X = x1 * cl + Y * sl + hx * t3; Y = Y * cl - x1 * sl + hy * t3; Z = z1 + hz * t3; } buf[o + q + j] += (X - buf[o + q + j]) * w; buf[o + q + 4 + j] += (Y - buf[o + q + 4 + j]) * w; buf[o + q + 8 + j] += (Z - buf[o + q + 8 + j]) * w; } }
  }
  const M4 = (a, o) => new THREE.Matrix4().set(a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4], a[o + 5], a[o + 6], a[o + 7], a[o + 8], a[o + 9], a[o + 10], a[o + 11], 0, 0, 0, 1);
  const hold = {}; for (const k in data.grip) hold[k] = M4(clips[k].m, handR * 12).invert().multiply(new THREE.Matrix4().makeTranslation(...data.grip[k])); // gun relative to the right hand
  // Read a clip at a position given in frames, blending neighbouring frames so slow motion stays smooth
  const mixIn = (clip, f, loop, weight, o, first) => { const c = clips[clip], n = c.n, i = Math.floor(f), t = f - i, a = (loop ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i))) * F, b = (loop ? (((i + 1) % n) + n) % n : Math.min(n - 1, Math.max(0, i + 1))) * F; for (let j = 0; j < F; j++) { const v = (c.m[a + j] * (1 - t) + c.m[b + j] * t) * weight; buf[o + j] = first ? v : buf[o + j] + v; } };
  const put = (s, matrix, pal, glow, r) => { if (!s) return; const i = s.im.count; if (i >= s.n) return; s.im.count++; s.im.setMatrixAt(i, matrix); s.at.iRow.setXY(i, r, glow); ['iA', 'iB', 'iC', 'iD'].forEach((a, j) => s.at[a].setXYZ(i, pal[j].r, pal[j].g, pal[j].b)); };
  const S = {
    stride: data.stride, near: 1, frames: k => clips[k].n, kinds: ['man', 'woman', 'dress', 'dad', 'teen', 'tourist'],
    begin() { row = 0; for (const k in sets) sets[k].im.count = 0; },
    // poses: [[clip, position 0..1 (loops) or frame, weight], ...]
    add(kind, matrix, pal, glow, poses, over, far, twist) {
      if (Array.isArray(kind)) { const r = S.add(kind[0], matrix, pal, glow, poses, over, far, twist); if (r !== undefined) for (let j = 1; j < kind.length; j++) put(sets[far ? kind[j] + '~' : kind[j]], matrix, pal, glow, r); return r; } // a player: several pieces moved by the same bones
      const s = sets[far ? kind + '~' : kind], i = s.im.count; if (i >= s.n || row >= max) return; put(s, matrix, pal, glow, row);
      let first = true; for (const [c, p, w, still] of poses) if (w > .001) { mixIn(c, still ? p : p * clips[c].n, !still, w, row * W * 4, first); first = false; }
      if (twist) { const o = row * W * 4, c = Math.cos(twist), s_ = Math.sin(twist); for (let k = 0; k < B; k++) if (!upper[k]) for (let j = 0; j < 4; j++) { const q = o + k * 12 + j, x = buf[q], z = buf[q + 8]; buf[q] = c * x + s_ * z; buf[q + 8] = c * z - s_ * x; } } // legs run one way while the body faces another
      if (over) for (const [c, p, w, loop, pitch, turn, lean] of over) if (w > .001) overlay(row * W * 4, c, loop ? p * clips[c].n : p, loop, w, pitch || 0, turn, lean);
      return row++;
    },
    // world matrix for a gun held in someone's right hand
    gun(r, matrix, grip, out) { return out.copy(matrix).multiply(M4(buf, r * W * 4 + handR * 12)).multiply(hold[grip]); },
    end() { tex.needsUpdate = true; for (const k in sets) { const s = sets[k]; s.im.visible = s.im.count > 0; if (!s.im.count) continue; s.im.instanceMatrix.needsUpdate = true; for (const a in s.at) s.at[a].needsUpdate = true; } },
  };
  return S;
}
const seat = new THREE.Matrix4(), seatOff = new THREE.Matrix4().makeTranslation(.36, 0, 0);
const lean = new THREE.Matrix4().makeTranslation(0, .6, -.17).multiply(new THREE.Matrix4().makeRotationX(.42)).multiply(new THREE.Matrix4().makeRotationZ(-.16)).multiply(new THREE.Matrix4().makeTranslation(0, -.6, .17));
const seatOff2 = new THREE.Matrix4().makeTranslation(-.36, 0, 0);
// gun: { w: how far it is raised, yaw, pitch: where it points, seen from the car }. Returns the gun's place when it is up.
const held = new THREE.Matrix4(), carQ = new THREE.Quaternion(), aimQ = new THREE.Quaternion(), aimE = new THREE.Euler(0, 0, 0, 'YXZ'), hp = new THREE.Vector3(), hs = new THREE.Vector3(), reach = new THREE.Matrix4();
export function drawDriver(figs, kind, carMatrix, pal, steer, far, slump, other, gun) { seat.multiplyMatrices(carMatrix, other ? seatOff2 : seatOff); if (slump) seat.multiply(lean); const up = gun && gun.w > .02, y = up ? THREE.MathUtils.clamp(gun.yaw, -2.5, 2.5) : 0, out = up ? Math.max(0, Math.cos(y)) * (y > -.35 ? 1 : Math.max(0, 1 + (y + .35) * 2)) : 0; if (up) { carMatrix.decompose(hp, carQ, hs); seat.multiply(reach.makeTranslation(gun.w * (.04 + .16 * out), gun.w * .09, 0)); } const row = figs.add(kind, seat, pal, .42, [['drive', 7 + THREE.MathUtils.clamp(steer / .3, -1, 1) * 7, 1, true]], up ? [['aim1', 0, gun.w, false, gun.pitch + .3, y + .5 * out, .3 * out]] : null, far); if (!up || row === undefined) return null; figs.gun(row, seat, 'aim1', held).decompose(hp, aimQ, hs); return held.compose(hp, carQ.multiply(aimQ.setFromEuler(aimE.set(-gun.pitch, gun.yaw, 0))), hs.set(1, 1, 1)); }
