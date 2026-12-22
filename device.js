// What this device can do: graphics level, touch or mouse, joystick, and game controllers.
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
export const LEVELS = {
  low: { ratio: 1, floor: .6, shadow: 1024, area: 28, post: 0, cars: 12, people: 26, view: .55, close: 9 },
  medium: { ratio: 1.3, floor: .75, shadow: 1024, area: 36, post: 1, cars: 18, people: 42, view: .8, close: 18 },
  high: { ratio: 1.6, floor: .8, shadow: 2048, area: 42, post: 2, cars: 26, people: 62, view: 1, close: 27 },
};
const coarse = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 0;
function guess() {
  let gpu = ''; try { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'); gpu = x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; g.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* the game shows its own message when there is no WebGL */ }
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu) || mem && mem <= 3 || cores <= 2) return 'low';
  if (coarse) return mem && mem <= 4 || cores <= 4 || /Mali-(4|T|G3|G5[12])|Adreno \(TM\) [345]|PowerVR/i.test(gpu) ? 'low' : 'medium';
  return cores <= 4 || mem && mem <= 4 || /Intel.*(HD|UHD)/i.test(gpu) ? 'medium' : 'high';
}
const saved = store('smart-quality');
export const quality = { auto: !LEVELS[saved], name: LEVELS[saved] ? saved : guess() };
export const lite = quality.name === 'low' || coarse; // smaller textures and lighter car: decided once, before loading
export const setQuality = n => { store('smart-quality', n); };

/* Shows the touch controls as soon as someone touches, and hides them again for a keyboard, mouse or controller */
const track0 = store('smart-pointer');
export const ui = { touch: coarse, pad: false, change: null, mac: /Mac/i.test(navigator.platform), track: track0 ? track0 === 'trackpad' : /Mac/i.test(navigator.platform) && !coarse, told: () => { const t = store('smart-track-told'); store('smart-track-told', '1'); return !!t; } };
export const setTrack = on => { ui.track = on; store('smart-pointer', on ? 'trackpad' : 'mouse'); ui.change?.(); };

/* Two fingers sliding on a trackpad arrive as wheel events. use(event, dx, dy) gets how far the fingers moved and returns true when the game used it.
   Macs keep sending events after the fingers lift (the glide), which would make the view drift, so those are held back. */
export function twoFingers(use, found) {
  let last = 0, peak = 0, was = 0, fall = 0, side = 0;
  addEventListener('wheel', e => {
    if (e.ctrlKey) { e.preventDefault(); return; } // pinching must not zoom the page
    if (!ui.track && store('smart-pointer') !== 'mouse' && !e.shiftKey && e.deltaMode === 0 && e.deltaX && ++side === 6) { ui.track = true; ui.change?.(); found(); } // a plain mouse wheel never goes sideways
    if (!ui.track) return; const u = e.deltaMode === 1 ? 16 : 1, dx = -e.deltaX * u, dy = -e.deltaY * u, now = performance.now(), size = Math.hypot(dx, dy);
    if (now - last > 90 || size > was * 1.3 + 2) { peak = size; fall = 0; } else if (size < was) fall++; else if (size > was) fall = Math.max(0, fall - 2);
    peak = Math.max(peak, size); last = now; was = size;
    const k = (fall > 5 && size < peak * .7 ? .15 : 1) * Math.min(1, 90 / (size || 1)); if (use(e, dx * k, dy * k)) e.preventDefault();
  }, { passive: false });
}
const mode = (touch, pad) => { if (ui.touch === touch && ui.pad === pad) return; ui.touch = touch; ui.pad = pad; document.body.classList.toggle('tui', touch); document.body.classList.toggle('onpad', pad); ui.change?.(); };
document.body.classList.toggle('tui', coarse); let touchedAt = -1e9;
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { touchedAt = performance.now(); mode(true, false); } else if (e.pointerType === 'mouse' && performance.now() - touchedAt > 1200) mode(false, false); }, true);
addEventListener('keydown', e => { if (e.isTrusted !== false && !e.metaKey) mode(false, false); }, true);
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false }); // no accidental zooming

