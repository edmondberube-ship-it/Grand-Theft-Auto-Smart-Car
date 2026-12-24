// Game loop: driving, walking, shooting, slow motion, camera and the on-screen readouts.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { createPhysics, DT, MAX_KMH } from './physics.js';
import { loadKit } from './kit.js';
import { makeSky, makeScenery, makeProps, SUN } from './scenery.js';
import { loadCars } from './car.js';
import { loadFigures, drawDriver, palette } from './figures.js';
import { makePeople } from './people.js';
import { makePolice, LONG } from './police.js';
import { makeTraffic } from './traffic.js';
import { makePlayer } from './player.js';
import { makeArmoury, GUNS, byId, SMALL } from './weapons.js';
import { makePanels } from './help.js';
import { makeStore, TITLE } from './store.js';
import { pieces, paint } from './look.js';
import { makeMirror } from './mirror.js';
import { ICONS, drawIcon, badge as picture } from './icons.js';
import { makeGps, findRoute, GPS_INK } from './gps.js';
import { makeRider, makeLot, stolenRide } from './rides.js';
import { makeFx } from './fx.js';
import { makeSound } from './sound.js';
import { makeNet, makeCode, cleanCode } from './mp.js';
import { LEVELS, quality, setQuality, lite, ui, setTrack, twoFingers, joystick, controller, box, stage } from './device.js';
import { MENU, priceOf } from './garage.js';
import { makeShops, TOYS, toyById } from './shops.js';
import { ground, spawn, push, blocks, buildings, isRoad, onLand, shops, station, shopAt, inside, paths, EDGE_X, EDGE_Z, POND } from './world.js';

export const SLOW = .16; // how slow slow motion is: 0.16 = about one sixth speed

const $ = id => document.getElementById(id), clamp = THREE.MathUtils.clamp, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (k, dt) => 1 - Math.exp(-k * dt), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
let loaded = 0; const step = () => { loaded++; $('bar').style.width = Math.min(100, loaded / 17 * 100) + '%'; };

