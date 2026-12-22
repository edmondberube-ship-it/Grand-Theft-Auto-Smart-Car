// The counter: what the gun shops, burger bars and clothes shops sell.
import { GUNS, byId } from './weapons.js';
import { ui } from './device.js';
import { CHOICES, SKINS, tidy, allows, OUTFIT } from './look.js';
const $ = id => document.getElementById(id), body = document.body.classList;

export const PRICE = { revolver: [150, 24, 25], smg: [300, 96, 40], shotgun: [350, 24, 35], rifle: [600, 90, 60], sniper: [800, 15, 60], rocket: [1500, 3, 150] }; // the gun, rounds in a box, the box
const FOOD = [['fries', 'Fries', 'A bit of health', 5, 20], ['burger', 'Burger', 'Half your health', 10, 50], ['combo', 'Big combo', 'All your health', 20, 100], ['shake', 'Energy shake', 'Run faster for one minute', 25, 0]];
export const TITLE = { guns: 'Ammo Depot', burger: 'Burger Stop', clothes: 'Fresh Threads', hair: 'Sharp Cuts', me: 'Your character' };
const SHELF = { hair: ['style', 'hair', 'beard'], clothes: ['top', 'shirt', 'legs', 'pants', 'shades'], me: [] };

export function makeStore({ garage, arms, player, sound, hud, panels, wear, eat, mirror }) {
  let type = null; const S = {}; const cash = () => garage.cash, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const pay = (n, done) => { if (cash() < n) { sound.click(500); $('smsg').textContent = `You need $${n - cash()} more`; return; } garage.pay(n); done(); sound.coin(true); garage.save(); hud(); draw(); };
  const buy = (text, price, fn) => { const b = el('button', 'buyit' + (cash() < price ? ' poor' : ''), price ? `${text} $${price}` : text); b.onclick = () => pay(price, fn); return b; };
  function draw() {
    const at = [...$('sitems').querySelectorAll('button')].indexOf(document.activeElement), top = $('sitems').scrollTop; $('stitle').textContent = TITLE[type]; $('scash').hidden = type === 'me'; $('scash').textContent = '$' + cash().toLocaleString('en-US'); $('sitems').className = type; $('sitems').replaceChildren(...(type === 'guns' ? guns() : type === 'burger' ? food() : looks())); $('sitems').scrollTop = top; if (at >= 0) $('sitems').querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }
  function guns() { return GUNS.filter(g => PRICE[g.id]).map(g => {
    const [p, n, a] = PRICE[g.id], o = arms.own[g.id], r = el('div', 'item'), i = el('i'), t = el('div'), k = byId[g.id].i; i.style.cssText = `--x:${k % 4};--y:${k >> 2}`; t.append(el('b', '', g.name), el('small', '', o ? `You have ${o.mag + o.left} rounds` : `Comes with ${g.mag + g.more} rounds`));
    r.append(i, t, o ? buy(`+${n} rounds`, a, () => { o.left += n; $('smsg').textContent = `${n} rounds for the ${g.name}`; }) : buy('Buy', p, () => { arms.own[g.id] = { mag: g.mag, left: g.more }; $('smsg').textContent = `The ${g.name} is yours. You keep it for good`; S.bought = g.id; })); return r; }); }
  function food() { return FOOD.map(([id, name, what, p, hp]) => { const r = el('div', 'item'), t = el('div'); t.append(el('b', '', name), el('small', '', what)); r.append(t, buy('Buy', p, () => { eat(hp, id === 'shake'); $('smsg').textContent = id === 'shake' ? 'You feel fast!' : `Yum! Health ${Math.round(player.hp)} of 100`; })); return r; }); }
  /* Your looks. Tapping something tries it on in the mirror; it is yours once you buy it, and stays in your wardrobe */
  let draft = null, face = false; const has = (k, v) => v === 0 || garage.wardrobe.has(k + ':' + v) || OUTFIT[k] === v || garage.outfit[k] === v, changed = () => SHELF[type].filter(k => draft[k] !== garage.outfit[k]), owe = k => has(k, draft[k]) ? 0 : CHOICES[k][1], show = () => mirror.set(draft, face);
  const row = (title, cls, list) => { const r = el('div', 'wear'), w = el('div', cls); w.append(...list); r.append(el('b', '', title), w); return r; };
  const dot = (name, hex, on, fn, note) => { const b = el('button', on ? 'hot' : ''); b.setAttribute('aria-label', name + (note || '')); b.setAttribute('aria-pressed', on); b.title = name; b.style.setProperty('--c', '#' + hex.toString(16).padStart(6, '0')); b.onclick = fn; return b; };
  const chip = (name, on, fn) => { const b = el('button', on ? 'hot' : '', name); b.setAttribute('aria-pressed', on); b.onclick = fn; return b; };
  function looks() {
    // man or woman and skin are free, so they are saved straight away
    const free = (k, v) => () => { sound.click(1800); garage.outfit = tidy({ ...garage.outfit, [k]: v }); draft = tidy({ ...draft, [k]: v }); wear(); garage.save(); show(); draw(); }, out = [row('You are', 'chips', [['m', 'Man'], ['f', 'Woman']].map(([v, n]) => chip(n, draft.g === v, free('g', v)))), row('Skin', 'dots', SKINS.map(([n, h]) => dot(n + ' skin', h, draft.skin === h, free('skin', h))))];
    for (const k of SHELF[type]) {
      if (!allows(draft, k)) continue; const [title, price, list, col] = CHOICES[k], pickIt = v => () => { sound.click(1800); draft = tidy({ ...draft, [k]: v }); face = type === 'hair' || k === 'shades'; show(); draw(); };
      out.push(row(`${title}, $${price}`, col ? 'dots' : 'chips', list.filter(e => allows(draft, k, e[0])).map(e => col ? dot(`${e[0]} ${title.toLowerCase()}`, e[1], draft[k] === e[1], pickIt(e[1]), has(k, e[1]) ? ', yours' : '') : chip(e[1], draft[k] === e[0], pickIt(e[0])))));
    }
    const n = changed(), sum = n.reduce((a, k) => a + owe(k), 0); $('sbar').hidden = !n.length; $('sbuy').textContent = !sum ? 'Wear it' : cash() >= sum ? `Buy for $${sum}` : `$${sum}: you need $${sum - cash()} more`; $('sbuy').disabled = cash() < sum; return out;
  }
  $('sbuy').onclick = () => { const n = changed(), sum = n.reduce((a, k) => a + owe(k), 0); if (!n.length || cash() < sum) return; pay(sum, () => { for (const k of n) garage.wardrobe.add(k + ':' + draft[k]); garage.outfit = { ...draft }; wear(); $('smsg').textContent = sum ? 'Looking good! It stays in your wardrobe' : 'Looking good!'; }); $('stclose').focus({ preventScroll: true }); };
  $('sundo').onclick = () => { draft = { ...garage.outfit }; show(); draw(); };
  panels.leaving = () => { mirror.close(); draft = null; };
  $('stclose').onclick = () => panels.close();
  return Object.assign(S, {
    open(t) { type = t; const mine = !!SHELF[t]; $('sbar').hidden = true; $('mirror').parentNode.hidden = !mine; $('store').classList.toggle('looks', mine); if (mine) { draft = { ...garage.outfit }; face = t === 'hair'; mirror.open(); show(); } S.bought = null; $('smsg').textContent = ''; panels.show('storing'); draw(); $('sitems').scrollTop = 0; (ui.pad ? $('sitems').querySelector('button') : $('stclose')).focus({ preventScroll: true }); },
    pad(gp) { if (SHELF[type]) mirror.turn(gp.lx * .06); const B = [...$('store').querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled), i = B.indexOf(document.activeElement), d = (gp.hit(13) || gp.hit(15) ? 1 : 0) - (gp.hit(12) || gp.hit(14) ? 1 : 0); if (d) { const b = B[(i + d + B.length) % B.length]; b.focus(); b.scrollIntoView({ block: 'nearest' }); } if (gp.hit(0) && i >= 0) B[i].click(); if (gp.hit(1)) panels.close(); },
  });
}