/* Floating joystick: put a thumb anywhere in the left corner. out.mx right, out.my up, -1..1 */
export function joystick(zone, out) {
  const base = zone.firstElementChild, knob = base.firstElementChild; let id = null, ox = 0, oy = 0;
  const end = e => { if (e.pointerId !== id) return; id = null; out.mx = out.my = 0; zone.classList.remove('held'); base.style.cssText = ''; knob.style.transform = ''; };
  zone.addEventListener('pointerdown', e => { if (id !== null) return; e.preventDefault(); id = e.pointerId; try { zone.setPointerCapture(id); } catch { /* pointer already gone */ } const r = zone.getBoundingClientRect(), h = base.offsetWidth / 2; ox = Math.min(r.right - h, Math.max(r.left + h, e.clientX)); oy = Math.min(r.bottom - h, Math.max(r.top + h, e.clientY)); base.style.cssText = `left:${ox - r.left - h}px;top:${oy - r.top - h}px;bottom:auto`; zone.classList.add('held'); });
  zone.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const R = base.offsetWidth * .42; let x = (e.clientX - ox) / R, y = (e.clientY - oy) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * R}px,${y * R}px)`; const dead = v => Math.abs(v) < .14 ? 0 : (v - Math.sign(v) * .14) / .86; out.mx = dead(x); out.my = -dead(y); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, end);
}

/* Controllers with the standard layout (Xbox, PlayStation and most others) */
export function controller() {
  const was = [], G = { on: false, mx: 0, my: 0, lx: 0, ly: 0, gas: 0, brake: 0, down: () => false, hit: () => false };
  G.poll = () => {
    let p = null; try { p = [...(navigator.getGamepads?.() || [])].find(q => q && q.connected && q.mapping === 'standard' && q.buttons.length > 15); } catch { /* controllers are not allowed here */ }
    if (!p) { G.on = false; G.mx = G.my = G.lx = G.ly = G.gas = G.brake = 0; return; }
    const d = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84, b = p.buttons.map(q => q.pressed || q.value > .5), old = was.slice(); b.forEach((v, i) => was[i] = v); G.on = true; G.mx = d(p.axes[0]); G.my = -d(p.axes[1]); G.lx = d(p.axes[2]); G.ly = d(p.axes[3]); G.brake = p.buttons[6].value; G.gas = p.buttons[7].value; G.down = i => b[i]; G.hit = i => b[i] && !old[i];
    if (b.some(Boolean) || G.mx || G.my || G.lx || G.ly) mode(false, true);
  };
  return G;
}
// Halves big textures on phones, where memory is tight
export function fit(img, max) { if (!lite || Math.max(img.width, img.height) <= max) return img; const k = max / Math.max(img.width, img.height), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c; }

/* The part of the page you can really see. Phones, apps and browser bars can hide some of a page, most of all in landscape,
   so everything is laid out inside this box and laid out again whenever it changes. */
export const box = { x: 0, y: 0, w: innerWidth, h: innerHeight };
export function stage(el, changed) {
  let seen = null, playing = false; const small = () => Math.min(screen.width, screen.height) < 900 && ui.touch;
  const measure = () => {
    const v = window.visualViewport, z = v && Math.abs(v.scale - 1) < .02; let x = 0, y = 0, w = innerWidth, h = innerHeight; if (z) { w = Math.min(w, Math.round(v.width)); h = Math.min(h, Math.round(v.height)); x = Math.max(0, v.offsetLeft); y = Math.max(0, v.offsetTop); }
    if (seen && playing && small() && seen.width > w * .5 && seen.height > h * .4 && (seen.width < w - 2 || seen.height < h - 2)) { x = Math.max(x, seen.left); y = Math.max(y, seen.top); w = Math.min(w, seen.width); h = Math.min(h, seen.height); }
    x = Math.round(x); y = Math.round(y); w = Math.max(200, Math.round(w)); h = Math.max(160, Math.round(h)); const same = x === box.x && y === box.y && w === box.w && h === box.h; Object.assign(box, { x, y, w, h }); if (same && measure.done) return; measure.done = true;
    el.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;--m:${Math.min(w, h) / 100}px;--w:${w / 100}px;--h:${h / 100}px`; const c = document.body.classList; c.toggle('land', w > h); c.toggle('short', h < 480); c.toggle('tiny', h < 330); c.toggle('narrow', w <= 430); c.toggle('mid', w < 1180); changed();
  };
  let io = null; const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;inset:0;pointer-events:none;visibility:hidden'; document.body.append(probe);
  const watch = () => { io?.disconnect(); try { io = new IntersectionObserver(l => { const e = l.at(-1), q = e.intersectionRect; seen = e.isIntersecting ? { left: q.left, top: q.top, width: q.width, height: q.height } : null; measure(); }, { threshold: Array.from({ length: 101 }, (_, i) => i / 100) }); io.observe(probe); } catch { /* older browser: the window size is used */ } };
  const again = () => { measure(); for (const t of [80, 300, 700, 1400]) setTimeout(() => { scrollTo(0, 0); measure(); watch(); }, t); };
  for (const n of ['resize', 'orientationchange', 'pageshow']) addEventListener(n, again); document.addEventListener('fullscreenchange', again); window.visualViewport?.addEventListener('resize', again); screen.orientation?.addEventListener?.('change', again); if (window.ResizeObserver) new ResizeObserver(measure).observe(document.documentElement); setInterval(measure, 1000); measure(); watch();
  return { play() { playing = true; again(); }, small };
}
