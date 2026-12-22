// The counter: what the gun shops, burger bars and clothes shops sell.
import { GUNS, byId } from './weapons.js';
import { ui } from './device.js';
const $ = id => document.getElementById(id), body = document.body.classList;

export const PRICE = { revolver: [150, 24, 25], smg: [300, 96, 40], shotgun: [350, 24, 35], rifle: [600, 90, 60], sniper: [800, 15, 60], rocket: [1500, 3, 150] }; // the gun, rounds in a box, the box
const FOOD = [['fries', 'Fries', 'A bit of health', 5, 20], ['burger', 'Burger', 'Half your health', 10, 50], ['combo', 'Big combo', 'All your health', 20, 100], ['shake', 'Energy shake', 'Run faster for one minute', 25, 0]];
const WEAR = {
  shirt: ['Shirt', 20, [['Red', 0xe2452f], ['White', 0xf4f2ec], ['Black', 0x1c1d21], ['Navy', 0x1d2f5c], ['Blue', 0x2f74d0], ['Teal', 0x1f8f8c], ['Green', 0x2f7d4f], ['Yellow', 0xf0bd2c], ['Orange', 0xe8751c], ['Pink', 0xe57aa4], ['Purple', 0x7a45a8], ['Grey', 0x8d949a]]],
  pants: ['Trousers', 15, [['Jeans', 0x2f4256], ['Light jeans', 0x6f8fae], ['Black', 0x17181c], ['Grey', 0x5b6066], ['Beige', 0xc2a878], ['Brown', 0x5a4030], ['Olive', 0x56602f], ['White', 0xe6e3da]]],
  hair: ['Hair', 10, [['Brown', 0x3a2417], ['Black', 0x14110f], ['Blond', 0xc99a4a], ['Red', 0x9a3f1c], ['Grey', 0xa9a6a1], ['Blue', 0x2f5fd0], ['Pink', 0xe0609a], ['Green', 0x3f9a55]]],
};
export const OUTFIT = { hair: 0x3a2417, shirt: 0xe2452f, pants: 0x2f4256 };
export const TITLE = { guns: 'Ammo Depot', burger: 'Burger Stop', clothes: 'Fresh Threads' };

export function makeStore({ garage, arms, player, sound, hud, panels, wear, eat }) {
  let type = null; const S = {}; const cash = () => garage.cash, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const pay = (n, done) => { if (cash() < n) { sound.click(500); $('smsg').textContent = `You need $${n - cash()} more`; return; } garage.pay(n); done(); sound.coin(true); garage.save(); hud(); draw(); };
  const buy = (text, price, fn) => { const b = el('button', 'buyit' + (cash() < price ? ' poor' : ''), price ? `${text} $${price}` : text); b.onclick = () => pay(price, fn); return b; };
  function draw() {
    const at = [...$('sitems').querySelectorAll('button')].indexOf(document.activeElement), top = $('sitems').scrollTop; $('stitle').textContent = TITLE[type]; $('scash').textContent = '$' + cash().toLocaleString('en-US'); $('sitems').className = type; $('sitems').replaceChildren(...(type === 'guns' ? guns() : type === 'burger' ? food() : clothes())); $('sitems').scrollTop = top; if (at >= 0) $('sitems').querySelectorAll('button')[at]?.focus({ preventScroll: true });
  }
  function guns() { return GUNS.filter(g => PRICE[g.id]).map(g => {
    const [p, n, a] = PRICE[g.id], o = arms.own[g.id], r = el('div', 'item'), i = el('i'), t = el('div'), k = byId[g.id].i; i.style.cssText = `--x:${k % 4};--y:${k >> 2}`; t.append(el('b', '', g.name), el('small', '', o ? `You have ${o.mag + o.left} rounds` : `Comes with ${g.mag + g.more} rounds`));
    r.append(i, t, o ? buy(`+${n} rounds`, a, () => { o.left += n; $('smsg').textContent = `${n} rounds for the ${g.name}`; }) : buy('Buy', p, () => { arms.own[g.id] = { mag: g.mag, left: g.more }; $('smsg').textContent = `The ${g.name} is yours. You keep it for good`; S.bought = g.id; })); return r; }); }
  function food() { return FOOD.map(([id, name, what, p, hp]) => { const r = el('div', 'item'), t = el('div'); t.append(el('b', '', name), el('small', '', what)); r.append(t, buy('Buy', p, () => { eat(hp, id === 'shake'); $('smsg').textContent = id === 'shake' ? 'You feel fast!' : `Yum! Health ${Math.round(player.hp)} of 100`; })); return r; }); }
  function clothes() { return Object.entries(WEAR).map(([k, [name, p, list]]) => { const r = el('div', 'wear'), w = el('div', 'dots'); r.append(el('b', '', `${name}, $${p} each`), w); for (const [n, hex] of list) { const on = garage.outfit[k] === hex, b = el('button', on ? 'hot' : ''); b.setAttribute('aria-label', `${n} ${name.toLowerCase()}${on ? ', you are wearing it' : ''}`); b.title = n; b.style.setProperty('--c', '#' + hex.toString(16).padStart(6, '0')); b.onclick = () => { if (garage.outfit[k] === hex) return; pay(p, () => { garage.outfit[k] = hex; wear(); $('smsg').textContent = `${n} looks good on you`; }); }; w.append(b); } return r; }); }
  $('stclose').onclick = () => panels.close();
  return Object.assign(S, {
    open(t) { type = t; S.bought = null; $('smsg').textContent = ''; panels.show('storing'); draw(); $('sitems').scrollTop = 0; (ui.pad ? $('sitems').querySelector('button') : $('stclose')).focus({ preventScroll: true }); },
    pad(gp) { const B = [...$('store').querySelectorAll('button')], i = B.indexOf(document.activeElement), d = (gp.hit(13) || gp.hit(15) ? 1 : 0) - (gp.hit(12) || gp.hit(14) ? 1 : 0); if (d) { const b = B[(i + d + B.length) % B.length]; b.focus(); b.scrollIntoView({ block: 'nearest' }); } if (gp.hit(0) && i >= 0) B[i].click(); if (gp.hit(1)) panels.close(); },
  });
}
