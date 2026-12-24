// Settings, credits, and the tutorial that shows the controls of the device you are playing on.
import { badge } from './icons.js';
import { CREDITS } from './weapons.js';
import { ui } from './device.js';
const $ = id => document.getElementById(id), body = document.body.classList;
const seen = v => { try { if (v) localStorage.setItem('smart-tutorial', '1'); return !!localStorage.getItem('smart-tutorial'); } catch { return true; } };

/* Each page: a title, then [what to press, what it does]. Three versions of every page, one per kind of device. */
const PAGES = [
  { t: 'Drive', keys: [['W A S D', 'Drive and steer. Arrow keys work too'], ['E', 'Handbrake, for drifting'], ['Caps Lock', 'Slow motion on or off'], ['Space', 'Slow motion while you hold it'], ['R', 'Back to the road if you get stuck']],
    track: [['W A S D', 'Drive and steer. Arrow keys work too'], ['Two fingers', 'Slide them to look around'], ['E', 'Handbrake, for drifting'], ['Z', 'Slow motion on or off'], ['Space', 'Slow motion while you hold it'], ['R', 'Back to the road if you get stuck']],
    touch: [['Left thumb', 'Put it anywhere in the bottom left corner, then slide to steer'], ['Gas', 'Go'], ['Brake', 'Slow down, then reverse'], ['Drift', 'Handbrake'], ['Slow', 'Slow motion while you hold it']],
    pad: [['Left stick', 'Steer'], ['RT', 'Go'], ['LT', 'Brake, then reverse'], ['A', 'Handbrake, for drifting'], ['B', 'Slow motion on or off']] },
  { t: 'Get out and walk', keys: [['F', 'Get out, get in, or steal any car you stand next to'], ['W A S D', 'Run'], ['Space', 'Jump'], ['Shift', 'Shift lock: the mouse turns you'], ['M', 'Map. Tap a place on it for directions']],
    track: [['F', 'Get out, get in, or steal any car you stand next to'], ['W A S D', 'Run'], ['Arrow keys', 'Look around. Sliding two fingers works too'], ['Space', 'Jump'], ['Shift', 'Shift lock: one finger turns you'], ['M', 'Map. Tap a place on it for directions']],
    touch: [['Get out', 'Top of the screen. Stand by any car to get in or steal it'], ['Left thumb', 'Run'], ['Drag the screen', 'Look around'], ['Jump', 'Jump'], ['Small map', 'Tap it, then tap a place for directions']],
    pad: [['Y', 'Get out, get in, or steal any car you stand next to'], ['Left stick', 'Run'], ['Right stick', 'Look around'], ['A', 'Jump'], ['Push right stick', 'Map and directions'], ['Menu', 'More options']] },
  { t: 'Weapons', keys: [['Tab', 'Hold it, move the mouse to a weapon, let go'], ['Left click', 'Punch or shoot'], ['Right click', 'Hold to aim'], ['R', 'Reload']],
    track: [['X', 'Punch or shoot. Clicking works too'], ['Q', 'Tap to aim, tap again to stop. A two-finger click works too'], ['Tab', 'Hold it, slide to a weapon, let go'], ['1 to 8', 'Pick a weapon right away'], ['R', 'Reload']],
    touch: [['Guns', 'Pick a weapon'], ['Fire', 'Punch or shoot. Slide on it to aim'], ['Aim', 'Look down the sights, tap again to stop'], ['Load', 'Reload']],
    pad: [['LB / RB', 'Change weapon'], ['RT', 'Punch or shoot'], ['LT', 'Hold to aim'], ['X', 'Reload']], note: 'You start with a Glock. Buy more guns and ammunition at Ammo Depot, marked with a gun on the map. You keep them for good.' },
  { t: 'Shoot from the car', keys: [['Mouse', 'Point at what you want to hit'], ['Left click', 'Shoot'], ['Tab', 'Change gun'], ['Right drag', 'Look around']],
    track: [['X', 'Shoot. It aims at the nearest target in view'], ['Two fingers', 'Slide them to pick another target'], ['Click', 'Shoot where you point'], ['Tab', 'Change gun']],
    touch: [['Shoot', 'Hold it. It aims at the nearest target in view'], ['Drag the screen', 'Look another way to pick another target'], ['Guns', 'Change gun']],
    pad: [['RB', 'Shoot. It aims at the nearest target in view'], ['Right stick', 'Look another way to pick another target'], ['LB', 'Change gun']], note: 'Only small guns fit: the Glock, the Python revolver and the MP5.' },
  { t: 'Money, cars and police', keys: [['E', 'Buy a toy car, or open your garage'], ['G', 'Your toy cars. Throw one outside to drive it']],
    touch: [['Green button', 'Buy, get in, or open your garage'], ['Toys', 'Your toy cars. Throw one outside to drive it']],
    pad: [['Y', 'Buy a toy car, or open your garage'], ['D-pad up', 'Your toy cars. Throw one outside to drive it']],
    more: [[['toy', 'garage'], 'Toy car shop, and your garage'], [['market'], 'Supermarkets. Aim a gun at the clerk to rob one'], [['guns', 'burger'], 'Guns, and burgers for health'], [['hair', 'clothes'], 'Change your hair, clothes, and man or woman'], ['Stars', 'Police cars drive all over the city. Hide until they give up. After five minutes they stop']] },
  { t: 'Play with friends', keys: [['Enter', 'Open the chat. Enter again sends your message'], ['Esc', 'Close the chat']], touch: [['Chat', 'Under the names of your friends. Tap it to write']], pad: [['Chat', 'Click or tap it. You need a keyboard to write']],
    more: [['Start screen', 'Tap Play with friends to create a room'], ['Code', 'Give it to your friends so they can join']] },
];
const KINDS = { keys: 'Keyboard and mouse', track: 'Trackpad', touch: 'Touch screen', pad: 'Controller' };
const kindNow = () => ui.pad ? 'pad' : ui.touch ? 'touch' : ui.track ? 'track' : 'keys';
const deviceName = () => ui.pad ? 'a controller' : ui.touch ? Math.min(screen.width, screen.height) < 600 ? 'a phone' : 'a tablet' : ui.track ? 'a computer with a trackpad' : 'a computer';

