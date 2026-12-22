// The mirror in the hair and clothes shops: your character on its own little stage. Drag to turn.
import * as THREE from 'three';
import { loadFigures, palette } from './figures.js';
import { pieces, paint } from './look.js';
export function makeMirror(canvas) {
  let R = null, scene, cam, figs, on = false, look = null, close = false, yaw = .35, spin = 0, last = 0, t = 0, raf = 0, down = null, zoom = 0; const pal = palette(0, 0, 0, 0), M = new THREE.Matrix4();
  async function build() {
    R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 1, .1, 20);
    const key = new THREE.DirectionalLight(0xfff0dd, 2.6); key.position.set(1.4, 2.6, 3); const rim = new THREE.DirectionalLight(0x9fc4ff, 1.6); rim.position.set(-2, 2, -2.4); scene.add(key, rim, new THREE.HemisphereLight(0xdfeaf5, 0x6b5d50, 1.7));
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(.5, .54, .07, 48), new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: .6 })); floor.position.y = -.035; scene.add(floor); figs = await loadFigures(scene, 2, k => /^[mf]_/.test(k) && !k.endsWith('~'));
  }
  function draw(now) {
    if (!on) return; raf = requestAnimationFrame(draw); const dt = Math.min(.05, (now - last) / 1000); last = now; S.step(dt);
  }
  canvas.addEventListener('pointerdown', e => { down = e.clientX; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointermove', e => { if (down !== null) { yaw += (e.clientX - down) * .012; down = e.clientX; } }); for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, () => { down = null; });
  const S = {
    turn(d) { yaw += d; },
    set(o, head) { look = o; close = head; },
    step(dt) {
      if (!figs || !look) return; const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; const pr = Math.min(2, devicePixelRatio || 1); if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) { R.setPixelRatio(pr); R.setSize(w, h, false); }
      t += dt; zoom += ((close ? 1 : 0) - zoom) * (1 - Math.exp(-7 * dt)); const y = .9 + .68 * zoom, tall = 2.02 - 1.38 * zoom, wide = 1.15 - .45 * zoom, a = w / h, d = Math.max(tall, wide / a) / 2 / Math.tan(13 * Math.PI / 180); cam.aspect = a; cam.position.set(0, y + .12, d); cam.lookAt(0, y, 0); cam.updateProjectionMatrix();
      figs.begin(); figs.add(pieces(look), M.makeRotationY(yaw), paint(pal, look), 0, [['idle', t * .32, 1]]); figs.end(); R.render(scene, cam);
    },
    async open() { if (on) return; on = true; try { if (!R) await build(); } catch { on = false; canvas.hidden = true; return; } last = performance.now(); cancelAnimationFrame(raf); if (on) raf = requestAnimationFrame(draw); },
    close() { on = false; cancelAnimationFrame(raf); },
  };
  return S;
}
