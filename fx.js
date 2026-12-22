// Smoke, blood, sparks, tracers, splats on the ground, skid marks and explosions.
import * as THREE from 'three';
export function makeFx(scene) {
  const N = 420, puffs = Array.from({ length: N }, () => ({ life: 0 })), g = new THREE.BufferGeometry(), pp = new Float32Array(N * 3), pa = new Float32Array(N * 2), pc = new Float32Array(N * 3); let pi = 0;
  g.setAttribute('position', new THREE.BufferAttribute(pp, 3)); g.setAttribute('a', new THREE.BufferAttribute(pa, 2)); g.setAttribute('c', new THREE.BufferAttribute(pc, 3));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } },
    vertexShader: 'attribute vec2 a; attribute vec3 c; varying float o; varying vec3 k; uniform float h; void main(){o=a.y;k=c;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(500.,a.x*h/max(.5,-p.z));}',
    fragmentShader: 'varying float o; varying vec3 k; void main(){vec2 d=gl_PointCoord-.5;float r=length(d)*2.;if(r>1.||o<=0.)discard;gl_FragColor=vec4(k*(1.05-.35*gl_PointCoord.y),min(1.,o)*pow(1.-r,o>1.?.35:1.4));}' });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 9; scene.add(pts);
  const puff = (x, y, z, vx, vy, vz, size, life, col, op, fall = 0, grow = 2.2) => { const q = puffs[pi = (pi + 1) % N]; Object.assign(q, { x, y, z, vx, vy, vz, size, life, max: life, op, fall, grow }); pc.set(col, pi * 3); };
  const r = k => (Math.random() - .5) * k;

  /* Splats lie flat on the ground and slowly spread */
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; { const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.283, d = 62 + 20 * Math.sin(i * 1.7) + 12 * Math.sin(i * 4.1 + 1); x.lineTo(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); } x.fill(); for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 80 + (i * 37) % 42; x.beginPath(); x.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + (i * 13) % 8, 0, 7); x.fill(); } }
  const S = 320, splat = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5c0003, roughness: .34, metalness: 0, envMapIntensity: .3, opacity: .97, alphaMap: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), S), spots = Array.from({ length: S }, () => ({ s: 0, to: 0, x: 0, y: -50, z: 0, r: 0 })); let si = 0, dirty = true; splat.frustumCulled = false; splat.renderOrder = 6; splat.receiveShadow = true; scene.add(splat); const o = new THREE.Object3D();

  // speed: share of full size reached per second; wait: seconds before it appears; long: stretch along its direction
  const drop = (x, y, z, size, speed, wait, a, long) => { Object.assign(spots[si = (si + 1) % S], { x, y: y + .012 + (si % 9) * .0012, z, s: 0, to: size, r: a, speed, wait, long }); dirty = true; };

  /* Skid marks */
  const SK = 1200, sp = new Float32Array(SK * 18), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); let ki = 0;
  const skids = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x0c0c0e, transparent: true, opacity: .45, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); skids.frustumCulled = false; skids.renderOrder = 5; scene.add(skids);

  /* Tracers and flashes */
  const T = 24, tg = new THREE.BufferGeometry(), tp = new Float32Array(T * 6), tc = new Float32Array(T * 6), tr = Array.from({ length: T }, () => 0); let ti = 0; tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tc, 3)); const lines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); lines.frustumCulled = false; scene.add(lines);
  const flash = new THREE.PointLight(0xffb45a, 0, 14, 1.6); scene.add(flash);
  return {
    puff, setHeight(h) { mat.uniforms.h.value = h; },
    // a splash that also lands: droplets become marks on the ground, thrown the way the hit was going
    spill(x, ground_, z, dx, dz, n = 7, size = 1) { const l = Math.hypot(dx, dz) || 1; for (let i = 0; i < n; i++) { const d = Math.random() * 2.4 * size, a = Math.atan2(dx, dz) + r(1.5); drop(x + Math.sin(a) * d + r(.4), ground_, z + Math.cos(a) * d + r(.4), (.12 + Math.random() * .42) * size, 9, .08 + d * .1, a, 1 + Math.min(1.3, d * .5)); } },
    smear(x, y, z, a, w = .5) { drop(x, y, z, w, 9, 0, a, 1.8); },
    pool(x, y, z, size) { drop(x, y, z, size, .16, 0, Math.random() * 6, 1); drop(x + r(size * .5), y, z + r(size * .5), size * .62, .2, .8, Math.random() * 6, 1.1); drop(x + r(size * .7), y, z + r(size * .7), size * .45, .25, 1.5, Math.random() * 6, 1); },
    blood(x, y, z, dx, dz, n = 12) { for (let i = 0; i < n; i++) puff(x + r(.2), y + r(.3), z + r(.2), dx * (.2 + Math.random() * .5) + r(2.4), 1 + Math.random() * 2.6, dz * (.2 + Math.random() * .5) + r(2.4), .08 + Math.random() * .16, .5 + Math.random() * .5, [.40, .006, .008], 1.6, 9, .1); },
    spark(x, y, z, n = 7) { for (let i = 0; i < n; i++) puff(x, y, z, r(5), Math.random() * 4, r(5), .05, .25 + Math.random() * .2, [1, .75, .3], 1.6, 9, 0); puff(x, y, z, 0, .6, 0, .3, .5, [.6, .58, .55], .35); },
    tracer(a, b) { ti = (ti + 1) % T; tp.set([a.x, a.y, a.z, b.x, b.y, b.z], ti * 6); tr[ti] = 1; tg.attributes.position.needsUpdate = true; },
    muzzle(p, big = 1) { flash.position.copy(p); flash.intensity = 30 * big; puff(p.x, p.y, p.z, 0, 0, 0, .35 * big, .05, [1, .82, .4], 1.8, 0, 0); puff(p.x, p.y, p.z, r(.4), .5, r(.4), .2 * big, .5, [.7, .7, .7], .25); },
    boom(x, y, z) { flash.position.set(x, y + 1, z); flash.intensity = 900; for (let i = 0; i < 26; i++) puff(x + r(1.5), y + Math.random() * 1.5, z + r(1.5), r(9), 2 + Math.random() * 7, r(9), 1 + Math.random() * 1.3, .35 + Math.random() * .35, i % 3 ? [1, .5, .1] : [1, .85, .4], 1.3, 0, 1.4); for (let i = 0; i < 24; i++) puff(x + r(2), y + Math.random() * 2, z + r(2), r(4), 1.5 + Math.random() * 3.5, r(4), 1.6 + Math.random() * 1.6, 1.6 + Math.random() * 1.6, [.13, .12, .12], .7); },
    skid(j, a, b) { sp.set([a[0].x, a[0].y, a[0].z, a[1].x, a[1].y, a[1].z, b[1].x, b[1].y, b[1].z, a[0].x, a[0].y, a[0].z, b[1].x, b[1].y, b[1].z, b[0].x, b[0].y, b[0].z], ki * 18); ki = (ki + 1) % SK; sg.attributes.position.needsUpdate = true; },
    update(dt) {
      puffs.forEach((q, i) => { if (q.life > 0) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const dr = 1 - Math.min(1, dt * (q.fall ? .4 : 1.2)); q.vx *= dr; q.vz *= dr; q.vy = q.fall ? q.vy - q.fall * dt : q.vy * dr; const k = 1 - q.life / q.max; pp.set([q.x, q.y, q.z], i * 3); pa.set([q.size * (1 + k * q.grow), q.life > 0 ? q.op > 1 ? q.op * (k > .7 ? (1 - k) / .3 : 1) + (k > .7 ? 0 : 0) : q.op * (1 - k) : 0], i * 2); } else pa[i * 2 + 1] = 0; });
      for (const k of ['position', 'a', 'c']) g.attributes[k].needsUpdate = true; flash.intensity *= Math.exp(-dt * 28);
      tr.forEach((v, i) => { tr[i] = Math.max(0, v - dt * 14); const c = tr[i]; tc.set([c * .3, c * .25, c * .15, c, c * .85, c * .5], i * 6); }); tg.attributes.color.needsUpdate = true;
      for (const s of spots) if (s.s < s.to) { if (s.wait > 0) { s.wait -= dt; continue; } s.s = Math.min(s.to, s.s + dt * s.to * s.speed * (s.speed < 1 ? 1.6 - 1.3 * s.s / s.to : 1)); dirty = true; }
      if (dirty) { spots.forEach((s, i) => { o.position.set(s.x, s.y, s.z); o.rotation.set(0, s.r, 0); const k = Math.max(.001, s.s); o.scale.set(k, 1, k * (s.long || 1)); o.updateMatrix(); splat.setMatrixAt(i, o.matrix); }); splat.instanceMatrix.needsUpdate = true; dirty = false; }
    },
  };
}