export function makePanels({ start, playing, onClose }) {
  let page = 0, kind = 'keys', chosen = false, back = null; const S = { open: null, show: id => show(id) };
  $('credits').innerHTML = CREDITS.map(([gun, model, by, lic, url]) => `<li><b>${gun}</b><span><a href="${url}" target="_blank" rel="noopener noreferrer">${model}</a> by ${by}</span><small>${lic}</small></li>`).join('');
  const show = id => { body.remove('menuing', 'setting', 'teaching', 'storing'); S.open = id; if (id) body.add(id); $('menu').setAttribute('aria-expanded', 'false'); };
  function draw() {
    if (!chosen) kind = kindNow(); const p = PAGES[page], last = page === PAGES.length - 1, rows = p[kind] || p.keys, typed = kind === 'keys' || kind === 'track'; $('tdev').textContent = chosen ? 'Showing the controls for:' : `You are ${ui.pad ? 'using' : 'on'} ${deviceName()}, so these are your controls:`;
    for (const b of $('tkind').children) { b.classList.toggle('hot', b.dataset.k === kind); b.setAttribute('aria-pressed', b.dataset.k === kind); }
    $('ttitle').textContent = p.t; $('tcount').textContent = `${page + 1} of ${PAGES.length}`; $('trows').className = typed ? 'keys' : kind; $('trows').innerHTML = [...rows, ...(p.more || [])].map(([k, d], i) => `<dt class="${i >= rows.length ? 'plain' : ''}">${Array.isArray(k) ? k.map(badge).join('') : typed && / [A-Z] /.test(k) ? k.split(' ').map(q => `<kbd>${q}</kbd>`).join('') : `<kbd>${k}</kbd>`}</dt><dd>${d}</dd>`).join(''); $('tnote').textContent = p.note || '';
    $('tprev').hidden = !page; $('tnext').textContent = !last ? 'Next' : playing() || back ? 'Done' : 'Drive'; $('tskip').hidden = last; $('tbody').scrollTop = 0;
  }
  $('tkind').innerHTML = Object.entries(KINDS).map(([k, n]) => `<button data-k2="${k}">${n}</button>`).join(''); for (const b of $('tkind').children) { b.dataset.k = b.dataset.k2; b.onclick = () => { kind = b.dataset.k; chosen = true; draw(); }; }
  Object.assign(S, {
    tutorial(from) { page = 0; chosen = false; back = from || null; show('teaching'); draw(); $('tnext').focus({ preventScroll: true }); },
    settings() { show('setting'); $('sclose').focus({ preventScroll: true }); },
    close() { const was = S.open; if (!was) return; S.leaving?.(was); if (was === 'teaching') seen(true); show(null); if (was === 'teaching' && back) { back = null; S.settings(); return; } back = null; onClose?.(); },
    next() { if (page < PAGES.length - 1) { page++; draw(); return; } const go = !playing() && !back; S.close(); if (go) start(); },
    prev() { if (page) { page--; draw(); } },
    // true when the key belonged to an open panel
    key(e) { if (!S.open) return false; if (e.code === 'Escape') S.close(); else if (S.open === 'teaching' && e.code === 'ArrowRight') S.next(); else if (S.open === 'teaching' && e.code === 'ArrowLeft') S.prev(); return true; },
    pad(gp, dt) { if (S.open === 'teaching') { if (gp.hit(0) || gp.hit(15)) S.next(); else if (gp.hit(14) || gp.hit(4)) S.prev(); else if (gp.hit(1)) S.close(); } else { if (gp.hit(1) || gp.hit(0) || gp.hit(9)) S.close(); else if (gp.hit(3)) S.tutorial('settings'); $('setbox').scrollTop += (gp.ly - gp.my) * dt * 700; } },
    first() { if (!seen()) S.tutorial(); },
  });
  ui.change = () => { if (S.open === 'teaching') draw(); };
  $('tnext').onclick = () => S.next(); $('tprev').onclick = () => S.prev(); $('tskip').onclick = () => S.close(); $('sclose').onclick = () => S.close(); $('how').onclick = () => S.tutorial('settings'); $('settings').onclick = $('settings2').onclick = () => S.settings(); $('how2').onclick = () => S.tutorial();
  return S;
}
