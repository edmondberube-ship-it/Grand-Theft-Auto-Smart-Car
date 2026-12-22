// Loads the Blender models (street furniture, vehicles, guns) and their shared material.
import * as THREE from 'three';
import { fit } from './device.js';
export const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export const getJSON = async f => (await fetch(f)).json();

// Vertex alpha says how a surface shines: 0 matte, 1 polished, 2 glass, 3 paint (takes the instance colour), 4 glowing
export function kitMaterial(tint = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: .8 });
  m.onBeforeCompile = s => {
    s.vertexShader = `attribute vec4 kc; ${tint ? 'attribute vec3 iTint;' : ''} varying vec3 vK; varying float vF;\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vF = floor(kc.a * 4. + .5); vK = kc.rgb * kc.rgb; ${tint ? 'if (vF > 2.5 && vF < 3.5) vK *= iTint;' : ''}`);
    s.fragmentShader = 'varying vec3 vK; varying float vF;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vK;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vF < .5 ? .85 : vF < 1.5 ? .36 : vF < 2.5 ? .07 : vF < 3.5 ? .24 : .5;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vF < .5 ? 0. : vF < 1.5 ? .4 : vF < 2.5 ? .25 : vF < 3.5 ? .12 : 0.;')
      .replace('#include <emissivemap_fragment>', 'if (vF > 3.5) totalEmissiveRadiance += vK * .8;');
  };
  m.customProgramCacheKey = () => 'kit' + tint; return m;
}
export async function loadKit() {
  const data = await getJSON('./models.json'), geo = {};
  for (const k in data) {
    const d = data[k], P = new Int16Array(bytes(d.p)), pos = new Float32Array(P.length), g = geo[k] = new THREE.BufferGeometry(); for (let i = 0; i < P.length; i++) pos[i] = P[i] * d.q;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(d.n)), v => v / 127), 3)); g.setAttribute('kc', new THREE.BufferAttribute(new Uint8Array(bytes(d.c)), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(d.i)), 1));
  }
  // Weapons that come with their own textures
  const skins = {}, L = new THREE.TextureLoader(), f32 = (a, k) => Float32Array.from(a, v => v * k);
  await Promise.all([['pistol', 'glock'], ...['revolver', 'smg', 'shotgun', 'rifle', 'sniper', 'rocket'].map(k => [k, 'g_' + k])].map(async ([id, f]) => {
    const [d, ...tex] = await Promise.all([getJSON(`./${f}.json`), ...['color', 'normal', 'rm'].map(k => L.loadAsync(`./${f}_${k}.webp`))]), g = geo[id] = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(f32(new Int16Array(bytes(d.p)), d.q), 3)); g.setAttribute('normal', new THREE.BufferAttribute(f32(new Int8Array(bytes(d.n)), 1 / 127), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bytes(d.u)), 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(d.i)), 1));
    for (const t of tex) { t.image = fit(t.image, 512); t.anisotropy = 4; } tex[0].colorSpace = THREE.SRGBColorSpace; skins[id] = new THREE.MeshStandardMaterial({ map: tex[0], normalMap: tex[1], roughnessMap: tex[2], metalnessMap: tex[2], roughness: 1, metalness: 1, envMapIntensity: 1.4 });
  }));
  return { geo, skins, plain: kitMaterial(), tinted: kitMaterial(true) };
}
// An instanced mesh whose painted parts can be coloured per copy
export function tintedMesh(kit, name, n) { const g = kit.geo[name].clone(), a = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); g.setAttribute('iTint', a); const m = new THREE.InstancedMesh(g, kit.tinted, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.tint = a; return m; }