async function boot(saved) {
  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance', antialias: quality.name !== 'high' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xc6cdd3, 130, 1150);
  const camera = new THREE.PerspectiveCamera(55, 1, .2, 2200);
  const dome = makeSky(renderer, scene);
  const sun = new THREE.DirectionalLight(0xffe6c4, 3.3); sun.castShadow = true; sun.shadow.mapSize.set(LEVELS[quality.name].shadow, LEVELS[quality.name].shadow); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 330 }); scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0xc9dcf0, 0x6b655c, .55));
  const tick1 = p => p.then(v => (step(), v));
  const [, cars, figs, kit] = await Promise.all([tick1(RAPIER.init()), loadCars(scene, step), tick1(loadFigures(scene)), tick1(loadKit())]), model = cars.me;
  const land = await tick1(makeScenery(scene, kit));
  const phys = createPhysics(RAPIER), car = phys.car, things = makeProps(scene, phys.items, kit), fx = makeFx(scene), sound = makeSound();
  const player = makePlayer(phys), people = makePeople(figs, phys, fx), traffic = makeTraffic(scene, kit, figs, phys, cars.traffic, cars.makePolice), arms = makeArmoury(scene, kit);
  const flat = (x, z) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; };
  const who = () => { if (player.on) return { pos: player, vel: { x: player.vx, y: 0, z: player.vz }, f: { x: Math.sin(player.yaw), z: Math.cos(player.yaw) }, foot: true }; const f = phys.dir(0, 0, 1); return { pos: car.body.translation(), vel: car.body.linvel(), f: flat(f.x, f.z), foot: false }; };
  const police = makePolice(cars.makePolice, figs, phys, people, fx, who, traffic), myLook = palette(0xe3ab82, 0x3a2417, 0xe2452f, 0x2f4256);
  const garage = makeShops(scene, kit, model, people, phys, fx, sound, police, cars, arms), lot = makeLot(phys, makeRider(kit, cars), () => garage.mycar);
  people.limit = LEVELS[quality.name].people; traffic.limit = LEVELS[quality.name].cars; people.begin(spawn); traffic.update(0, spawn, null, fx); step();

  const net = makeNet({ scene, kit, cars, figs, phys, fx, arms }); phys.movers.push(mow => { for (const c of police.cops) if (c.on && !c.dead) mow(c.body, false); });

  /* Post effects: speed blur at full pace, colour fringe and vignette in slow motion, red edges when hurt */
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target); composer.addPass(new RenderPass(scene, camera));
  const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, blur: { value: 0 }, slow: { value: 0 }, pain: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 u; uniform sampler2D tDiffuse; uniform float blur,slow,pain; void main(){
      vec2 d=u-vec2(.5,.47); float r=dot(d,d); vec3 c=vec3(0.); float k=blur*smoothstep(.03,.4,r);
      for(int i=0;i<7;i++){ float f=float(i)/6.; vec2 p=u-d*k*f; float e=slow*r*.012; c+=vec3(texture2D(tDiffuse,p-d*e).r,texture2D(tDiffuse,p).g,texture2D(tDiffuse,p+d*e).b); } c/=7.;
      float l=dot(c,vec3(.3,.59,.11)); vec3 g=mix(vec3(l),c,.78)*mix(vec3(.80,.97,1.10),vec3(1.12,1.02,.90),smoothstep(.05,.8,l)); c=mix(c,g,slow); c*=1.-r*(.35+.75*slow); c=mix(c,vec3(.5,.01,.01)*(l+.15),pain*smoothstep(.08,.45,r)); gl_FragColor=vec4(c,1.); }` });
  composer.addPass(lens); composer.addPass(new OutputPass());
  let ratio = 1, post = true, odd = 1;
  // Graphics level: resolution, shadows, effects, crowds and how far you can see
  function applyQuality(n, moving) {
    const L = LEVELS[n]; quality.name = n; ratio = Math.min(devicePixelRatio, L.ratio); post = L.post; Object.assign(sun.shadow.camera, { left: -L.area, right: L.area, top: L.area, bottom: -L.area }); sun.shadow.camera.updateProjectionMatrix(); if (sun.shadow.mapSize.x !== L.shadow) { sun.shadow.mapSize.set(L.shadow, L.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; } renderer.shadowMap.autoUpdate = n !== 'low'; renderer.shadowMap.needsUpdate = true; odd = 1;
    traffic.limit = L.cars; traffic.close = L.close; police.limit = n === 'low' ? 5 : 8; people.detail = L.view * L.view; land.view = garage.view = L.view; scene.fog.near = 130 * L.view; scene.fog.far = 1150 * (.35 + .65 * L.view); if (moving) people.setLimit(L.people, who().pos); if (moving) resize();
  }
  const resize = () => { const w = box.w, h = box.h; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  applyQuality(quality.name); const fit = stage($('stage'), resize);
  $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); if (quality.auto) setQuality('low'); $('lost').hidden = false; }); $('again').onclick = () => location.reload();

  /* ---- Input ---- */
  const keys = new Set(), touch = { mx: 0, my: 0 }, gp = controller(); let slowOn = false, busted = 0, playing = false, paused = false, camMode = 0, shiftLock = false, wheel = null, trigger = false, aiming = false;
  const DRIVE = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'slow', KeyE: 'hand' }, body = document.body.classList;
  const go = () => { if (playing) return; playing = true; fit.play(); if (ui.touch && Math.min(screen.width, screen.height) < 600) { const E = document.documentElement, f = E.requestFullscreen || E.webkitRequestFullscreen; try { f?.call(E, { navigationUI: 'hide' })?.catch?.(() => {}); } catch { /* this phone has no full screen for pages */ } } body.add('playing'); sound.start(); $('view').focus(); if (ui.track && !ui.touch && !ui.pad && !ui.told()) toast('Trackpad controls are on. See How to play'); };
  const reset = () => { if (player.on) return; phys.respawn(); snap(); };
  const mute = () => { const m = sound.toggle(); $('mute').textContent = m ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', !m); };
  const rebuild = () => { phys.mend(null, land); phys.resetProps(); things.snap(); hud(); };
  const locked = () => document.pointerLockElement === $('view');
  const setLock = on => { shiftLock = on; body.toggle('locked', on); if (on) { if (player.on) { player.yaw = view.yaw; } else { view.yaw = camYaw ?? 0; view.pitch = -.12; } try { const p = $('view').requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* the page may not be allowed to; mouse movement still turns the view */ } } else if (locked()) document.exitPointerLock(); };
  const panels = makePanels({ start: () => go(), playing: () => playing, onClose: () => { if (playing) $('view').focus(); } });
  let myBody = []; const wear = () => { myBody = pieces(garage.outfit); paint(myLook, garage.outfit); }; let boostT = 0, gunsT = 0, gunsWas = 0; wear();
  const store = makeStore({ garage, arms, player, sound, hud: () => hud(), panels, wear, mirror: makeMirror($('mirror')), eat: (hp, fast) => { player.hp = Math.min(100, player.hp + hp); if (fast) boostT = 60; } });
  let wasLocked = false; document.addEventListener('pointerlockchange', () => { const l = locked(); if (wasLocked && !l && shiftLock) setLock(false); wasLocked = l; });
  const reload = () => { const g = arms.def, o = arms.own[arms.gun]; if (g.id === 'fist' || arms.reload > 0 || o.mag >= g.mag || o.left <= 0) return; arms.reload = arms.reloadFor = g.id === 'shotgun' || g.id === 'rocket' ? 1.8 : 1.4; sound.click(1200); };
  const equip = id => { if (arms.select(id)) { aimW = 0; sound.click(2200); hud(); } };
  // Caps Lock switches slow motion on and off. Macs send only a key-down when the light turns on and a key-up when it turns off.
  const mac = ui.mac;
  const typing = e => !!e.target?.closest?.('input'); // names and codes, not game keys
  addEventListener('keydown', e => { if (typing(e) || panels.open) return; if (e.code === 'CapsLock' && !e.repeat && playing) slowOn = !slowOn; });
  addEventListener('keyup', e => { if (e.code === 'CapsLock' && mac && playing) slowOn = !slowOn; });
  /* Trackpad: two fingers look around, a two-finger click switches aiming, X shoots, Z is slow motion and the arrow keys look while walking */
  const arrows = new Set(); let arrowT = 0, keyFire = false, fired = false, drop = false, aimAt = 0, aimWas = false, aimBy = 0;
  const pull = by => { keyFire = by; trigger = true; fired = drop = false; }, letGo = () => { if (trigger && !fired) drop = true; else trigger = false; }; // a quick tap still counts as one shot
  const aimOn = by => { aimWas = aiming; aimAt = performance.now(); aimBy = by; aiming = true; }, aimOff = () => { if (aimBy && aiming) aiming = ui.track && !aimWas && performance.now() - aimAt < 320; aimBy = 0; }; // trackpad: a short press keeps aiming, another one stops
  addEventListener('keydown', e => {
    if (typing(e) || panels.key(e) || body.contains('joining')) return; if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.target.closest?.('button') && (e.code === 'Space' || e.code === 'Enter')) { if (playing) e.preventDefault(); else return; }
    if (playing && toyList) { const i = /^Digit\d$/.test(e.code) ? (+e.code[5] + 9) % 10 : -1; if (e.code === 'KeyG' || e.code === 'Escape') { closeToys(); return; } if (i >= 0) { if (toyList[i]) holdToy(toyList[i]); return; } }
    if (mapOpen && (e.code === 'Escape' || e.code === 'KeyM')) { e.preventDefault(); if (!e.repeat) bigMap(); return; }
    if (mapOpen && (e.code === 'Tab' || e.code === 'Enter' || e.code === 'Space')) return; // for its buttons
    if (tuning) { if (e.code === 'Escape' || e.code === 'KeyF') closeGarage(); if (/^(Tab|Space|Arrow)/.test(e.code)) e.preventDefault(); return; }
    if (playing && e.code === 'KeyE' && (player.on || act === 'garage')) { e.preventDefault(); if (!e.repeat) use(); return; }
    if (playing && ui.track && (player.on || shiftLock) && e.code.startsWith('Arrow')) { e.preventDefault(); arrows.add(e.code); return; }
    const k = DRIVE[e.code]; if (k) { e.preventDefault(); go(); sound.start(); keys.add(k); return; } if (!playing) return;
    if (!player.on && /^Digit[1-8]$/.test(e.code) && !SMALL.includes(GUNS[+e.code[5] - 1].id)) toast('Only small guns in the car');
    if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) openWheel(); return; } if (e.repeat) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') setLock(!shiftLock); else if (e.code === 'KeyF') swap(); else if (e.code === 'KeyG') openToys(); else if (e.code === 'KeyQ' && player.on) aimOn('q'); else if (e.code === 'KeyX') { if (!wheel) pull(true); } else if (e.code === 'KeyZ') slowOn = !slowOn; else if (e.code === 'KeyR') player.on ? reload() : reset(); else if (e.code === 'KeyC') camMode = (camMode + 1) % 3; else if (e.code === 'KeyM') bigMap(); else if (e.code === 'KeyN') mute(); else if (e.code === 'KeyT') rebuild(); else if (e.code === 'Enter' && net.on && !e.repeat) { e.preventDefault(); talk(true); } else if (/^Digit[1-8]$/.test(e.code) && (player.on || SMALL.includes(GUNS[+e.code[5] - 1].id))) equip(GUNS[+e.code[5] - 1].id);
  });
  addEventListener('keyup', e => { if (typing(e)) return; if (e.code === 'KeyQ' && aimBy === 'q') aimOff(); if (e.code === 'KeyX' && keyFire) letGo(); arrows.delete(e.code); const k = DRIVE[e.code]; if (k) { keys.delete(k); if (playing) e.preventDefault(); } if (e.code === 'Tab' && wheel && !wheel.tap) closeWheel(true); });
  addEventListener('blur', () => { keys.clear(); arrows.clear(); trigger = aiming = false; for (const k in touch) touch[k] = 0; $('aim').classList.remove('on'); if (wheel) closeWheel(false); });
  document.addEventListener('visibilitychange', () => { paused = document.hidden; sound.quiet(paused); });
  $('go').onclick = go; $('mute').onclick = mute; $('reset').onclick = reset; $('rebuild').onclick = rebuild; $('cam').onclick = () => { camMode = (camMode + 1) % 3; }; $('swap').onclick = () => swap(); $('lock').onclick = () => setLock(!shiftLock); $('menu').onclick = () => { const on = body.toggle('menuing'); $('menu').setAttribute('aria-expanded', on); };
  $('person').onclick = () => { store.open('me'); };
  const showP = () => { $('pointer').textContent = ui.track ? 'Using: Trackpad' : 'Using: Mouse'; }; showP(); $('pointer').onclick = () => { setTrack(!ui.track); arrows.clear(); showP(); }; for (const i of ['settings', 'settings2']) $(i).addEventListener('click', showP);
  const names = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' }, showQ = () => { $('gfx').textContent = `Graphics: ${quality.auto ? 'Auto' : names[quality.name]}`; }; showQ(); $('gfx').onclick = () => { const L = ['auto', 'low', 'medium', 'high'], n = L[(L.indexOf(quality.auto ? 'auto' : quality.name) + 1) % 4]; setQuality(n); quality.auto = n === 'auto'; if (n !== 'auto') applyQuality(n, true); slowFrames = seen = 0; showQ(); };
  const fsEl = document.documentElement, fs = fsEl.requestFullscreen || fsEl.webkitRequestFullscreen; $('full').hidden = !fs || !(document.fullscreenEnabled || document.webkitFullscreenEnabled); $('full').onclick = () => { if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else { const q = fs.call(fsEl); q?.catch?.(() => {}); } };
  $('aim').onclick = () => { aiming = !aiming; $('aim').classList.toggle('on', aiming); }; $('load1').onclick = () => reload(); $('prompt').onclick = () => { if (act === 'use' || act === 'garage') use(); else if (act === 'car') swap(); }; joystick($('stick'), touch); addEventListener('pointerdown', () => { if (playing) sound.start(); }, true); let act = '';
  $('map').onclick = () => bigMap(); $('bigmap').onclick = e => { if (e.target === $('bigmap')) bigMap(); }; $('mapgo').onclick = () => bigMap(); $('mapoff').onclick = () => { gps.clear(); chip(); drawBig(); }; $('gps').onclick = () => bigMap(); $('bigmap').querySelector('canvas').onclick = pickPlace;
  $('toys').onclick = () => toyList ? closeToys() : openToys(); $('guns').onclick = () => { if (wheel) closeWheel(false); else openWheel(true); };
  let drag = null, dragId = null; // the one finger or button that turns the view
  for (const b of document.querySelectorAll('[data-k]')) { const k = b.dataset.k, on = e => { e.preventDefault(); touch[k] = 1; try { b.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } if (k === 'fire' && !drag) { drag = [e.clientX, e.clientY]; dragId = e.pointerId; } }, off = () => { touch[k] = 0; }; b.addEventListener('pointerdown', on); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, off); b.addEventListener('contextmenu', e => e.preventDefault()); }
  const view = { yaw: 0, pitch: -.12 }, look = { yaw: 0, pitch: 0, t: 0 }; let lastMouse = null; const ptr = { x: box.w / 2, y: box.h * .4 };
  const turn = (dx, dy, k = 1) => { const z = camera.fov / 60 * k; if (player.on || shiftLock) { view.yaw -= dx * .0026 * z; view.pitch = clamp(view.pitch - dy * .0024 * z, -1.15, 1.1); } else if (tuning) { tuneYaw -= dx * .009; look.pitch = clamp(look.pitch + dy * .005, -.25, .9); look.t = 1.5; } else { look.yaw -= dx * .006; look.pitch = clamp(look.pitch + dy * .004, -.25, .9); look.t = 1.5; } };
  $('view').addEventListener('contextmenu', e => e.preventDefault());
  // Mouse buttons use mouse events: pointer events only report the first button, so aiming would swallow the shot
  $('view').addEventListener('mousedown', e => { if (!playing) return; if (shiftLock && !locked()) { try { $('view').requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here */ } } if (tuning) return; if (e.button === 2 || mac && e.ctrlKey && e.button === 0) { if (player.on) aimOn('m'); } else if (e.button === 0) pull(false); });
  addEventListener('mouseup', e => { if (aimBy === 'm' && (e.button === 2 || mac && e.ctrlKey)) aimOff(); else if (e.button === 0 && !keyFire) letGo(); });
  $('view').addEventListener('webkitmouseforcewillbegin', e => e.preventDefault()); // a hard press on a Mac must not open the dictionary
  const spin = (dx, dy) => { wheel.x += dx; wheel.y += dy; const l = Math.hypot(wheel.x, wheel.y); if (l > 120) { wheel.x *= 120 / l; wheel.y *= 120 / l; } if (l > 28) pickSlot(Math.round(Math.atan2(wheel.x, -wheel.y) / (Math.PI / 4) + 8) % 8); };
  twoFingers((e, dx, dy) => {
    if (!playing || panels.open || mapOpen || toyList || ['joining', 'talking', 'menuing'].some(c => body.contains(c)) || tuning && e.target !== $('view')) return false;
    if (wheel) { if (!wheel.tap) spin(dx, dy); return true; } turn(dx, dy, player.on || shiftLock ? 1.5 : 1); return true;
  }, () => toast('Trackpad controls are on. See How to play'));
  $('view').addEventListener('pointerdown', e => { if (!playing) return; if (!tuning && e.pointerType === 'mouse' && e.button === 0 || drag) return; dragId = e.pointerId; drag = [e.clientX, e.clientY]; if (!locked()) try { $('view').setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } });
  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && !locked()) { ptr.x = clamp(e.clientX - box.x, 0, box.w); ptr.y = clamp(e.clientY - box.y, 0, box.h); }
    if (wheel && !wheel.tap) { spin(e.movementX, e.movementY); return; }
    if (locked()) return turn(e.movementX, e.movementY); if (shiftLock && e.pointerType === 'mouse') { turn(e.movementX, e.movementY); lastMouse = e.clientX; return; } if (!drag || e.pointerId !== dragId) return; const tk = player.on ? e.pointerType === 'touch' ? 2.2 : 1.5 : 1; turn((e.clientX - drag[0]) * tk, (e.clientY - drag[1]) * tk); drag = [e.clientX, e.clientY]; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId === dragId) drag = null; });
  const held = k => keys.has(k) || touch[k];

  /* ---- Weapon wheel ---- */
  $('wheel').innerHTML = GUNS.map((g, i) => `<button class="slot" data-i="${i}" style="--a:${i * 45}deg;--x:${i % 4};--y:${i >> 2}"><i></i><b>${g.name}</b><small></small></button>`).join('') + '<div id="wname"></div>';
  const slots = [...document.querySelectorAll('.slot')];
  function pickSlot(i) { const id = GUNS[i].id; const big = !player.on && !SMALL.includes(id); if (!arms.own[id] || big) i = -1; wheel.i = i; slots.forEach((s, j) => s.classList.toggle('hot', j === i)); $('wname').textContent = i < 0 ? big ? 'Only small guns in the car' : `${byId[id].name}: buy it at a gun shop` : GUNS[i].name; }
  function openWheel(tap = false) { if (player.dead || tuning || busted > 0) return; body.toggle('incar', !player.on); if (toyList) closeToys(); wheel = { x: 0, y: 0, i: GUNS.findIndex(g => g.id === arms.gun), tap }; slots.forEach((s, i) => { const o = arms.own[GUNS[i].id]; const big = !player.on && !SMALL.includes(GUNS[i].id); s.classList.toggle('none', !o || big); s.querySelector('small').textContent = big ? 'on foot only' : !o ? 'gun shop' : o.mag === undefined ? '' : `${o.mag} / ${o.left === Infinity ? '∞' : o.left}`; }); pickSlot(wheel.i); body.add('wheeling'); trigger = false; }
  function closeWheel(use) { if (use && wheel.i >= 0) equip(GUNS[wheel.i].id); wheel = null; body.remove('wheeling'); }
  slots.forEach((s, i) => { s.addEventListener('pointerenter', () => { if (wheel && !locked()) pickSlot(i); }); s.addEventListener('click', () => { if (wheel) { pickSlot(i); if (wheel.i >= 0) closeWheel(true); } }); });

  /* ---- Toy cars and the shop ---- */
  const getIn = () => ui.pad ? 'Press Y to get in' : ui.touch ? 'Tap Get in' : 'Press F to get in';
  let toyList = null, throwT = 9, tossed = true, handToy = null, aimedAt = null;
  const icon = t => `--x:${t.i % 5};--y:${Math.floor(t.i / 5)}`;
  function openToys() { if (!player.on) { toast(ui.pad ? 'Get out first: press Y' : ui.touch ? 'Get out of the car first' : 'Get out first: press F'); return; } if (player.dead || busted > 0) return; if (wheel) closeWheel(false); if (shiftLock) setLock(false); trigger = aiming = false; toyList = TOYS.filter(t => garage.owned.has(t.id)); $('toybox').innerHTML = `<h2>My toy cars</h2><div>${toyList.map((t, i) => `<button data-t="${t.id}"><i style="${icon(t)}"></i><b>${t.name}</b><small>${i < 10 ? `${(i + 1) % 10}: ` : ''}${t.top} km/h${t === garage.driving ? ', out now' : ''}</small></button>`).join('')}</div><p>Pick one, then throw it on the ground outside to drive it.${toyList.length < 2 ? ' Buy more at the toy shop on the square.' : ''}</p>`; for (const b of $('toybox').querySelectorAll('button')) b.onclick = () => holdToy(toyById[b.dataset.t]); body.add('toying'); }
  function closeToys() { toyList = null; body.remove('toying'); $('view').focus(); }
  function holdToy(t) { closeToys(); garage.sel = t.id; arms.gun = 'fist'; equip('toy'); toast(`${t.name}: throw it on the ground outside`); }
  const counter = () => { const s = player.on && shopAt(player.x, player.z); return s && TITLE[s.type] ? s : null; }, WHAT = { guns: 'buy guns and ammunition', burger: 'buy food', clothes: 'change your clothes', hair: 'change your hair' };
  function use() {
    if (tuning) return; if (den && act === 'garage') { openGarage(); return; } if (!player.on || player.dead) return; const t = garage.offer; if (!t) { const s = counter(); if (s) { trigger = aiming = false; touch.fire = 0; keys.clear(); if (shiftLock) setLock(false); store.open(s.type); } return; } const r = garage.buy(t);
    if (r === 'poor') { toast(`You need $${t.price - garage.cash} more for ${t.name}`); sound.click(500); return; } if (r === 'bought') { sound.coin(true); hud(); } holdToy(t); if (r === 'bought') toast(`${t.name} is yours! Throw it on the ground outside`);
  }

  /* ---- Your garage ---- */
  const den = shops.find(s => s.type === 'garage'), bay = inside(den, 0, -.6); let tuning = false, tab = 'paint', draft = null, tuneYaw = .7, tuneT = 0;
  const bayFree = () => { const p = car.body.translation(); return Math.hypot(p.x - bay[0], p.z - bay[1]); };
  function openGarage() {
    if (police.stars) { toast('Lose the police first'); return; } if (player.dead || busted > 0) return; if (toyList) closeToys(); if (wheel) closeWheel(false); if (shiftLock) setLock(false); trigger = aiming = false; keys.clear();
    if (player.on) { player.leave(); body.remove('foot'); } seatT = 1; lot.forget(r => r.mine); if (!garage.driving.mine) { garage.become(toyById.mine); toast('Your own car is ready'); } garage.grow = 1; phys.place(bay[0], bay[1], den.yaw, .06); snap(); tuning = true; tuneT = 0; draft = { ...garage.mycar }; body.add('tuning'); body.remove('menuing'); sound.burst(.4, 500, .14); hud(); showTab(tab);
  }
  function closeGarage() { if (!tuning) return; const left = changed(); tuning = false; draft = null; garage.preview(garage.mycar); body.remove('tuning'); const p = inside(den, 0, den.d / 2 + 4.5); phys.place(p[0], p[1], den.yaw, .06); snap(); garage.save(); hud(); toast(left ? 'Not bought, so those changes are gone' : 'Saved. This car is always yours'); $('view').focus(); }
  const changed = () => !!draft && MENU.some(m => draft[m.id] !== garage.mycar[m.id]);
  function showTab(id) {
    tab = id; const m = MENU.find(q => q.id === id), now = draft[id]; $('tabs').innerHTML = MENU.map(q => `<button data-t="${q.id}" class="${q.id === id ? 'hot' : ''}">${q.name}</button>`).join('');
    $('opts').className = m.swatch ? 'sw' : ''; $('opts').innerHTML = m.list.map(o => `<button data-v="${o.id}" class="${o.id === now ? 'hot' : ''}" aria-label="${o.name}">${m.swatch ? `<i style="background:#${o.hex.toString(16).padStart(6, '0')}"></i>` : ''}<b>${o.name}</b><small>${o.id === garage.mycar[id] ? 'on your car' : garage.owe(id, o.id) ? '$' + garage.owe(id, o.id) : priceOf(id, o.id) ? 'yours' : ''}</small></button>`).join('') + (m.own ? `<label class="${now[0] === '#' ? 'hot' : ''}"><input type="color" id="own" value="${now[0] === '#' ? now : '#3aa0ff'}"><b>Any colour</b></label>` : '');
    for (const b of $('tabs').children) b.onclick = () => showTab(b.dataset.t); for (const b of $('opts').querySelectorAll('button')) b.onclick = () => pickPart(id, b.dataset.v); const own = $('own'); if (own) { own.oninput = () => { garage.preview({ ...draft, [id]: own.value }); }; own.onchange = () => pickPart(id, own.value); }
    $('tabs').querySelector('.hot')?.scrollIntoView({ block: 'nearest', inline: 'center' }); buyBar();
  }
  function buyBar() { const n = changed(), p = n ? garage.total(draft) : 0; $('buy').hidden = $('undo').hidden = !n; if (n) { $('buy').textContent = !p ? 'Put it on' : garage.cash >= p ? `Buy for $${p}` : `$${p}: you need $${p - garage.cash} more`; $('buy').disabled = garage.cash < p; } $('gcash').textContent = garage.cash.toLocaleString('en-US'); }
  function pickPart(k, v) { if (!tuning) return; sound.click(1800); draft[k] = v; garage.preview(draft); showTab(k); }
  $('buy').onclick = () => { if (tuning && garage.buyLook(draft)) { sound.coin(true); draft = { ...garage.mycar }; garage.preview(draft); hud(); showTab(tab); toast('Saved on your car'); } }; $('undo').onclick = () => { draft = { ...garage.mycar }; garage.preview(draft); showTab(tab); }; $('leave').onclick = () => closeGarage(); garage.onLoad = () => { wear(); hud(); if (tuning) { draft = { ...garage.mycar }; garage.preview(draft); showTab(tab); } };

  /* ---- Playing together ---- */
  const berth = () => net.on ? [0, 4, -4, 8, -8, 12, -12].find(x => net.others().every(r => Math.hypot(r.pos.x - spawn.x - x, r.pos.z - spawn.z) > 3.2)) ?? 0 : 0; // a free parking spot
  function roster() { $('room').hidden = !net.on; $('mp').textContent = net.on ? 'Leave room' : 'Play with friends'; if (!net.on) return; $('code').textContent = net.code; const L = $('mates'); L.replaceChildren(); for (const r of [{ name: `${net.name} (you)`, kills: net.kills, hex: 0xfff8ea }, ...net.others()]) { const li = document.createElement('li'), i = document.createElement('i'), t = document.createElement('span'), k = document.createElement('b'); i.style.background = '#' + r.hex.toString(16).padStart(6, '0'); t.textContent = r.name; k.textContent = r.kills; li.append(i, t, k); L.append(li); } }
  net.onChange = (w, r) => { if (w === 'join') toast(`${r.name || 'A player'} joined`); if (w === 'left') toast(`${r.name} left`); if (w === 'lost') toast('Connection lost. You can keep playing alone'); if (w === 'start' || w === 'end') clearChat(); roster(); };
  net.onEvent = (r, k, d) => { const n = i => typeof d[i] === 'number' && Number.isFinite(d[i]) ? clamp(d[i], -300, 300) : 0;
    if (k === 's') { const g = GUNS[clamp(n(0) | 0, 1, GUNS.length - 1)], a = V().set(n(1), n(2), n(3)), b = V().set(n(4), n(5), n(6)), dist = a.distanceTo(camera.position); if (dist > 220) return; fx.tracer(a, b); fx.muzzle(a, g.big); fx.spark(b.x, b.y, b.z, 3); sound.gun(g.id, clamp(1 - dist / 110, .08, .8), timeScale); scare(a.x, a.z, 40, 7, true); }
    else if (k === 'h' && d[0] === net.id) { if (player.dead || busted > 0 || tuning) return; friendT = clock; const dmg = clamp(n(1), 0, 110), x = clamp(n(2), -1, 1), z = clamp(n(3), -1, 1), m = who().pos; fx.blood(m.x, m.y + 1.2, m.z, x, z, 8); shake = Math.min(.5, shake + .15); if (player.on) player.hit(dmg, x, z, dmg > 40 ? 8 : 1); else { player.hp -= dmg; player.hurtT = 0; if (player.hp <= 0) { const s = carSpot(); player.enter(s.p.x + Math.cos(s.yaw) * 1.4, s.p.z - Math.sin(s.yaw) * 1.4, s.yaw); body.add('foot'); player.hp = 0; } } if (player.hp <= 0) { net.send('k', [r.id]); toast(`${r.name} got you`); } }
    else if (k === 'k' && d[0] === net.id) { net.kills++; toast(`You got ${r.name}!`); sound.coin(true); roster(); }
    else if (k === 'b') { const p = V().set(n(0), n(1), n(2)); fx.boom(p.x, p.y, p.z); sound.boom(clamp(1.3 - p.distanceTo(camera.position) / 90, .1, 1), timeScale); scare(p.x, p.z, 70, 10, true); }
    else if (k === 'u') r.punchT = 0; else if (k === 'p') phys.knock(clamp(n(0) | 0, 0, 9999), clamp(n(1), -1, 1), clamp(n(2), -1, 1) || .01, false); };
  try { $('nick').value = localStorage.getItem('smart-name') || ''; } catch { /* storage is off */ }
  const panel = on => { body.toggle('joining', on); $('mpmsg').textContent = ''; if (on) { keys.clear(); if (!$('nick').value) $('nick').focus(); } }; let linking = false;
  async function link(code) { if (linking) return; linking = true; const name = $('nick').value; try { localStorage.setItem('smart-name', name); } catch { /* storage is off */ } $('mpmsg').textContent = 'Connecting…'; $('make').disabled = $('join').disabled = true; let why; try { why = await net.join(code, name); } catch { why = 'Could not connect. Try again'; } if (!why) await new Promise(ok => setTimeout(ok, 900)); linking = false; $('make').disabled = $('join').disabled = false; if (why === 'web') { const l = document.createElement('a'); l.href = 'https://edmondberube-ship-it.github.io/Grand-Theft-Auto-Smart-Car/'; l.target = '_blank'; l.rel = 'noopener'; l.textContent = 'Open the web version'; $('mpmsg').replaceChildren('Playing with friends works in the web version, for everyone. ', l); return; } if (why) { $('mpmsg').textContent = why; return; } panel(false); go(); $('view').focus(); if (!player.on && !tuning) { phys.place(spawn.x + berth(), spawn.z, spawn.yaw); snap(); } roster(); toast(`Room ${net.code}. Give your friends this code`); }
  $('multi').onclick = () => panel(true); $('mp').onclick = () => { body.remove('menuing'); if (net.on) { net.leave(); roster(); toast('You left the room'); } else panel(true); }; $('mpx').onclick = () => panel(false); $('make').onclick = () => link(makeCode()); $('join').onclick = () => link($('codein').value); $('codein').oninput = () => { $('codein').value = cleanCode($('codein').value); }; for (const i of ['nick', 'codein']) $(i).addEventListener('keydown', e => { if (e.key === 'Enter') { if (i === 'nick') $('codein').focus(); else link($('codein').value); } if (e.key === 'Escape') panel(false); });
  /* Chat with the people in your room. Everything is shown as plain text */
  let unread = 0; const ME = 0xfff8ea;
  const badge = () => { $('unread').textContent = unread ? Math.min(unread, 99) : ''; $('chat').setAttribute('aria-label', unread ? `Chat, ${unread} new` : 'Chat'); };
  const line = (name, hex, text) => { const p = document.createElement('p'), b = document.createElement('b'), i = document.createElement('i'); i.style.background = '#' + hex.toString(16).padStart(6, '0'); b.textContent = name; p.append(i, b, ' ' + text); return p; };
  function addLine(name, hex, text, mine) {
    const L = $('chatlog'), end = L.scrollHeight - L.scrollTop - L.clientHeight < 40; $('chatnone').hidden = true; L.append(line(name, hex, text)); while (L.children.length > 60) L.firstElementChild.remove(); if (end || mine) L.scrollTop = L.scrollHeight;
    const q = line(name, hex, text); $('recent').append(q); while ($('recent').children.length > 3) $('recent').firstElementChild.remove(); setTimeout(() => q.remove(), 9000); if (!mine && !body.contains('talking')) { unread++; sound.click(1900); } badge();
  }
  function clearChat() { $('chatlog').replaceChildren(); $('recent').replaceChildren(); $('chatnone').hidden = false; $('chatin').value = ''; unread = 0; badge(); talk(false); }
  function talk(on) {
    if (on && !net.on) { panel(true); $('mpmsg').textContent = 'Create or join a room first, then you can chat with your friends there'; return; }
    if (on === body.contains('talking')) return; body.toggle('talking', on); body.remove('menuing'); if (on) { keys.clear(); trigger = aiming = false; document.exitPointerLock?.(); unread = 0; badge(); $('chatin').focus({ preventScroll: true }); $('chatlog').scrollTop = $('chatlog').scrollHeight; } else { $('chatin').blur(); $('view').focus({ preventScroll: true }); }
  }
  function say() { const v = $('chatin').value; if (!v.trim()) { talk(false); return; } if (!net.live) { toast('Connection lost. Your message was not sent'); return; } const t = net.chat(v); if (!t) return; $('chatin').value = ''; addLine('You', ME, t, true); if (!ui.touch) talk(false); else $('chatin').focus({ preventScroll: true }); }
  net.onChat = (r, t) => addLine(r.name, r.hex, t, false);
  $('chat').onclick = () => talk(!body.contains('talking')); $('chat2').onclick = () => { body.remove('menuing'); talk(true); }; $('chatx').onclick = () => talk(false); $('talk').onsubmit = e => { e.preventDefault(); say(); }; $('chatin').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); talk(false); } });
  $('leaveroom').onclick = () => { net.leave(); roster(); toast('You left the room'); }; setInterval(() => { if (net.on) roster(); }, 2000);

  /* ---- Getting in and out ---- */
  const carSpot = () => { const p = car.body.translation(), f = phys.dir(0, 0, 1); return { p, yaw: Math.atan2(f.x, f.z) }; };
  // A really hard crash throws you through the windscreen
  const EJECT = 16.5; // m/s lost in one blow: about 60 km/h into a wall
  function eject(c, v) {
    const { p, yaw } = carSpot(), sp = Math.hypot(v.x, v.z) || 1, dx = v.x / sp, dz = v.z / sp, top = p.y + 1.72; if (wheel) closeWheel(false); if (shiftLock) setLock(false); trigger = aiming = false; touch.fire = 0;
    player.enter(p.x + dx * .3, p.z + dz * .3, Math.atan2(dx, dz), top); player.launch(v.x * .5, clamp(3.2 + c * .1, 4.5, 7), v.z * .5, clamp(18 + (c - EJECT) * 2, 18, 60)); view.yaw = player.yaw; view.pitch = -.2; body.add('foot'); camPos.copy(camera.position); hud();
    for (let i = 0; i < 14; i++) fx.spark(p.x + dx * 1.2 + (Math.random() - .5), p.y + 1.2 + Math.random() * .4, p.z + dz * 1.2 + (Math.random() - .5), 1); sound.burst(.8, 5200, .35, timeScale, 1.2, 'highpass'); sound.yelp(.5, timeScale); shake = .6; toast('You flew out of the car!');
  }
  /* The nearest car you could get into: the last one you drove, one you left, or anybody else's */
  const beside = (p, yaw) => { const dx = player.x - p.x, dz = player.z - p.z, s = Math.sin(yaw), c = Math.cos(yaw); return Math.abs(player.y - p.y) > 1.6 ? 99 : Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - 1.42), Math.max(0, Math.abs(dx * c - dz * s) - .78)); };
  function carNear() {
    let best = null, bd = 1.5; const see = (d, o) => { if (d < bd) { bd = d; best = o; } }, slow_ = b => { const v = b.linvel(); return Math.hypot(v.x, v.z) < 8; };
    { const { p, yaw } = carSpot(); see(beside(p, yaw) - .5, { kind: 'own' }); } for (const c of lot.list) see(beside(c.p, c.yaw) - .3, { kind: 'lot', c });
    for (const c of traffic.cars) if (c.state !== 'off' && !c.dead && !c.burn && Math.abs(c.p1.x - player.x) < 5 && Math.abs(c.p1.z - player.z) < 5 && slow_(c.body)) see(beside(c.p1, c.yaw), { kind: 'car', c });
    for (const c of police.cops) if (c.on && !c.dead && !(c.burn > 0) && Math.abs(c.p1.x - player.x) < 5 && Math.abs(c.p1.z - player.z) < 5 && slow_(c.body)) { const f = tmp.set(0, 0, 1).applyQuaternion(c.q1); see(beside(c.p1, Math.atan2(f.x, f.z)), { kind: 'cop', c }); }
    return best;
  }
  const nearWord = n => n.kind === 'cop' || n.c?.patrol || n.c?.home ? 'steal the police car' : n.kind === 'car' ? n.c.taxi ? 'steal the taxi' : 'steal this car' : 'get in';
  // Swap cars: yours stays where it is, and you drive off in the other one
  function take({ kind, c }) {
    if (c.patrol) { const q = police.adopt(c); if (q) { c = q; kind = 'cop'; } }
    const b = c.body, p = b.translation(), q = b.rotation(), v = b.linvel(), yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)), sx = Math.cos(yaw), sz = -Math.sin(yaw); let ride;
    lot.leave(garage.driving, V().copy(car.body.translation()), car.body.rotation(), car.body.linvel());
    if (kind === 'lot') { ride = c.ride; lot.drop(c); if (c.home) { crime(3); toast('You stole a police car!'); } }
    else if (kind === 'cop') { ride = toyById.police; police.take(c); crime(3); toast('You stole a police car!'); }
    else { ride = c.patrol ? toyById.police : stolenRide(c.tint, c.taxi, TOYS); const alive = c.driver, any = c.driver || c.slump; traffic.take(c); if (any) people.pull(c.kind, c.pal, p.x + sx * 1.35, p.z + sz * 1.35, yaw + Math.PI / 2, sx, sz, !alive, player); if (alive) sound.yelp(.5, timeScale); crime(alive ? 1.5 : .3); toast(c.taxi ? 'You stole a taxi!' : 'You stole this car!'); }
    garage.become(ride); garage.grow = 1; phys.place(p.x, p.z, yaw, .03); car.body.setLinvel({ x: v.x * .3, y: 0, z: v.z * .3 }, true); snap(); scare(p.x, p.z, 16, 6);
  }
  function swap() {
    if (busted > 0 || player.dead || tuning || player.fly) return; if (toyList) closeToys();
    if (player.on) { const near = carNear(); if (!near) { toast(`No car close enough. Your last one is the blue arrow on the map`); return; } if (near.kind !== 'own') take(near); seatFrom = new THREE.Matrix4().compose(PP.set(player.x, player.y, player.z), PQ.setFromAxisAngle(YUP, player.yaw), one); seatT = 0; player.leave(); trigger = aiming = false; body.remove('foot'); camYaw = carSpot().yaw; camPos.copy(camera.position); if (shiftLock) setLock(false); sound.burst(.4, 500, .14); hud(); return; }
    const v = car.body.linvel(); if (Math.hypot(v.x, v.z) > 5) { toast('Slow down before you get out'); return; }
    const { p, yaw } = carSpot(), s = Math.sin(yaw), c = Math.cos(yaw); let best = null; for (const [a, b] of [[1.4, 0], [-1.4, 0], [0, -2.2], [0, 2.3]]) { const x = p.x + c * a + s * b, z = p.z - s * a + c * b, [qx, qz] = push(x, z, .35), d = Math.hypot(qx - x, qz - z); if (!best || d < best.d - .05) best = { x: qx, z: qz, d }; }
    player.enter(best.x, best.z, yaw, Math.max(ground(best.x, best.z), p.y - .1) + .06); view.yaw = yaw; view.pitch = -.14; body.add('foot'); sound.burst(.4, 700, .12); hud(); if (!seenFoot) { seenFoot = true; toast(ui.pad ? 'LB and RB change weapon' : ui.touch ? 'Guns opens your weapons' : ui.track ? 'X: shoot. Arrow keys: look. Tab: weapons' : 'Tab: weapons. Shift: shift lock'); }
  }
  const K = (key, btn, tap) => ui.pad ? `${btn}:` : ui.touch ? tap : `${key}:`; let seenFoot = false;

  /* ---- Fighting ---- */
  const V = () => new THREE.Vector3(), eyeDir = V(), muzzle = V(), gunM = new THREE.Matrix4(); let pend = 0, carGun = 9, carW = 0, carYaw = 0, carPitch = 0, footGun = 'fist', wasFoot = true, gasAt = -9, keepGas = false; const carAt = V(), sight = V(); let punchT = 1, punchSide = 0, struck = true, aimW = 0, gunRow = null, down = 0;
  const owner = new Map(); traffic.cars.forEach(c => owner.set(c.body.handle, { car: c })); police.cops.forEach(c => owner.set(c.body.handle, { cop: c })); phys.items.forEach(i => owner.set(i.body.handle, { item: i }));
  const crime = n => { const before = police.heat, up = police.crime(n); if (up && police.saw) toast('A police car saw you!'); else if (up && police.stars === 1) toast('Police are coming!'); else if (!police.stars && before < 1.5 && police.heat >= 1.5) toast('Careful, people are watching'); };
  function trace(o, d, max, skip) { const ray = new RAPIER.Ray(o, d), h = phys.world.castRay(ray, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, 0xffff0035, undefined, skip), t = h ? h.timeOfImpact : max, q = people.ray(o, d, t); const m = net.ray(o, d, q ? q.t : t); if (m && m.t < (q ? q.t : t) + .35) return m; return q ? { t: q.t, ped: q.p, head: q.head } : h ? { t, body: h.collider.parent() } : { t: max }; }
  // Anything out of the ordinary frightens people nearby: they run the other way, crouch or scream
  let yelpT = 0; function scare(x, z, r, sec = 6, traffic_ = false) { let n = 0; for (const p of people.list) if (p.role !== 'cop' && p.state === 'walk' && Math.hypot(p.x - x, p.z - z) < r) { if (!p.panic) n++; people.fright(p, x, z, sec); } if (n && clock > yelpT) { yelpT = clock + .5; sound.yelp(Math.min(.3, .08 + n * .04), timeScale); } if (traffic_) for (const c of traffic.cars) if (c.state === 'drive' && Math.hypot(c.p1.x - x, c.p1.z - z) < r) c.flee = Math.max(c.flee, 4); return n; }
  const hurtPed = (p, dmg, d, force, y) => { const dead = people.hurt(p, dmg, d.x, d.z, force, y); if (p.role === 'cop' || p.kind === 'cop') crime(dead ? 4 : 1); else crime(dead ? 1.5 : .35); if (dead) { down++; hud(); } const D = p.state === 'down'; scare(D ? p.p1.x : p.x, D ? p.p1.z : p.z, dead ? 32 : 22, 9); sound.yelp(.3, timeScale); return dead; };
  /* From the driver's seat: a mouse aims where it points; thumbs and sticks get the nearest target in view */
  const small = () => SMALL.includes(arms.gun), byThumb = () => (ui.touch || ui.pad || keyFire) && !shiftLock; // the X key has no pointer, so it aims by itself too
  function carAim() {
    const o = car.body.translation(), c = camera.position; camera.getWorldDirection(eyeDir);
    if (byThumb()) {
      const yaw = Math.atan2(eyeDir.x, eyeDir.z); let best = null, bs = 1.1; const see = (x, y, z, k) => { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d < 1.8 || d > 55) return; const a = Math.abs(wrap(Math.atan2(dx, dz) - yaw)); if (a > .62) return; const s = (a * 1.1 + d / 70) * k; if (s < bs) { bs = s; best = [x, y, z]; } };
      const hot = police.stars > 0, seat_ = (c, side) => { tmp.set(side, 1.12, -.12).applyQuaternion(c.q1).add(c.p1); return tmp; };
      for (const q of police.cops) if (q.on && !q.dead) { const m = q.crew.findIndex(w => w.hp > 0 && !w.o), s = seat_(q, m === 1 ? -.36 : .36); if (m >= 0) see(s.x, s.y, s.z, hot ? .5 : 1.3); }
      for (const p of people.list) if (p.state === 'walk') see(p.x, p.y + 1.25, p.z, p.role === 'cop' ? hot ? .45 : 1.2 : hot ? 1.8 : 1); for (const r of net.others()) if (r.mode < 2) see(r.pos.x, r.pos.y + 1.15, r.pos.z, .5);
      for (const q of traffic.cars) if (q.state !== 'off' && q.driver) { const s = seat_(q, .36); see(s.x, s.y, s.z, hot ? 2 : 1.4); }
      if (best) return carAt.set(...best); const l = Math.hypot(eyeDir.x, eyeDir.z) || 1; return carAt.set(o.x + eyeDir.x / l * 40, o.y + 1.2, o.z + eyeDir.z / l * 40);
    }
    const x = shiftLock ? 0 : ptr.x / box.w * 2 - 1, y = shiftLock ? .24 : 1 - ptr.y / box.h * 2, d = tmp.set(x, y, .5).unproject(camera).sub(c).normalize().clone(), h = trace(c, d, 160, car.body); carAt.copy(c).addScaledVector(d, h.t); if (Math.hypot(carAt.x - o.x, carAt.z - o.z) < 2.2) { carAt.copy(c).addScaledVector(d, h.t + 4); carAt.y = Math.max(carAt.y, .3); } return carAt;
  }
  function fire() {
    const seated = !player.on, here = seated ? car.body.translation() : player; if (seated) carGun = 0;
    const g = arms.def, o = arms.own[g.id]; if (g.id === 'toy') { trigger = false; if (garage.flying) return; if (shopAt(player.x, player.z)) { toast('Take it outside first'); arms.wait = .4; return; } throwT = 0; tossed = false; arms.wait = g.wait; return; } if (g.id === 'fist') { punchT = 0; punchSide ^= 1; struck = false; arms.wait = g.wait; sound.burst(.16, 900, .12, timeScale); return; }
    if (arms.reload > 0) return; if (o.mag <= 0) { if (o.left > 0) reload(); else { sound.click(900); arms.wait = .3; } return; }
    o.mag--; arms.wait = g.wait; camera.getWorldDirection(eyeDir); const back = clamp(camera.position.distanceTo(tmp.set(here.x, here.y + 1.4, here.z)) - .1, 0, 6), from = V().copy(camera.position).addScaledVector(eyeDir, back); if (seated) { from.copy(muzzle); eyeDir.copy(carAt).sub(muzzle).normalize(); } const sp = g.spread * (seated ? 1.3 : aiming ? .4 : 1) * (g.id === 'sniper' && !aiming ? 30 : 1);
    if (g.rocket) { const h = trace(from, eyeDir, g.range), to = from.addScaledVector(eyeDir, h.t); arms.launch(muzzle, to.sub(muzzle).normalize()); }
    else for (let i = 0; i < (g.pellets || 1); i++) {
      const d = V().copy(eyeDir).add(tmp.set((Math.random() - .5) * 2 * sp, (Math.random() - .5) * 2 * sp, (Math.random() - .5) * 2 * sp)).normalize(), h = trace(from, d, g.range, seated ? car.body : undefined), at = V().copy(from).addScaledVector(d, h.t); if (i % 3 === 0) fx.tracer(muzzle, at);
      if (i === 0) net.send('s', [g.i, muzzle.x, muzzle.y, muzzle.z, at.x, at.y, at.z]); if (h.rem) { fx.blood(at.x, at.y, at.z, d.x * 3, d.z * 3, 12); net.hit(h.rem, g.dmg * (h.head ? 2 : 1) * (h.rem.mode ? 1 : .6), d.x, d.z); sound.burst(.25, 700, .06, timeScale, 2, 'bandpass'); } else if (h.ped) hurtPed(h.ped, g.dmg * (h.head ? 2.5 : 1), flat(d.x, d.z), 3 + g.big * 1.6, at.y - h.ped.y);
      else if (h.body !== undefined) { fx.spark(at.x, at.y, at.z, g.pellets ? 2 : 6); let w = h.body && owner.get(h.body.handle); if (w?.car?.patrol) { const q = police.adopt(w.car); if (q) w = { cop: q }; } if (h.body?.isDynamic()) h.body.applyImpulseAtPoint({ x: d.x * 22 * g.big, y: d.y * 22 * g.big + 4, z: d.z * 22 * g.big }, at, true); if (w?.cop) { const hit = police.shoot(w.cop, from, d, g.dmg); sound.burst(.25, hit === 'body' ? 3800 : 700, .06, timeScale, 2, 'bandpass'); if (hit === 'body') crime(.4 / (g.pellets || 1)); else { fx.blood(at.x, at.y, at.z, d.x * 3, d.z * 3, 14); sound.yelp(.3, timeScale); if (hit === 'dead') { down++; hud(); garage.drop(at.x + 1, ground(at.x, at.z), at.z, 60); } crime(hit === 'dead' ? 4 : 1); } } else if (w?.car) { const hit = traffic.shoot(w.car, from, d, g.dmg * .55); sound.burst(.25, hit === 'driver' ? 700 : 3800, .06, timeScale, 2, 'bandpass'); if (hit === 'driver') { garage.drop(at.x + 1, ground(at.x, at.z), at.z, 30 + Math.round(Math.random() * 6) * 10); fx.blood(at.x, at.y, at.z, d.x * 3, d.z * 3, 14); down++; hud(); crime(1.5); sound.yelp(.3, timeScale); } else crime(.25 / (g.pellets || 1)); for (const q of traffic.cars) if (q !== w.car && q.state === 'drive' && q.p1.distanceTo(w.car.p1) < 25) q.flee = Math.max(q.flee, 4); } }
    }
    fx.muzzle(muzzle, g.big); sound.gun(g.id, .8, timeScale); if (!seated) { view.pitch = clamp(view.pitch + g.kick, -1.15, 1.1); view.yaw += (Math.random() - .5) * g.kick * .6; } shake = Math.min(.4, shake + g.kick * (seated ? 1.5 : 3));
    if (!police.stars && police.watched()) crime(1); scare(here.x, here.z, 48, 8, true); if (o.mag <= 0) setTimeout(reload, 250); ammo();
  }
  function punchLands() { scare(player.x, player.z, 13, 5); net.send('u'); for (const r of net.others()) if (r.mode === 1) { const dx = r.pos.x - player.x, dz = r.pos.z - player.z, d = Math.hypot(dx, dz) || .01; if (d < 1.7 && (dx * Math.sin(player.yaw) + dz * Math.cos(player.yaw)) / d > .45) { net.hit(r, 20, dx / d, dz / d); sound.thump(.8, 140, .12, timeScale); return; } } const fx_ = Math.sin(player.yaw), fz_ = Math.cos(player.yaw); let best = null, bd = 1.65; for (const p of people.list) if (p.state === 'walk') { const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx_ + dz * fz_) / d > .45 && Math.abs(p.y - player.y) < 1) { best = p; bd = d; } } if (best) { sound.thump(.8, 140, .12, timeScale); sound.burst(.5, 1300, .07, timeScale); hurtPed(best, 34, { x: fx_, z: fz_ }, 4, 1.45); shake = Math.min(.4, shake + .15); return; }
    const o = { x: player.x, y: player.y + 1.2, z: player.z }, h = phys.world.castRay(new RAPIER.Ray(o, { x: fx_, y: 0, z: fz_ }), 1.3, true, undefined, 0xffff0035); if (h) { sound.thump(.6, 100, .1, timeScale); const b = h.collider.parent(); if (b?.isDynamic()) b.applyImpulse({ x: fx_ * 40, y: 14, z: fz_ * 40 }, true); } }
  function explode(p) { fx.boom(p.x, p.y, p.z); const me = who().pos, dm = Math.hypot(p.x - me.x, p.z - me.z); sound.boom(clamp(1.3 - dm / 90, .15, 1), timeScale); shake = Math.min(.9, 14 / (dm + 8)); scare(p.x, p.z, 75, 12, true); const RAD = 7.5;
    for (const q of people.list) if (q.state === 'walk') { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d < RAD) hurtPed(q, 220 * (1 - d / RAD) + 30, flat(dx, dz), 13 * (1 - d / RAD) + 3, 1); }
    for (const t of police.patrols()) if (Math.hypot(t.p1.x - p.x, t.p1.z - p.z) < RAD + 1) police.adopt(t);
    for (const c of traffic.cars) if (c.state !== 'off') { const dx = c.p1.x - p.x, dz = c.p1.z - p.z, d = Math.hypot(dx, dz); if (d < RAD + 1) { if (d < 4.5) traffic.wreckIt(c); else { traffic.crash(c, 7); c.hp -= 45; } const k = (1 - d / (RAD + 1)) * 860, f = flat(dx, dz); c.body.applyImpulse({ x: f.x * k * 7, y: k * 7, z: f.z * k * 7 }, true); c.body.applyTorqueImpulse({ x: (Math.random() - .5) * k * 6, y: (Math.random() - .5) * k * 4, z: (Math.random() - .5) * k * 6 }, true); crime(.8); } }
    for (const i of phys.items) { const dx = i.p1.x - p.x, dz = i.p1.z - p.z, d = Math.hypot(dx, dz); if (d < RAD) { const k = i.body.mass() * 12 * (1 - d / RAD), f = flat(dx, dz); i.body.applyImpulse({ x: f.x * k, y: k * .8, z: f.z * k }, true); } }
    if (police.cops.some(c => c.on && Math.hypot(c.p1.x - p.x, c.p1.z - p.z) < 5)) crime(4); police.blast(p.x, p.z, RAD); if (player.on && dm < RAD) { const f = flat(player.x - p.x, player.z - p.z); player.hit(110 * (1 - dm / RAD), f.x, f.z, 12); } const cp = car.body.translation(), dc = Math.hypot(cp.x - p.x, cp.z - p.z); if (dc < RAD) { const f = flat(cp.x - p.x, cp.z - p.z), k = 820 * 7 * (1 - dc / RAD); car.body.applyImpulse({ x: f.x * k, y: k, z: f.z * k }, true); } }
  police.onBoom = c => explode(c.p1.clone().setY(c.p1.y + .6)); traffic.onBoom = c => explode(c.p1.clone().setY(c.p1.y + .6));
  police.hurtYou = (o, d, dist) => { const a = new THREE.Vector3(o.x + d.x * .6, o.y + 1.42, o.z + d.z * .6), hit = Math.random() < clamp(.6 - dist / 45 - Math.hypot(player.vx, player.vz) * .045, .08, .6), b = new THREE.Vector3(player.x + (hit ? 0 : (Math.random() - .5) * 2.4), player.y + 1.1 + (hit ? 0 : Math.random()), player.z + (hit ? 0 : (Math.random() - .5) * 2.4)); fx.tracer(a, b); fx.muzzle(a, .8); sound.gun('pistol', clamp(1 - dist / 60, .2, .7), timeScale); if (hit && player.on) { player.hit(7, d.x, d.z, 1); fx.blood(player.x, player.y + 1.2, player.z, d.x, d.z, 5); } };

  /* ---- Interpolated car pose ---- */
  const p0 = V(), p1 = V(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), s0 = [0, 0, 0, 0], s1 = [0, 0, 0, 0], prev = [null, null];
  const pose = () => { const p = car.body.translation(), q = car.body.rotation(); p0.copy(p1); q0.copy(q1); p1.set(p.x, p.y, p.z); q1.set(q.x, q.y, q.z, q.w); for (let i = 0; i < 4; i++) { s0[i] = s1[i]; s1[i] = car.spin[i]; } };
  const snap = () => { pose(); pose(); prev[0] = prev[1] = null; camYaw = null; };
  let camYaw = null, camPos = V(), aim = V(), orbit = 0, timeScale = 1, acc = 0, slow = 0, best = 0, toastT = 0, shake = 0, wasSlow = false, wetFx = false, starsShown = 0, sirenT = 0, mapT = 0, runHit = 0;
  if (saved?.p) { phys.place(saved.p[0], saved.p[1], saved.p[2]); go(); }
  try { best = +localStorage.getItem('smart-best') || 0; } catch { /* storage unavailable */ }
  const ammo = () => { const o = arms.own[arms.gun], ty = arms.gun === 'toy' && toyById[garage.sel]; $('gicon').classList.toggle('toy', !!ty); if (ty) { $('gname').textContent = ty.name; $('ammo').textContent = 'Throw'; $('gicon').style.cssText = icon(ty); return; } $('gname').textContent = arms.def.name; $('ammo').textContent = arms.reload > 0 ? 'Reloading' : o.mag === undefined ? '' : `${o.mag} / ${o.left === Infinity ? '∞' : o.left}`; $('gicon').style.cssText = `--x:${arms.def.i % 4};--y:${arms.def.i >> 2}`; };
  const hud = () => { $('cash').textContent = garage.cash.toLocaleString('en-US'); $('down').textContent = down; $('hits').textContent = car.hits; $('total').textContent = phys.items.length; $('best').textContent = best ? best.toFixed(1) + ' m' : '–'; $('swap').textContent = player.on ? 'Get in' : 'Get out'; ammo(); };
  const toast = s => { $('toast').textContent = s; $('toast').classList.add('on'); toastT = 2.4; };
  snap(); hud();
  window.claude?.hot?.snapshot?.(() => { const { p, yaw } = carSpot(); return playing ? { p: [p.x, p.z, yaw] } : {}; });
  /* The police station: two cars out front, and the place where they let you go again */
  let parkT = 0, jailed = false, friendT = -9; const BAYS = [-6.4, -9.2], slot_ = x => inside(station, x, station.d / 2 + 4.6), turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), station.yaw);
  function parkCops(me) { const homes = lot.list.filter(c => c.home); for (const c of homes) if (c.p.distanceTo(tmp.set(slot_(c.home)[0], .15, slot_(c.home)[1])) > 3 && Math.hypot(c.p.x - me.x, c.p.z - me.z) > 120) lot.drop(c); for (const x of BAYS) { const [px, pz] = slot_(x), d = Math.hypot(px - me.x, pz - me.z); if (!lot.list.some(c => c.home === x) && (d > 90 || !playing)) lot.leave(toyById.police, V().set(px, .17, pz), turned, { x: 0, z: 0 }, x); } }
  function release() { // out of the front door, with your car in a parking slot_
    const free = [6.4, 9.2, 3.6, -3.6].find(x => { const [a, b] = slot_(x); return net.others().every(r => Math.hypot(r.pos.x - a, r.pos.z - b) > 2.6); }) ?? 6.4, [x, z] = slot_(free), [a, b] = inside(station, 0, station.d / 2 + 1.6); restart({ x, z, yaw: station.yaw }); player.enter(a, b, station.yaw); view.yaw = station.yaw; view.pitch = -.14; body.add('foot'); hud(); toast('The police let you go');
  }
  const restart = to => { if (tuning) closeGarage(); lot.clear(); if (garage.driving.stolen) garage.become(toyById.mine); player.leave(); player.dead = 0; player.hp = 100; body.remove('foot', 'busted', 'dead'); police.clear(); people.reset(to || spawn); to ? phys.place(to.x, to.z, to.yaw) : phys.place(spawn.x + berth(), spawn.z, spawn.yaw); snap(); arms.reset(); garage.reset(); if (toyList) closeToys(); if (arms.gun === 'toy') arms.gun = 'fist'; down = 0; if (shiftLock) setLock(false); hud(); };

  /* ---- Map ---- */
  const MS = 3, INK = { land: '#e7e2d6', build: '#cfc8b8', park: '#b7d69b', site: '#dcc7a0', road: '#ffffff', sea: '#9fcde0', edge: '#1d2a33' }, big = document.createElement('canvas'); big.width = EDGE_X * 2 * MS; big.height = EDGE_Z * 2 * MS;
  { const g = big.getContext('2d'), rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); }; g.scale(MS, MS); g.translate(EDGE_X, EDGE_Z); g.fillStyle = INK.road; g.fillRect(-EDGE_X, -EDGE_Z, EDGE_X * 2, EDGE_Z * 2); for (const b of blocks) { g.fillStyle = b.kind === 'park' || b.kind === 'green' ? INK.park : b.kind === 'site' ? INK.site : b.kind === 'shore' ? '#d9e3d0' : INK.land; rr(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0, b.kind === 'shore' ? 0 : 4); if (['mid', 'mix', 'brown'].includes(b.kind)) { g.fillStyle = INK.build; const D = (b.z1 - b.z0 - 14) / 2; rr(b.x0 + 5, b.z0 + 5, b.x1 - b.x0 - 10, D, 2.5); rr(b.x0 + 5, b.z1 - 5 - D, b.x1 - b.x0 - 10, D, 2.5); } } g.strokeStyle = '#d8ecc8'; g.lineWidth = 3; g.lineCap = 'round'; for (const [a, b] of paths) { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } g.fillStyle = INK.sea; g.beginPath(); g.arc(POND.x, POND.z, POND.r, 0, 7); g.fill(); for (const s of shops) { const q = Math.abs(Math.sin(s.yaw)) > .5, w = q ? s.d : s.w, d = q ? s.w : s.d; g.fillStyle = ICONS[s.type][0]; rr(s.x - w / 2, s.z - d / 2, w, d, 2); } }
  const mc = $('map'), mg = mc.getContext('2d');
  function drawMap(me, yaw) { const S = mc.width, Z = 1.55; mg.setTransform(1, 0, 0, 1, 0, 0); mg.fillStyle = INK.sea; mg.fillRect(0, 0, S, S); mg.translate(S / 2, S / 2); mg.rotate(Math.PI + yaw); mg.scale(Z, Z); mg.translate(-me.x, -me.z); mg.drawImage(big, -EDGE_X, -EDGE_Z, EDGE_X * 2, EDGE_Z * 2);
    const R = S / 2 / Z - 6, dot = (x, z, c, r, stick) => { let dx = x - me.x, dz = z - me.z; const d = Math.hypot(dx, dz); if (d > R) { if (!stick) return; dx *= R / d; dz *= R / d; } mg.fillStyle = c; mg.beginPath(); mg.arc(me.x + dx, me.z + dz, r, 0, 7); mg.fill(); }, tri = (x, z, a, c, s) => { let dx = x - me.x, dz = z - me.z; const d = Math.hypot(dx, dz); if (d > R) { dx *= R / d; dz *= R / d; } mg.save(); mg.translate(me.x + dx, me.z + dz); mg.rotate(-a); mg.fillStyle = c; mg.strokeStyle = '#17212a'; mg.lineWidth = 1; mg.beginPath(); mg.moveTo(0, s); mg.lineTo(s * .7, -s * .7); mg.lineTo(0, -s * .3); mg.lineTo(-s * .7, -s * .7); mg.closePath(); mg.fill(); mg.stroke(); mg.restore(); };
    const way = gps.rest(); if (way.length) { mg.lineJoin = mg.lineCap = 'round'; for (const [c, w] of [['#ffffff', 9], [GPS_INK, 6]]) { mg.strokeStyle = c; mg.lineWidth = w; mg.beginPath(); way.forEach((p, i) => i ? mg.lineTo(p.x, p.z) : mg.moveTo(p.x, p.z)); mg.stroke(); } }
    for (const s of arms.spots) if (s.back <= 0 && Math.hypot(s.x - me.x, s.z - me.z) < 70) dot(s.x, s.z, '#e0a010', 2.4); const copMark = (x, z) => { dot(x, z, '#ffffff', 5); dot(x, z, '#17327a', 3.8); }; for (const c of police.cops) if (c.on && !c.dead) dot(c.p1.x, c.p1.z, sirenT % .5 < .25 ? '#ff4433' : '#4b8dff', 3.6, true); for (const t of police.patrols()) copMark(t.p1.x, t.p1.z); for (const o of people.list) if (o.role === 'cop' && o.state === 'walk') dot(o.x, o.z, '#4b8dff', 2.2);
    const mark = (s, c) => { let dx = s.x - me.x, dz = s.z - me.z; const d = Math.hypot(dx, dz), L = R - 3; if (d > L) return; mg.save(); mg.translate(s.x, s.z); mg.rotate(-(Math.PI + yaw)); mg.fillStyle = c; mg.strokeStyle = '#fff8ea'; mg.lineWidth = 1.6; mg.beginPath(); mg.roundRect ? mg.roundRect(-8.5, -8.5, 17, 17, 5) : mg.rect(-8.5, -8.5, 17, 17); mg.fill(); mg.stroke(); drawIcon(mg, s.type, 13.5); mg.restore(); };
    for (const d of garage.drops) dot(d.x, d.z, '#1fae4c', 2.2); for (const s of shops) mark(s, garage.isShut(s) ? '#8b9297' : ICONS[s.type][0]);
    if (way.length) { const q = way[way.length - 1]; dot(q.x, q.z, '#ffffff', 6.5, true); dot(q.x, q.z, GPS_INK, 4.6, true); }
    for (const r of net.others()) tri(r.pos.x, r.pos.z, r.yaw, '#' + r.hex.toString(16).padStart(6, '0'), 7);
    for (const c of lot.list) if (!c.home) dot(c.p.x, c.p.z, '#2b7de0', 3, c.ride.mine);
    if (player.on) { const q = carSpot(); tri(q.p.x, q.p.z, q.yaw, '#2b7de0', 6); tri(me.x, me.z, player.yaw, '#e2452f', 7); } else tri(me.x, me.z, yaw, '#e2452f', 8); }
  // The whole city, with names
  /* Directions. Tap a shop, your car, a friend or any spot; the buttons beside the map go to the nearest shop of a kind */
  const gps = makeGps(scene); let mapAt = null, bigT = 0; const facing = () => { const y = player.on ? player.yaw : carSpot().yaw; return [Math.sin(y), Math.cos(y)]; }, metres = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`, frontOf = s => { const [x, z] = inside(s, s.door || 0, s.d / 2 + 2.5); return { x, z, name: s.name }; };
  const NEAR = [['guns', 'Gun shop'], ['burger', 'Burgers'], ['clothes', 'Clothes'], ['hair', 'Hair'], ['market', 'Supermarket'], ['toy', 'Toy cars'], ['garage', 'Your garage'], ['police', 'Police']], myCar = () => ({ name: 'Your car', r: 4, live: () => carSpot().p });
  const goTo = to => { gps.set(to, who().pos, ...facing()); sound.click(1500); chip(); if (mapOpen) drawBig(); };
  for (const [t, n] of [...NEAR, ['car', 'Your car']]) { const b = document.createElement('button'); b.innerHTML = t === 'car' ? picture('toy').replace(ICONS.toy[0], '#2b7de0') : picture(t); const s = document.createElement('span'); s.textContent = n; b.append(s); b.title = n; b.setAttribute('aria-label', 'Directions to: ' + n); b.className = t === 'car' ? 'mycar' : ''; b.onclick = () => { if (t === 'car') { goTo(myCar()); return; } const me = who().pos, len = s => { const f = findRoute(me, frontOf(s), 0, 0); return f.reduce((a, p, i) => i ? a + Math.hypot(p.x - f[i - 1].x, p.z - f[i - 1].z) : 0, 0); }; goTo(frontOf(shops.filter(s => s.type === t).map(s => [len(s), s]).sort((a, b) => a[0] - b[0])[0][1])); }; $('near').append(b); }
  function pickPlace(e) {
    const c = e.currentTarget, b = c.getBoundingClientRect(), [x, z] = mapAt((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height), reach = 24 / b.width * mapAt.wide, me = who().pos; let best = null, d = reach;
    const spots = [...shops.map(s => [s.x, s.z, () => frontOf(s)]), ...(player.on ? [[carSpot().p.x, carSpot().p.z, myCar]] : []), ...net.others().filter(r => r.snaps.length).map(r => [r.pos.x, r.pos.z, () => ({ name: r.name, live: () => net.others().includes(r) ? r.pos : null })])];
    for (const [a, q, f] of spots) { const l = Math.hypot(a - x, q - z); if (l < d) { d = l; best = f; } } if (!best && Math.hypot(me.x - x, me.z - z) < 8) return;
    goTo(best ? best() : { x: clamp(x, -EDGE_X + 6, EDGE_X - 6), z: clamp(z, -EDGE_Z + 6, EDGE_Z - 6), name: 'The place you picked' });
  }
  const TURNS = { on: ['Straight on', 0], left: ['Turn left', -90], right: ['Turn right', 90], back: ['Turn around', 180] };
  function chip() { const on = !!gps.to; $('gps').hidden = !on; $('mapoff').hidden = !on; $('mapgo').textContent = on ? 'Go' : 'Close'; $('mapto').textContent = on ? `${gps.to.name}, ${metres(gps.left)}` : 'Where to? Tap a place on the map'; if (!on || !gps.turn) return; const [t, a] = TURNS[gps.turn.way]; $('gpsway').style.transform = `rotate(${a}deg)`; const say = (gps.turn.way === 'left' || gps.turn.way === 'right') && gps.turn.in > 12 ? `${t} in ${metres(gps.turn.in)}` : t; if ($('gpsturn').textContent !== say) $('gpsturn').textContent = say; const to = `${gps.to.name}, ${metres(gps.left)}`; if ($('gpsto').textContent !== to) $('gpsto').textContent = to; }
  function mapPad() { const B = [...$('bigmap').querySelectorAll('button')].filter(b => b.offsetParent), i = B.indexOf(document.activeElement), d = (gp.hit(13) || gp.hit(15) ? 1 : 0) - (gp.hit(12) || gp.hit(14) ? 1 : 0); if (d) B[(i + d + B.length) % B.length].focus(); if (gp.hit(0) && i >= 0) B[i].click(); if (gp.hit(1) || gp.hit(11)) bigMap(); }
  let mapOpen = false; function bigMap() { if (!playing || tuning) return; mapOpen = !mapOpen; body.toggle('mapping', mapOpen); if (mapOpen) { if (shiftLock) setLock(false); keys.clear(); arrows.clear(); trigger = aiming = false; touch.fire = 0; drawBig(); (ui.pad ? $('near').firstElementChild : $('mapgo')).focus({ preventScroll: true }); } else $('view').focus({ preventScroll: true }); }
  function drawBig() {
    const c = $('bigmap').firstElementChild, tall = box.h > box.w, K = tall ? Math.min((box.w - 28) / (EDGE_X * 2), (box.h - 240) / (EDGE_Z * 2)) : Math.min((box.w - (box.h < 480 ? 226 : 290)) / (EDGE_Z * 2), (box.h - 28) / (EDGE_X * 2)), r = Math.min(2, devicePixelRatio || 1), W = tall ? EDGE_X * 2 : EDGE_Z * 2, H = tall ? EDGE_Z * 2 : EDGE_X * 2; c.width = W * K * r; c.height = H * K * r; c.style.width = W * K + 'px'; c.style.height = H * K + 'px';
    const g = c.getContext('2d'), rot = tall ? Math.PI : Math.PI / 2, at = (x, z) => tall ? [c.width / 2 - x * K * r, c.height / 2 - z * K * r] : [c.width / 2 - z * K * r, c.height / 2 + x * K * r]; mapAt = (u, v) => tall ? [(.5 - u) * EDGE_X * 2, (.5 - v) * EDGE_Z * 2] : [(v - .5) * EDGE_X * 2, (.5 - u) * EDGE_Z * 2]; mapAt.wide = W; $('bigmap').classList.toggle('side', !tall); body.toggle('carless', player.on); chip(); g.save(); g.translate(c.width / 2, c.height / 2); g.rotate(rot); g.scale(K * r, K * r); g.imageSmoothingQuality = 'high'; g.drawImage(big, -EDGE_X, -EDGE_Z, EDGE_X * 2, EDGE_Z * 2); g.restore();
    const way = gps.rest(); if (way.length) { g.lineJoin = g.lineCap = 'round'; for (const [col, w] of [['#ffffff', 9], [GPS_INK, 5.5]]) { g.strokeStyle = col; g.lineWidth = w * r; g.beginPath(); way.forEach((p, i) => i ? g.lineTo(...at(p.x, p.z)) : g.moveTo(...at(p.x, p.z))); g.stroke(); } }
    const pin = (x, z, col, R) => { const [a, b] = at(x, z); g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 2 * r; g.beginPath(); g.arc(a, b, R * r, 0, 7); g.fill(); g.stroke(); return [a, b]; }, F = Math.max(11, Math.min(15, box.w / 60)) * r; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${F}px Overpass, sans-serif`;
    const r_ = r, small = Math.min(box.w, box.h) < 420, areas = [], word = (t, a, b) => { g.lineWidth = 4 * r; g.strokeStyle = '#fffc'; g.lineJoin = 'round'; g.strokeText(t, a, b); g.fillStyle = INK.edge; g.fillText(t, a, b); }; for (const [t, x, z] of [['Park', -36, 100], ['Building site', 144, 105], ['Stunt park', -216, 35], ['Green', 216, 105]]) areas.push([t, ...at(x, z)]); for (const s of arms.spots) if (s.back <= 0) pin(s.x, s.z, '#f0b41c', 4); for (const s of shops) { const [a, b] = pin(s.x, s.z, ICONS[s.type][0], small ? 8.5 : 12); g.save(); g.translate(a, b); drawIcon(g, s.type, (small ? 11 : 15) * r); g.restore(); } { const busy = shops.map(s => { const [a, b] = at(s.x, s.z); return [a - 11 * r, b - 11 * r, a + 11 * r, b + 11 * r]; }); // each name goes where it covers nothing else
      for (const [t, x, y] of areas) { const w = g.measureText(t).width / 2; for (const o of [0, 16 * r, -16 * r]) { const q = [x - w, y + o - F * .55, x + w, y + o + F * .55]; if (busy.some(z => q[0] < z[2] && q[2] > z[0] && q[1] < z[3] && q[3] > z[1])) continue; busy.push(q); word(t, x, y + o); break; } }
      for (const s of shops) { const [a, b] = at(s.x, s.z), w = g.measureText(s.name).width / 2, h = F * .55, o = 20 * r, side = w + 15 * r; for (const [x, y] of [[a, b + o], [a, b - o], [a + side, b], [a - side, b], [a + side, b + o * .8], [a - side, b + o * .8], [a + side, b - o * .8], [a - side, b - o * .8]]) { const q = [x - w, y - h, x + w, y + h]; if (q[0] < 2 || q[2] > c.width - 2 || q[1] < 2 || q[3] > c.height - 2 || busy.some(z => q[0] < z[2] && q[2] > z[0] && q[1] < z[3] && q[3] > z[1])) continue; busy.push(q); word(s.name, x, y); break; } } }
    for (const t of [...police.patrols(), ...police.cops.filter(c => c.on && !c.dead)]) { const [a, b] = pin(t.p1.x, t.p1.z, t.patrol ? '#17327a' : '#d8202a', small ? 6 : 8); g.save(); g.translate(a, b); drawIcon(g, 'toy', (small ? 8 : 11) * r); g.restore(); }
    if (way.length) { const q = way[way.length - 1], [a, b] = pin(q.x, q.z, GPS_INK, small ? 7 : 9); g.fillStyle = '#fff'; g.beginPath(); g.arc(a, b, (small ? 2.6 : 3.4) * r, 0, 7); g.fill(); }
    for (const r of net.others()) { const [a, b] = pin(r.pos.x, r.pos.z, '#' + r.hex.toString(16).padStart(6, '0'), 8); word(r.name, a, b - 18 * r_); } const q = carSpot(), me = who().pos; pin(q.p.x, q.p.z, '#2b7de0', small ? 5 : 7); pin(me.x, me.z, '#e2452f', small ? 5.5 : 8);
  }

  const P = V(), Q = new THREE.Quaternion(), F = V(), U = V(), tmp = V(), want = V(), YUP = new THREE.Vector3(0, 1, 0), PM = new THREE.Matrix4(), PP = V(), PQ = new THREE.Quaternion(), one = V().set(1, 1, 1), handT = V();
  const tiltQ = new THREE.Quaternion(), tiltE = new THREE.Euler();
  const toyHold = new THREE.Matrix4().makeTranslation(.03, -.03, .10).multiply(new THREE.Matrix4().makeRotationY(.5)).multiply(new THREE.Matrix4().makeScale(.17, .17, .17));
  let toySel = 0, padFire = 0, padAim = false;
  let seatT = 1, seatFrom = null, bodyP = 0, bodyR = 0, lastV = 0; const FM = new THREE.Matrix4(), sitM = new THREE.Matrix4().makeTranslation(.36, 0, 0);
  let oddT = 0; const spouts = [];
  let steerIn = 0, clock = 0, puffT = 0; const gunHook = (row, M, grip, id) => { figs.gun(row, M, grip, gunM); arms.show(id, gunM); };

  function frame(dt) {
    if (panels.open && playing && !net.on) { gp.poll(); if (gp.on) panels.open === 'storing' ? store.pad(gp) : panels.pad(gp, dt); return; } // the game waits while you read
    if (mapOpen && playing) { gp.poll(); if (gp.on) mapPad(); if (!net.on) return; if (mapOpen && (bigT -= dt) < 0) { bigT = .4; drawBig(); } }
    clock += dt; const foot = player.on;
    if (foot !== wasFoot) { wasFoot = foot; arms.reload = 0; carGun = 9; carW = 0; if (!foot) { footGun = arms.gun === 'toy' ? 'fist' : arms.gun; if (!small()) arms.gun = SMALL.includes(arms.last) && arms.own[arms.last] ? arms.last : 'pistol'; } else if (!SMALL.includes(footGun)) arms.gun = footGun; ammo(); } // only small guns fit in the car
    const wantSlow = playing && (slowOn || !foot && !!held('slow') || !!touch.slowmo), aimT = wheel ? .22 : wantSlow ? SLOW : 1;
    if (wantSlow !== wasSlow) { sound.swoosh(wantSlow); wasSlow = wantSlow; body.toggle('slow', wantSlow); }
    timeScale += (aimT - timeScale) * ease(aimT < timeScale ? 9 : 5, dt); slow = clamp((1 - timeScale) / (1 - SLOW), 0, 1) * (wheel && !wantSlow ? .4 : 1);
    const sdt = dt * timeScale, free = playing && busted <= 0 && !player.dead && !tuning && !player.fly;

    /* Controller */
    if (!mapOpen) gp.poll(); if (gp.on && !mapOpen) (() => {
      if (panels.open === 'storing') store.pad(gp); else if (panels.open) panels.pad(gp, dt); else if (body.contains('joining')) { if (gp.hit(1)) panel(false); } else if (!playing) { if (gp.hit(0) || gp.hit(9)) go(); else if (gp.hit(2)) panels.settings(); else if (gp.hit(3)) panels.tutorial(); } else {
        if (tuning) { const m = MENU.findIndex(q => q.id === tab), d = (gp.hit(5) ? 1 : 0) - (gp.hit(4) ? 1 : 0), e = (gp.hit(15) ? 1 : 0) - (gp.hit(14) ? 1 : 0); if (d) { showTab(MENU[(m + d + MENU.length) % MENU.length].id); } if (e) { const L = MENU[m].list, i = Math.max(0, L.findIndex(o => o.id === draft[tab])); pickPart(tab, L[(i + e + L.length) % L.length].id); } if (gp.hit(0) && !$('buy').hidden) $('buy').click(); if (gp.hit(1)) closeGarage(); tuneYaw += gp.lx * dt * 2; return; }
        if (gp.hit(3)) garage.offer || act === 'garage' || act === 'use' ? use() : swap(); if (gp.hit(1)) slowOn = !slowOn; if (gp.hit(9)) $('menu').click(); if (gp.hit(8)) camMode = (camMode + 1) % 3; if (gp.hit(13)) mute(); if (gp.hit(11)) { bigMap(); return; }
        if (toyList) { const n = toyList.length, d = (gp.hit(15) || gp.hit(5) ? 1 : 0) - (gp.hit(14) || gp.hit(4) ? 1 : 0), B = $('toybox').querySelectorAll('button'); if (d) toySel = (toySel + d + n) % n; B.forEach((b, i) => b.classList.toggle('hot', i === toySel)); if (gp.hit(0) || gp.hit(7)) { holdToy(toyList[toySel]); toySel = 0; } else if (gp.hit(12)) closeToys(); }
        else if (foot) { const d = (gp.hit(5) ? 1 : 0) - (gp.hit(4) ? 1 : 0); if (d) { const own = GUNS.filter(g => arms.own[g.id]), i = own.findIndex(g => g.id === arms.gun); equip(own[(i + d + own.length) % own.length].id); toast(arms.def.name); } if (gp.hit(2)) reload(); if (gp.hit(12)) { toySel = 0; openToys(); } if (gp.hit(7)) touch.fire = padFire = 1; else if (padFire && !gp.down(7)) touch.fire = padFire = 0; if (gp.down(6) !== padAim) { padAim = gp.down(6); aiming = padAim; } }
        else { if (gp.hit(2)) reset(); if (gp.hit(4)) { const own = SMALL.filter(g => arms.own[g]); equip(own[(own.indexOf(arms.gun) + 1) % own.length]); toast(arms.def.name); } if (gp.hit(5)) touch.fire = padFire = 1; else if (padFire && !gp.down(5)) touch.fire = padFire = 0; }
        const z = camera.fov / 60; if (foot || shiftLock) { view.yaw -= gp.lx * Math.abs(gp.lx) ** .5 * dt * 3.4 * z; view.pitch = clamp(view.pitch - gp.ly * Math.abs(gp.ly) ** .5 * dt * 2.3 * z, -1.15, 1.1); } else if (gp.lx || gp.ly) { look.yaw = -gp.lx * 2.4; look.pitch = clamp(gp.ly * .7, -.25, .9); look.t = .25; }
      }
    })();
    if (arrows.size) { const on = k => arrows.has('Arrow' + k) ? 1 : 0, z = camera.fov / 60 * dt * (.55 + 1.75 * Math.min(1, (arrowT += dt) / .35)) * (aiming ? .6 : 1); view.yaw += (on('Left') - on('Right')) * z; view.pitch = clamp(view.pitch + (on('Up') - on('Down')) * z * .6, -1.15, 1.1); } else arrowT = 0; // slow at first, for small corrections
    // Thumbs and trackpads are less exact than a mouse, so aiming leans gently towards whoever is nearest the crosshair
    if (foot && free && (ui.touch || ui.pad || ui.track) && (aiming || touch.fire || trigger) && arms.def.muzzle && arms.gun !== 'toy') { let bk = .17, by = 0, bp = 0; const c = camera.position; for (const q of people.list) if (q.state === 'walk') { const dx = q.x - c.x, dz = q.z - c.z, d = Math.hypot(dx, dz); if (d < 1.5 || d > 38) continue; const y = wrap(Math.atan2(dx, dz) - view.yaw), pt = Math.atan2(q.y + 1.35 - c.y, d) - view.pitch, k = Math.hypot(y, pt * .7) * (q.role === 'cop' ? .7 : 1); if (k < bk) { bk = k; by = y; bp = pt; } } if (bk < .17) { const k = ease(ui.touch ? 5 : 4, dt); view.yaw += by * k; view.pitch += bp * k; } }

    boostT -= sdt; if ((gunsT += dt) > 12) { gunsT = 0; const n = GUNS.reduce((a, g) => a + (g.id !== 'pistol' && arms.own[g.id]?.mag !== undefined ? arms.own[g.id].mag + arms.own[g.id].left : 0), 0); if (n !== gunsWas) { gunsWas = n; garage.save(); } } // spent rounds are remembered too
    arms.wait -= sdt; if (arms.reload > 0 && (arms.reload -= sdt) <= 0) { const o = arms.own[arms.gun], n = Math.min(arms.def.mag - o.mag, o.left); o.mag += n; o.left -= n; sound.click(1600); ammo(); }
    if (!foot) { // shooting from the car
      carGun += dt; const armed_ = free && !wheel && !toyList && !mapOpen, shoot = armed_ && (trigger || touch.fire); if (shoot) { carGun = 0; pend = .25; } else pend -= dt; const out = armed_ && carGun < 1.4 && seatT >= 1; carW += ((out && arms.reload <= 0 ? 1 : out ? .35 : 0) - carW) * ease(18, dt);
      if (armed_) { carAim(); if (carW < .5) muzzle.set(.86, 1.22, .3).applyQuaternion(car.body.rotation()).add(car.body.translation()); const dx = carAt.x - muzzle.x, dz = carAt.z - muzzle.z, y = wrap(Math.atan2(dx, dz) - carSpot().yaw); carYaw += wrap(y - carYaw) * ease(20, dt); carPitch += (clamp(Math.atan2(carAt.y - muzzle.y, Math.hypot(dx, dz)), -.6, .8) - carPitch) * ease(20, dt); }
      if (armed_ && (shoot || pend > 0) && arms.wait <= 0 && carW > .6) { fire(); pend = 0; if (!arms.def.auto) { trigger = false; touch.fire = 0; } }
      const mark = armed_ && (!byThumb() || out); body.toggle('sight', mark); if (mark) { let x = ptr.x, y = ptr.y; if (byThumb()) { sight.copy(carAt).project(camera); x = (sight.x + 1) / 2 * box.w; y = (1 - sight.y) / 2 * box.h; } else if (shiftLock) { x = box.w / 2; y = box.h * .38; } $('cross').style.transform = `translate(${(x - box.w / 2).toFixed(1)}px,${(y - box.h / 2).toFixed(1)}px)`; }
    } else if (body.contains('sight')) { body.remove('sight'); $('cross').style.transform = ''; }

    /* Input to intentions */
    if (held('gas') && !foot) gasAt = clock; if (!touch.fire || foot || held('brake')) keepGas = false; else if (ui.touch && clock - gasAt < .6) keepGas = true; // one thumb: the car keeps going while you shoot
    const input = { throttle: free && !foot ? clamp((held('gas') || keepGas ? 1 : 0) + gp.gas - (held('brake') ? 1 : 0) - gp.brake, -1, 1) : 0, steer: 0, handbrake: foot || tuning || busted > 0 || playing && (held('hand') || gp.on && gp.down(0)) ? 1 : 0 };
    const st = free && !foot ? clamp((held('left') ? 1 : 0) - (held('right') ? 1 : 0) - touch.mx - gp.mx, -1, 1) : 0; steerIn += clamp(st - steerIn, -dt * 7, dt * 7); input.steer = steerIn; input.ctl = foot ? 0 : clamp((1 - timeScale) / (1 - SLOW), 0, 1);
    if (foot) {
      if (shiftLock && !locked() && lastMouse !== null) { const w = box.w; if (lastMouse < 14) view.yaw += dt * 2.2; else if (lastMouse > w - 14) view.yaw -= dt * 2.2; } // when the mouse can't be captured, screen edges keep turning
      const f = free ? (held('gas') ? 1 : 0) - (held('brake') ? 1 : 0) + touch.my + gp.my : 0, s = free ? (held('right') ? 1 : 0) - (held('left') ? 1 : 0) + touch.mx + gp.mx : 0, l = Math.max(1, Math.hypot(f, s)), sn = Math.sin(view.yaw), cs = Math.cos(view.yaw), v = aiming ? 3 : 6.4;
      player.want.x = (sn * f - cs * s) / l * v * (boostT > 0 ? 1.4 : 1) * (f || s ? 1 : 0); player.want.z = (cs * f + sn * s) / l * v * (boostT > 0 ? 1.4 : 1) * (f || s ? 1 : 0); player.want.jump = free && (held('slow') || !!touch.jump || gp.on && gp.down(0));
      const shooting = trigger || touch.fire || aiming || arms.wait > 0 && arms.gun !== 'fist' || punchT < .36, face = shiftLock || shooting ? view.yaw : f || s ? Math.atan2(player.want.x, player.want.z) : null; if (face !== null && free) player.yaw += wrap(face - player.yaw) * ease(shiftLock ? 30 : 13, dt);
      if (free && !wheel && (trigger || touch.fire) && arms.wait <= 0) { fire(); if (!arms.def.auto) { trigger = false; touch.fire = 0; } }
      throwT += sdt; if (!tossed && throwT > .3) { tossed = true; camera.getWorldDirection(eyeDir); garage.toss(toyById[garage.sel], tmp.set(player.x + Math.sin(player.yaw) * .5, player.y + 1.6, player.z + Math.cos(player.yaw) * .5), eyeDir); sound.burst(.3, 700, .2, timeScale); }
      punchT += sdt; if (!struck && punchT > .12) { struck = true; punchLands(); }
    }

    /* Other players */
    { const c = carSpot(), f = player.on || player.dead, me_ = { id: net.id, name: net.name, mode: player.dead || player.fly ? 2 : f ? 1 : 0, driving: !f, p: f ? { x: player.x, y: player.y, z: player.z } : c.p, q: car.body.rotation(), yaw: f ? player.yaw : c.yaw, speed: car.speed / 3.6, steer: car.steer, pitch: f ? view.pitch : carPitch, aimYaw: carYaw, gun: arms.gun === 'toy' ? 0 : arms.def.i, aim: f ? aimW > .4 : carW > .4, hp: Math.max(0, player.hp), outfit: garage.outfit, toy: garage.driving.i, look: garage.driving.look || garage.mycar };
      net.update(dt, me_); if (net.on && !foot) player.heal(sdt); }

    /* Simulation */
    acc += sdt; let guard = 0, hop = false;
    { const b = phys.car.body.translation(); player.on ? phys.around(b.x, b.z, player.x, player.z) : phys.around(b.x, b.z); }
    while (acc >= DT && guard++ < 14) { player.step(); const r = phys.step(input); pose(); things.capture(); people.capture(); police.capture(); traffic.capture(); acc -= DT; if (r === 'respawn') hop = true; }
    if (guard >= 14) acc = 0; if (hop) { snap(); if (!foot) toast('Back on the road'); }
    for (const f of phys.felled.splice(0)) { const ty = f.f.type, tree = ty === 'tree' || ty === 'bigtree', stone = ty === 'rock' || ty === 'planter'; if (!phys.loose.some(l => l.f === f.f)) land.fell(f.f, f.dx, f.dz);
      if (Math.hypot(f.f.x - camera.position.x, f.f.z - camera.position.z) < 120) {
        if (tree) { sound.thump(.8, 95, .35, timeScale); sound.burst(.55, 1500, .7, timeScale, .6, 'bandpass'); const h = ty === 'tree' ? 4 : 6.5; for (let i = 0; i < 26; i++) fx.puff(f.f.x + (Math.random() - .5) * h * .7, h * (.7 + Math.random() * .4), f.f.z + (Math.random() - .5) * h * .7, f.dx * 2 + (Math.random() - .5) * 3, Math.random() * 2, f.dz * 2 + (Math.random() - .5) * 3, .1 + Math.random() * .12, 1.2 + Math.random(), [.16, .26, .06], 1, 3, .1); }
        else if (stone) { sound.thump(.9, 70, .3, timeScale); for (let i = 0; i < 10; i++) fx.puff(f.f.x, .3 + Math.random() * .5, f.f.z, f.dx * 3 + (Math.random() - .5) * 4, 1 + Math.random() * 2, f.dz * 3 + (Math.random() - .5) * 4, .2 + Math.random() * .25, .7, [.5, .47, .42], .7, 4, 1); }
        else { sound.hit(f.f.fence ? .5 : .9, timeScale); sound.burst(f.f.fence ? .35 : .5, 2600, .4, timeScale, 1, 'bandpass'); for (let i = 0; i < (f.f.fence ? 5 : 12); i++) fx.spark(f.f.x, .4 + Math.random(), f.f.z, 1); }
      } if (f.f.type === 'hydrant') spouts.push({ x: f.f.x, z: f.f.z, t: 14 }); if (f.mine) { shake = Math.min(.6, shake + (f.f.fence ? .12 : .3)); scare(f.f.x, f.f.z, 18, 6); crime(f.f.fence || stone ? .04 : tree ? .12 : .3); net.send('p', [f.i, f.dx, f.dz]); } }
    for (const w of spouts) { w.t -= sdt; if (Math.hypot(w.x - camera.position.x, w.z - camera.position.z) < 90) for (let i = 0; i < 2; i++) fx.puff(w.x, .3, w.z, (Math.random() - .5) * 1.6, 7 + Math.random() * 3, (Math.random() - .5) * 1.6, .35, 1.1, [.8, .92, 1], .5, 9, 1.4); } while (spouts[0]?.t <= 0) spouts.shift();
    const a = clamp(acc / DT, 0, 1), me = who().pos, fl = phys.dir(0, 0, 1); things.draw(a, camera.position); land.loose(phys.loose, a); lot.update(camera.position); if (garage.driving.police) model.cop.flash(clock, true, .5);
    camera.getWorldDirection(eyeDir); const lookF = flat(eyeDir.x, eyeDir.z), mine = { pos: car.body.translation(), vel: car.body.linvel(), f: flat(fl.x, fl.z), hw: .78, hl: 1.45, player: !foot }, boxes = [mine, ...police.hitboxes(), ...traffic.hitboxes().map(b => (b.lawful = b.car.state === 'drive', b)), ...lot.boxes(), ...net.boxes()];
    people.update(sdt, boxes, me, foot ? player : null, phys.items, traffic.time, (p, c, sp, how) => {
      if (!c.player) return; if (how === 'bump') { sound.thump(.3, 120, .1, timeScale); sound.yelp(.18, timeScale); return; }
      const v = car.body.linvel(), k = -26; car.body.applyImpulse({ x: v.x * k, y: 0, z: v.z * k }, true); sound.hit(Math.min(.9, .3 + sp * .03), timeScale); sound.yelp(.4, timeScale); shake = Math.min(.5, shake + .12); crime(how === 'kill' ? 1 : .5); if (how === 'kill') down++; hud(); scare(p.x, p.z, 30, 9);
    }, lookF);
    traffic.blockers = [{ x: mine.pos.x, z: mine.pos.z, r: 1.35, me: !foot }, ...police.cops.filter(c => c.on).map(c => ({ x: c.p1.x, z: c.p1.z, r: 1.4 }))]; if (foot) traffic.blockers.push({ x: player.x, z: player.z, r: .45, me: true }); for (const c of lot.list) traffic.blockers.push({ x: c.p.x, z: c.p.z, r: 1.35 }); for (const r of net.others()) traffic.blockers.push({ x: r.pos.x, z: r.pos.z, r: r.mode ? .45 : 1.35 });
    for (const p of people.list) if (p.state !== 'off') { const x = p.state === 'down' ? p.p1.x : p.x, z = p.state === 'down' ? p.p1.z : p.z; if (p.state === 'down' ? p.t < 12 && p.p1.y < 1 && isRoad(x, z) : p.y < .1) traffic.blockers.push({ x, z, r: .42 }); }
    traffic.update(sdt, me, lookF, fx); if (!foot && playing && Math.hypot(mine.vel.x, mine.vel.z) > 3) for (const t of police.patrols()) if (t.state === 'crash' && Math.hypot(t.p1.x - me.x, t.p1.z - me.z) < 3.8 && police.adopt(t)) { crime(Math.max(1.5, 4.1 - police.heat)); toast('You hit a police car!'); break; } // you drove into a police car
    if ((parkT -= dt) < 0) { parkT = 3; parkCops(me); } if (traffic.horn) { const d = Math.hypot(traffic.horn.x - me.x, traffic.horn.z - me.z); if (d < 60) sound.horn(1 - d / 60, timeScale); traffic.horn = null; }
    if (foot) { player.heal(sdt); runHit -= sdt; if (runHit <= 0) for (const b of boxes) { if (b === mine) continue; const dx = player.x - b.pos.x, dz = player.z - b.pos.z, sp = Math.hypot(b.vel.x, b.vel.z); if (sp < 4 || Math.abs(player.y - b.pos.y) > 1.5) continue; const al = dx * b.f.x + dz * b.f.z, si = dx * b.f.z - dz * b.f.x; if (Math.abs(al) < b.hl + .35 && Math.abs(si) < b.hw + .3) { player.hit(sp * 4.2, b.vel.x / sp, b.vel.z / sp, sp * .9); runHit = .8; sound.hit(.8, timeScale); shake = .4; fx.blood(player.x, player.y + 1, player.z, b.vel.x * .5, b.vel.z * .5, 8); } }
      if (player.wet() && !player.dead) { player.hp = 0; } if (player.hp <= 0 && !player.dead) { player.dead = 3; jailed = police.stars > 0 && !player.wet() && clock - friendT > 3; body.add('dead'); { const n = garage.lose(); if (n) toast(`You dropped the $${n}`); hud(); } if (wheel) closeWheel(false); if (!player.wet()) fx.pool(player.x, ground(player.x, player.z), player.z, 2.6); trigger = aiming = false; } }
    // Things people notice without a bang: a gun in your hand, driving on the sidewalk, racing, someone lying dead
    if ((oddT -= dt) < 0 && playing && !tuning) { oddT = .4; if (foot) { if (arms.def.muzzle && arms.gun !== 'toy') scare(player.x, player.z, aiming || aimW > .6 ? 22 : 9, 4); } else { const v = car.body.linvel(), sp = Math.hypot(v.x, v.z), q = car.body.translation(); if (sp > 5 && !isRoad(q.x, q.z) && q.y < 2) scare(q.x + v.x * .6, q.z + v.z * .6, 16, 4); else if (sp > 26) scare(q.x + v.x * .5, q.z + v.z * .5, 14, 3); } for (const p of people.list) if (p.state === 'down' && p.hp <= 0 && p.t < 40) scare(p.p1.x, p.p1.z, 8, 4); }

    /* Shops: what you are looking at, and who your gun is pointed at */
    aimedAt = null; const armed = foot && arms.def.muzzle && arms.gun !== 'toy' && aimW > .6 && free; if (armed) for (const r of garage.tills) { const c = r.clerk; if (c.state !== 'walk' || shopAt(player.x, player.z) !== r.s) continue; tmp.set(c.x, c.y + 1.5, c.z).sub(camera.position); const t = tmp.dot(eyeDir); if (t > .5 && t < 15 && tmp.addScaledVector(eyeDir, -t).length() < .62) aimedAt = c; }
    garage.rob(sdt, player, aimedAt, (e, d) => { if (e === 'paid') { hud(); toast(`+$${d.n}! Run, the police are coming!`); police.raid(); scare(player.x, player.z, 40, 12); sound.alarm(9, .10, timeScale); } else if (e === 'left') { toast('You left without the money'); crime(4); } });
    garage.closing(dt, player); garage.look(player, lookF); garage.fly(sdt, foot ? player : me, [...police.cops.filter(c => c.on), ...traffic.cars.filter(c => c.state !== 'off')].map(c => c.p1).concat(lot.list.map(c => c.p)), (e, t) => { if (e === 'landed') { lot.forget(r => r.id === t.id); snap(); camYaw = null; scare(car.body.translation().x, car.body.translation().z, 20, 5); sound.boom(t.special ? .9 : .45, timeScale); sound.swoosh(false); shake = t.special ? .5 : .25; toast(t.special ? `HELLCAT SMART! ${getIn()}` : `${t.name}! ${getIn()}`); equip('fist'); hud(); } else toast(e === 'inside' ? 'Throw it outside, there is no room in here' : 'No room for a car there'); });
    if (player.dead && (player.dead -= dt) <= 0) jailed ? release() : restart();
    if (busted > 0) { if ((busted -= dt) <= 0) release(); } else if (playing && !player.dead) { police.update(sdt, dt); police.walk(sdt, phys.items); }
    if (police.event) { if (police.event === 'busted') { const n = garage.lose(); if (n) { toast(`The police took the $${n} back`); hud(); } busted = 2.6; slowOn = false; if (wheel) closeWheel(false); body.add('busted'); } else if (police.event === 'gaveup') { const n = garage.keep(); toast(`Five minutes! The police gave up${n ? `. You keep the $${n}` : ''}`); } else { const n = garage.keep(); toast(n ? `You got away with $${n}!` : 'You got away!'); } police.event = null; }
    if (police.stars !== starsShown) { starsShown = police.stars; $('stars').innerHTML = [1, 2, 3, 4, 5].map(i => `<i class="${i <= starsShown ? 'on' : ''}">★</i>`).join(''); $('stars').setAttribute('aria-label', `Wanted level ${starsShown} of 5`); $('wanted').classList.toggle('on', starsShown > 0); }
    if (starsShown) { const hid = police.met && police.seenAgo > .6; $('wanted').classList.toggle('lost', hid); $('hint').textContent = police.bust > .15 ? 'Move or you are busted!' : hid ? `Stay hidden: ${Math.max(1, Math.ceil(police.wait - police.seenAgo))} s` : police.robbery ? 'Robbery! Every car is looking for you' : 'Get away from the police'; const left = Math.max(0, LONG - police.chase) | 0; $('hint').textContent += ` (${left / 60 | 0}:${String(left % 60).padStart(2, '0')})`; }
    sound.siren(starsShown && police.nearest < 140 ? (1 - police.nearest / 140) ** 1.5 : 0, timeScale, sirenT += sdt);
    P.lerpVectors(p0, p1, a); Q.slerpQuaternions(q0, q1, a); F.set(0, 0, 1).applyQuaternion(Q); U.set(0, 1, 0).applyQuaternion(Q);
    model.group.position.copy(P); model.group.position.y += .02; model.group.quaternion.copy(Q); const ride = garage.driving, rk = ride.wheel || 1; model.group.scale.setScalar(garage.size()); model.shell.position.y = ride.lift || 0; { const sp = car.speed / 3.6, acc = clamp((sp - lastV) / Math.max(sdt, .004), -14, 14), lat = clamp(car.steer * sp * sp * .5, -11, 11) * (car.grounded ? 1 : 0); lastV = sp; bodyP += (-acc * .0032 - bodyP) * ease(6, sdt); bodyR += (lat * .0045 - bodyR) * ease(6, sdt); model.shell.rotation.set(bodyP, 0, bodyR); }
    model.wheels.forEach((w, i) => { w.hub.scale.setScalar(rk); w.hub.position.y = .307 * rk + clamp(car.drop[i], -.1, .07); w.hub.rotation.y = i < 2 ? car.steer : 0; w.spin.rotation.x = s0[i] + (s1[i] - s0[i]) * a; });
    model.setBrake(playing && !foot && (input.throttle < 0 || input.handbrake));

    if (car.jump) { const m = car.jump.metres; car.jump = null; if (m > 4 && playing && !foot) { const rec = m > best; if (rec) { best = m; try { localStorage.setItem('smart-best', best.toFixed(2)); } catch { /* storage unavailable */ } } toast(`${m.toFixed(1)} m jump${rec ? ', new best!' : ''}`); hud(); } }
    if (phys.countHits()) { hud(); sound.hit(.35, timeScale, 1); if (car.hits === phys.items.length) toast('Everything smashed! Press T to rebuild'); }
    if (car.impact > 4 && !foot) scare(P.x, P.z, 20, 5); if (car.impact > 1.6 && !foot) { sound.hit(car.impact * .09, timeScale); shake = Math.min(.5, shake + car.impact * .035); } car.impact = 0; if (car.crash > EJECT && !foot && free && seatT >= 1) eject(car.crash, car.crashV); car.crash = 0;
    if (player.fly?.thud) { fx.blood(player.x, player.y + .4, player.z, player.vx, player.vz, 9); sound.thump(.8, 90, .25, timeScale); shake = Math.min(.5, shake + .25); player.fly.thud = 0; }

    /* Tyres */
    const v = car.body.linvel(), speed = Math.hypot(v.x, v.z), sliding = car.grounded > 1 && speed > 1 && (Math.abs(car.slip) > 2.4 || (input.handbrake && speed > 3) || ride.burnout && !foot && input.throttle > 0 && car.speed > 0 && car.speed < 75); puffT += sdt; const emit = puffT > .022; if (emit) puffT = 0;
    for (const j of [0, 1]) {
      tmp.set(j ? -.72 : .72, .02, -.985).applyQuaternion(Q).add(P); const gy = ground(tmp.x, tmp.z), soft = tmp.x > -98 && tmp.x < 26 && tmp.z > 10 && tmp.z < 130 || tmp.x > 118 && tmp.x < 170 && tmp.z > 80 && tmp.z < 130;
      if (emit && car.grounded > 1 && speed > 3 && (sliding || soft)) fx.puff(tmp.x, tmp.y + .1, tmp.z, v.x * .15 + (Math.random() - .5), .5 + Math.random() * .7, v.z * .15 + (Math.random() - .5), .7 + Math.random() * .5, .9 + Math.random() * .6, soft ? [.62, .52, .38] : [.82, .82, .83], soft ? .28 : .2);
      if (sliding && tmp.y - gy < .25) { const sx = tmp.set(1, 0, 0).applyQuaternion(Q).clone().multiplyScalar(.085), c = V().set(j ? -.72 : .72, 0, -.985).applyQuaternion(Q).add(P); c.y = gy + .02; const l = c.clone().sub(sx), r = c.clone().add(sx); l.y = r.y = c.y; if (!prev[j]) prev[j] = [l, r]; else if (prev[j][0].distanceTo(l) > .12) { fx.skid(j, prev[j], [l, r]); prev[j] = [l, r]; } } else prev[j] = null;
    }
    if (emit && ride.flames && !foot && input.throttle > 0 && (ride.jet || Math.random() < .35 + .4 * (car.speed < 90))) for (const e of ride.flames) { tmp.set(...e).applyQuaternion(Q).add(P); const b = ride.jet ? 7 : 3; fx.puff(tmp.x, tmp.y, tmp.z, v.x - F.x * b, .2, v.z - F.z * b, ride.jet ? .42 : .24, ride.jet ? .22 : .13, Math.random() < .3 ? [.5, .7, 1] : [1, .5, .12], 1.4, 0, .6); }
    if (P.y < -1 && !wetFx && !onLand(P.x, P.z)) { wetFx = true; for (let i = 0; i < 50; i++) fx.puff(P.x + (Math.random() - .5) * 2, -1.4, P.z + (Math.random() - .5) * 2.6, (Math.random() - .5) * 5, 3 + Math.random() * 5, (Math.random() - .5) * 5, .8 + Math.random(), 1 + Math.random() * .5, [.85, .95, 1], .7, 7); sound.hit(.9, timeScale, 1); } if (P.y > 0) wetFx = false;

    /* Camera */
    const heading = speed > 3 && car.speed > 0 ? Math.atan2(v.x * .5 + F.x * speed * .5, v.z * .5 + F.z * speed * .5) : Math.atan2(F.x, F.z), k = foot ? 0 : Math.min(1.35, speed * 3.6 / MAX_KMH);
    if (camYaw === null) camYaw = heading; camYaw += wrap(heading - camYaw) * ease(car.grounded ? 4.5 : 1.2, dt * (.35 + .65 * timeScale)); let up3 = YUP, snapCam = false, scoped = false;
    if (!drag && (look.t -= dt) < 0 && playing) { look.yaw *= 1 - ease(3, dt); look.pitch *= 1 - ease(3, dt); }
    orbit += ((calm || shiftLock ? 0 : slow * (car.grounded ? .45 : 1.25)) - orbit) * ease(1.6, dt); let fov = 56 + (calm ? 0 : 14 * k) - 15 * slow;
    PP.lerpVectors(player.p0, player.p1, a);
    if (!playing) { const y = clock * (calm ? 0 : .14) + 2.5, d = box.w < box.h ? 6.6 : 5; want.set(Math.sin(y) * d, 1.2, Math.cos(y) * d).add(P); aim.set(0, .95, 0).add(P); camPos.copy(want); fov = box.w < box.h ? 60 : 46; }
    else if (foot) {
      scoped = aiming && arms.gun === 'sniper' && !player.dead; const yaw = view.yaw, cp = Math.cos(view.pitch), fx1 = Math.sin(yaw) * cp, fy1 = Math.sin(view.pitch), fz1 = Math.cos(yaw) * cp, side = (shiftLock || aiming ? .58 : .28) * (box.w < box.h ? .5 : 1), dist = scoped ? 0 : player.dead ? 4.5 : aiming ? 1.7 : camMode === 1 ? 5.6 : camMode === 2 ? 0 : 3.4;
      tmp.set(PP.x, PP.y + 1.62, PP.z); aim.set(-Math.cos(yaw) * side, .06, Math.sin(yaw) * side); if (dist === 0) aim.set(fx1 * .22, .04, fz1 * .22);
      want.copy(aim).addScaledVector(eyeDir.set(fx1, fy1, fz1), -dist); const len = want.length(), dir = want.clone().divideScalar(len || 1), hit = phys.world.castRay(new RAPIER.Ray(tmp, dir), len + .25, true, RAPIER.QueryFilterFlags.ONLY_FIXED); want.copy(dir).multiplyScalar(hit ? Math.max(.12, hit.timeOfImpact - .25) : len).add(tmp); want.y = Math.max(want.y, ground(want.x, want.z) + .15);
      camPos.lerp(want, camPos.distanceTo(want) > 12 ? 1 : ease(26, dt)); aim.copy(camPos).addScaledVector(eyeDir, 10); fov = scoped ? arms.def.zoom : aiming ? 44 : 62 - 8 * slow;
    }
    else if (tuning) { if (!drag && !calm) tuneYaw += dt * .16; const side = box.w > box.h * 1.15 && body.contains('short'), d = box.w < box.h ? 7.3 : 5.2, pt = clamp(look.pitch * .7 + .16, .02, .75); want.set(P.x + Math.sin(tuneYaw) * d * Math.cos(pt), P.y + .75 + Math.sin(pt) * d, P.z + Math.cos(tuneYaw) * d * Math.cos(pt)); aim.set(P.x, P.y + (side ? .62 : box.w < box.h ? -.15 : .2), P.z); if (side) { aim.x += Math.cos(tuneYaw) * 1.25; aim.z -= Math.sin(tuneYaw) * 1.25; } camPos.lerp(want, tuneT ? ease(9, dt) : 1); tuneT = 1; look.t = 1; fov = 50; }
    else if (camMode === 2) { camPos.set(0, 1.12, 1.02).applyQuaternion(Q).add(P); aim.set(Math.sin(look.yaw) * 8, 1.0, 1 + Math.cos(look.yaw) * 8).applyQuaternion(Q).add(P); fov += 10; up3 = U; }
    else {
      const far = (camMode ? 8.6 : 5.6) + 1.3 * k - 1.0 * slow, up = (camMode ? 3.4 : 1.95) - 1.0 * slow, y = shiftLock ? view.yaw + Math.PI : camYaw + Math.PI + look.yaw + orbit, pt = shiftLock ? -view.pitch - .12 : look.pitch, c = Math.cos(pt);
      tmp.copy(P); tmp.y += .85; want.set(Math.sin(y) * far * c, up + Math.sin(pt) * far, Math.cos(y) * far * c);
      const len = want.length(), dir = want.clone().divideScalar(len), hit = phys.world.castRay(new RAPIER.Ray(tmp, dir), len + .3, true, RAPIER.QueryFilterFlags.ONLY_FIXED); want.copy(dir).multiplyScalar(hit ? Math.max(1.6, hit.timeOfImpact - .3) : len).add(tmp);
      want.y = Math.max(want.y, ground(want.x, want.z) + .45); for (const c of [...police.cops.filter(c => c.on), ...traffic.cars]) if (Math.hypot(c.p1.x - want.x, c.p1.z - want.z) < 2.6 && c.state !== 'off') want.y = Math.max(want.y, c.p1.y + 2.5); if (camPos.distanceTo(want) > 30) camPos.copy(want);
      camPos.addScaledVector(tmp.set(v.x, v.y * .8, v.z), sdt); camPos.lerp(want, ease(shiftLock ? 16 : 9, dt)); if (shiftLock) aim.copy(P).add(tmp.set(0, 1.25, 0)); else { aim.copy(P).addScaledVector(F, .6 * (1 - slow)); aim.y += .95 - .15 * slow; }
    }
    body.toggle('scoped', scoped); camera.position.copy(camPos); shake *= 1 - ease(7, sdt); if (!calm && shake > .005 && !scoped) { camera.position.x += (Math.random() - .5) * shake * .25; camera.position.y += (Math.random() - .5) * shake * .25; }
    camera.up.copy(up3); camera.lookAt(aim); if (Math.abs(camera.fov - fov) > .02) { camera.fov += (fov - camera.fov) * (playing ? ease(foot ? 14 : 5, dt) : 1); camera.updateProjectionMatrix(); }

    /* People, drivers, guns */
    camera.updateMatrixWorld(); figs.begin(); arms.begin(); model.group.updateMatrix(); if (!foot) { if (seatT < 1) { seatT = Math.min(1, seatT + dt / .5); const e = seatT * seatT * (3 - 2 * seatT); PM.multiplyMatrices(model.group.matrix, sitM); PM.decompose(tmp, tiltQ, want); seatFrom.decompose(PP, PQ, want); PP.lerp(tmp, e); PP.y += Math.sin(e * Math.PI) * .12; PQ.slerp(tiltQ, e); PM.compose(PP, PQ, one); figs.add(myBody, PM, myLook, .42 * e, [['idle', 0, 1 - e], ['drive', 7, e, true]]); } else { const m = drawDriver(figs, myBody, model.group.matrix, myLook, car.steer, false, false, false, { w: carW, yaw: carYaw, pitch: carPitch + clamp(arms.wait, 0, .12) * arms.def.big * .5 }); if (m) { if (camMode !== 2 || carW > .1) arms.show(arms.gun, m); if (carW > .5) muzzle.set(...arms.def.muzzle).applyMatrix4(m); } } }
    if (foot) {
      const sp = Math.hypot(player.vx, player.vz), mv = clamp(sp / 5, 0, 1), air = player.airT > .1 ? 1 : 0, g = arms.def; handToy = null; player.move += (mv - player.move) * ease(12, dt); player.air = (player.air || 0) + (air - (player.air || 0)) * ease(14, dt); const dirY = Math.atan2(player.vx, player.vz); let rel = sp > .6 ? wrap(dirY - player.yaw) : 0, back = 1; if (Math.abs(rel) > 1.75) { rel = wrap(rel + Math.PI); back = -1; } player.twist = (player.twist || 0) + (rel - (player.twist || 0)) * ease(14, dt); player.phase += back * sdt * sp / figs.stride.jog; player.idle = (player.idle || 0) + sdt * .32; const walkish = clamp((4.2 - sp) / 1.6, 0, 1); player.lope = (player.lope || 0) + (walkish - (player.lope || 0)) * ease(8, dt);
      const ready = g.grip && (aiming || shiftLock || trigger || touch.fire || arms.wait > -.6) && arms.reload <= 0; aimW += ((ready ? 1 : 0) - aimW) * ease(16, dt); { const fw = Math.sin(player.yaw) * player.vx + Math.cos(player.yaw) * player.vz, sd = Math.cos(player.yaw) * player.vx - Math.sin(player.yaw) * player.vz, k = Math.min(1, 7 * dt); const ax = clamp((fw - (player.fw || 0)) / Math.max(dt, .008), -14, 14), az = clamp((sd - (player.sd || 0)) / Math.max(dt, .008), -14, 14); player.fw = fw; player.sd = sd; player.lx = (player.lx || 0) + (ax * .013 - (player.lx || 0)) * k; player.lz = (player.lz || 0) + (-az * .012 - (player.lz || 0)) * k; if (player.grounded && player.fallV > 5) player.dip = Math.min(.2, player.fallV * .018); player.fallV = player.grounded ? 0 : Math.max(0, -player.vy); player.dip = (player.dip || 0) * (1 - ease(9, dt)); PP.y -= player.dip * .6; PQ.setFromAxisAngle(YUP, player.yaw).multiply(tiltQ.setFromEuler(tiltE.set(player.lx, 0, player.lz))); PM.compose(PP, PQ, one); PP.y += player.dip * .6; } const long = g.grip === 'aimL' || g.grip === 'aimR', near = camera.position.distanceTo(tmp.set(PP.x, PP.y + 1.5, PP.z)) < .75;
      if (!scoped && !near || player.dead) { const over = []; if (!player.dead) { if (g.id === 'fist') { if (punchT < .42 || shiftLock) over.push(['punch', punchSide * 12 + Math.min(11, punchT / .36 * 12), punchT < .42 ? Math.min(1, punchT / .05 + .25, (.42 - punchT) / .14) : 0, false, view.pitch * .6]); } else { const rl = arms.reload > 0 ? 1 - arms.reload / arms.reloadFor : 0; if (long) over.push(['carry', 0, 1 - aimW, false, 0]); if (g.id === 'toy' && throwT < .62) over.push(['throw', throwT / .55 * 15, Math.min(1, throwT / .07 + .2, (.62 - throwT) / .12), false, 0]); else over.push([g.grip, 0, aimW, false, view.pitch + clamp(arms.wait, 0, .12) * g.big * .5]); if (rl > 0) over.push([long ? 'reloadL' : 'reload1', rl * 27, Math.min(1, rl * 8, (1 - rl) * 8), false, view.pitch * .4]); } }
        const F = player.fly, r = F && !player.dead ? (() => { const up = THREE.MathUtils.smoothstep(F.down, 1.05, 1.5), over_ = clamp(F.t * 5, 0, 1) * (1 - up), flat_ = clamp(F.down * 3, 0, 1); return figs.add(myBody, PM.multiply(FM.makeTranslation(0, (.2 + .3 * (1 - clamp(F.down * 5, 0, 1))) * over_, -.9 * over_)).multiply(FM.makeRotationX(Math.PI / 2 * over_)), myLook, 0, [['flail', F.t * .9, 1 - flat_], ['lieB', 0, flat_ * (1 - up), true], ['getup', clamp((F.down - 1.3) / 1, 0, 1) * 27, up, true]]); })() : player.dead ? figs.add(myBody, PM.multiply(new THREE.Matrix4().makeTranslation(0, .16, .9).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2 * clamp((3 - player.dead) * 3, 0, 1))).multiply(new THREE.Matrix4().makeTranslation(0, -.9, 0))), myLook, 0, [['lieA', 0, 1, true]]) : figs.add(myBody, PM, myLook, 0, [['idle', player.idle, (1 - player.move) * (1 - player.air)], ['walk', player.phase * 1.35, player.move * player.lope * (1 - player.air)], ['jog', player.phase, player.move * (1 - player.lope) * (1 - player.air)], ['air', 0, player.air, true]], over, false, player.twist * player.move);
        if (g.grip && r !== undefined && !player.dead && !F) { figs.gun(r, PM, g.grip, gunM); if (g.id === 'toy') { if (!garage.flying && (throwT < .3 || throwT > 1.2)) handToy = { t: toyById[garage.sel], m: gunM.clone().multiply(toyHold) }; } else arms.show(g.id, gunM); muzzle.set(...g.muzzle).applyMatrix4(gunM); } }
      else muzzle.copy(camera.position).addScaledVector(eyeDir, .6).add(tmp.set(0, -.12, 0));
    }
    net.draw(dt, camera.position, lookF); police.draw(a, camera.position); people.draw(a, camera, gunHook); traffic.draw(a, camera.position, lookF);
    garage.update(sdt, clock, me, foot, camera.position, n => { toast(`+$${n}`); hud(); }, handToy);
    arms.floor(sdt, clock, me, camera.position, (g, fresh) => { sound.click(2600); sound.click(1500); toast(fresh ? `${g.name} found! ${ui.pad ? 'LB and RB change weapon' : ui.touch ? 'Tap Guns to choose it' : 'Tab to choose it'}` : `More ${g.name} ammo`); if (fresh && foot && arms.gun === 'fist') equip(g.id); hud(); });
    arms.fly(sdt, (o, d, L) => { const h = trace(o, d, L); return h.ped || h.rem || h.body !== undefined ? h.t : null; }, p => { net.send('b', [p.x, p.y, p.z]); for (const r of net.others()) { const d = r.pos.distanceTo(p); if (d < 7.5) net.hit(r, 110 * (1 - d / 7.5), (r.pos.x - p.x) / (d || 1), (r.pos.z - p.z) / (d || 1)); } explode(p); }, p => fx.puff(p.x, p.y, p.z, 0, .4, 0, .3, .7, [.8, .8, .8], .4)); arms.end(); figs.end(); fx.update(sdt);

    dome.position.copy(camera.position); const c0 = foot ? PP : P; sun.position.copy(c0).addScaledVector(SUN, 170); sun.target.position.copy(c0); land.update(sdt, traffic.time, camera.position); phys.mend(camera.position, land);
    fx.setHeight(box.h * ratio * .9); lens.uniforms.blur.value = calm ? 0 : .11 * k * k * (1 - slow) * (playing ? 1 : 0); lens.uniforms.slow.value = wantSlow ? slow : slow * .5; lens.uniforms.pain.value = foot || net.on ? clamp((100 - player.hp) / 110 + (player.hurtT < .3 ? .35 : 0), 0, .95) : 0;

    /* Readouts */
    const kmh = Math.abs(car.speed), gear = Math.min(8, Math.floor(kmh / 30)), rpm = car.grounded ? .15 + .85 * ((kmh - gear * 30) / 30 * .7 + gear * .05) : .15 + .7 * (held('gas') ? 1 : .3), carD = foot ? Math.hypot(P.x - player.x, P.z - player.z) : 0;
    sound.update(playing && !foot ? clamp(rpm, .1, 1.1) : .06, input.throttle > 0 ? 1 : 0, sliding ? clamp(Math.abs(car.slip) / 8 + .2, 0, 1) : 0, k, timeScale, foot ? clamp(1 - carD / 25, 0, 1) * .5 : 1);
    $('kmh').textContent = Math.round(kmh); $('needle').style.strokeDashoffset = 100 - clamp(kmh / Math.max(140, ride.top), 0, 1) * 75; $('hp').style.width = clamp(player.hp, 0, 100) + '%'; const near = foot && free && !player.dead ? carNear() : null; const offer = foot && free && !toyList ? garage.offer : null, till = foot && free && !offer && garage.tills.find(r => r.step === 'open' && shopAt(player.x, player.z) === r.s), E_ = K('E', 'Y', 'Tap:'), desk = foot && free && !toyList && !offer ? counter() : null; const pm = who().pos, atDen = free && !toyList && !offer && pm.x > den.x - 6 && pm.x < den.x + 15.5 && Math.abs(pm.z - den.z) < (pm.x > den.x + 6.5 ? 4.2 : 7) && (foot || Math.abs(car.speed) < 14); const msg = atDen ? `${K('E', 'Y', 'Tap:')} customize your car` : desk ? `${E_} ${WHAT[desk.type]}` : offer ? (garage.owned.has(offer.id) ? `${E_} hold ${offer.name}` : `${E_} buy ${offer.name}, $${offer.price}`) + ` (${offer.top} km/h)` : near && !desk ? `${K('F', 'Y', 'Tap:')} ${nearWord(near)}` : till ? 'Aim a gun at the clerk to rob the till' : garage.shut(pm) || ''; if (msg) $('prompt').textContent = msg; $('prompt').classList.toggle('on', !!msg); act = atDen ? 'garage' : offer || desk ? 'use' : near ? 'car' : ''; body.toggle('canact', !!act); if (!aiming) $('aim').classList.remove('on'); $('pain').style.opacity = post ? 0 : lens.uniforms.pain.value;
    const bb = garage.bubble || net.others().filter(r => r.say && r.mode !== 9 && r.pos.distanceTo(camera.position) < 45).map(r => ({ text: r.say, who: { state: 'walk', x: r.pos.x, y: r.pos.y + .55, z: r.pos.z } }))[0]; let shown_ = false; if (bb && bb.who.state === 'walk') { tmp.set(bb.who.x, bb.who.y + 2.05, bb.who.z).project(camera); if (tmp.z < 1 && Math.abs(tmp.x) < 1.3) { shown_ = true; if ($('say').textContent !== bb.text) $('say').textContent = bb.text; $('say').style.transform = `translate(-50%,-100%) translate(${((clamp(tmp.x, -.75, .75) + 1) / 2 * box.w).toFixed(1)}px,${((1 - clamp(tmp.y, -.7, .72)) / 2 * box.h).toFixed(1)}px)`; } } $('say').classList.toggle('on', shown_); if (arms.reload > 0) ammo();
    fired = trigger; if (drop) trigger = drop = false;
    if ((mapT -= dt) < 0 && playing) { mapT = .05; if (gps.to && !tuning) { const n = gps.to.name; if (gps.update(who().pos, ...facing(), foot)) { toast(n === 'The place you picked' ? 'You have arrived' : `You have arrived: ${n}`); sound.coin(); } chip(); } drawMap(me, foot ? view.yaw : camYaw); } if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
  }

  /* Loop, dropping resolution if the machine struggles */
  let even = 1 / 60, owed = 0, last = performance.now(), slowFrames = 0, seen = 0; const draw = () => { if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = !(odd ^= 1); const u = lens.uniforms; if (post === 2 || post && (u.slow.value > .01 || u.blur.value > .012 || u.pain.value > .02)) composer.render(); else renderer.render(scene, camera); $('vig').hidden = post === 2; };
  const tick = now => { requestAnimationFrame(tick); const raw = Math.max(0, now - last) / 1000; last = now; if (paused || window.__hold) return; even = Math.abs(raw - even) < .012 ? even + (raw - even) * .15 : raw; owed = clamp(owed + raw - even, -.02, .02); const dt1 = Math.max(.001, even + owed * .1); owed -= owed * .1; frame(Math.min(dt1, .1)); draw(); if (++seen > 60 && playing) { slowFrames = raw > (ui.touch ? .036 : .024) ? slowFrames + 1 : Math.max(0, slowFrames - 2); if (slowFrames > 45) { slowFrames = 0; const L = LEVELS[quality.name]; if (ratio > L.floor + .01) { ratio = Math.max(L.floor, ratio * .82); resize(); } else if (quality.auto && quality.name !== 'low') { applyQuality(quality.name === 'high' ? 'medium' : 'low', true); seen = 0; } } } };
  $('load').hidden = true; for (const i of ['go', 'multi', 'settings', 'how2']) $(i).hidden = false; if (!playing) panels.first();
  window.__game = { release, parkCops, gps, goTo, net, store, wear, lot, carNear, take, eject, panels, carAim, get carW() { return carW; }, get carAt() { return carAt; }, ptr, link, scare, land, openGarage, closeGarage, showTab, pickPart, bigMap, box, garage, use, openToys, holdToy, trace, frame, draw, phys, people, police, traffic, player, arms, view, keys, camera, scene, model, go, snap, swap, equip, openWheel, closeWheel, pickSlot, setLock, info: renderer.info, set trigger(v) { trigger = v; }, set aiming(v) { aiming = v; }, set cam(n) { camMode = n; }, get slow() { return timeScale; } };
  requestAnimationFrame(tick);
}
const start = d => boot(d).catch(e => { console.error(e); $('load').hidden = true; $('fail').hidden = false; });
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
