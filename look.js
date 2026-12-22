// The player's looks: every choice there is, what it costs, and which Blender pieces it uses.
export const SKINS = [['Light', 0xf2c9a8], ['Warm', 0xe3ab82], ['Tan', 0xc98d62], ['Brown', 0x9c6844], ['Dark brown', 0x70482f], ['Deep', 0x4a2e1f]];
export const STYLES = [['short', 'Short'], ['crop', 'Buzz cut'], ['swept', 'Swept back'], ['spiky', 'Spiky'], ['curly', 'Curly'], ['afro', 'Afro'], ['mohawk', 'Mohawk'], ['bob', 'Bob'], ['long', 'Long'], ['pony', 'Ponytail'], ['bun', 'Bun'], ['bald', 'Bald']];
export const TOPS = [['tee', 'T-shirt'], ['shirt', 'Shirt'], ['hoodie', 'Hoodie'], ['dress', 'Dress']], LEGS = [['jeans', 'Jeans'], ['chinos', 'Chinos'], ['shorts', 'Shorts']];
const CLOTH = [['Red', 0xe2452f], ['White', 0xf4f2ec], ['Black', 0x1c1d21], ['Navy', 0x1d2f5c], ['Blue', 0x2f74d0], ['Teal', 0x1f8f8c], ['Green', 0x2f7d4f], ['Yellow', 0xf0bd2c], ['Orange', 0xe8751c], ['Pink', 0xe57aa4], ['Purple', 0x7a45a8], ['Grey', 0x8d949a]];
// field: [title, price, choices, is it a colour]
export const CHOICES = {
  style: ['Hairstyle', 25, STYLES], hair: ['Hair colour', 10, [['Brown', 0x3a2417], ['Black', 0x14110f], ['Blond', 0xc99a4a], ['Red', 0x9a3f1c], ['Grey', 0xa9a6a1], ['Blue', 0x2f5fd0], ['Pink', 0xe0609a], ['Green', 0x3f9a55]], true], beard: ['Beard', 10, [[0, 'No beard'], [1, 'Beard']]],
  top: ['Top', 30, TOPS], shirt: ['Top colour', 20, CLOTH, true], legs: ['Bottoms', 25, LEGS], pants: ['Bottoms colour', 15, [['Denim', 0x2f4256], ['Light denim', 0x6f8fae], ['Black', 0x17181c], ['Grey', 0x5b6066], ['Beige', 0xc2a878], ['Brown', 0x5a4030], ['Olive', 0x56602f], ['White', 0xe6e3da]], true], shades: ['Sunglasses', 15, [[0, 'None'], [1, 'Sunglasses']]],
};
export const OUTFIT = { g: 'm', skin: 0xe3ab82, style: 'swept', hair: 0x3a2417, beard: 0, shades: 1, top: 'tee', shirt: 0xe2452f, legs: 'jeans', pants: 0x2f4256 };
const colour = v => Number.isInteger(v) && v >= 0 && v <= 0xffffff, among = (L, v) => L.some(e => e[0] === v);
// Anything can arrive from a save or from another player, so unknown values fall back to the standard ones
export function tidy(o, base = OUTFIT) {
  const r = { ...base }; if (!o || typeof o !== 'object') return r; if (o.g === 'm' || o.g === 'f') r.g = o.g; for (const k of ['skin', 'hair', 'shirt', 'pants']) if (colour(o[k])) r[k] = o[k];
  if (among(STYLES, o.style)) r.style = o.style; if (among(TOPS, o.top)) r.top = o.top; if (among(LEGS, o.legs)) r.legs = o.legs; for (const k of ['beard', 'shades']) if (o[k] === 0 || o[k] === 1) r[k] = o[k];
  if (r.g === 'm') { if (r.top === 'dress') r.top = 'tee'; } else r.beard = 0; return r;
}
export const allows = (o, k, v) => k === 'beard' ? o.g === 'm' : k === 'legs' || k === 'pants' ? o.top !== 'dress' : k === 'top' ? v !== 'dress' || o.g === 'f' : k === 'hair' ? o.style !== 'bald' || o.beard : true;
export const pieces = o => [o.g + '_head', o.g + '_' + o.top, o.g + '_' + (o.top === 'dress' ? 'bare' : o.legs), ...(o.style === 'bald' ? [] : [o.g + '_' + o.style]), ...(o.beard && o.g === 'm' ? ['m_beard'] : []), ...(o.shades ? [o.g + '_shades'] : [])];
export const paint = (pal, o) => { pal[0].setHex(o.skin); pal[1].setHex(o.hair); pal[2].setHex(o.shirt); pal[3].setHex(o.pants); return pal; };
// Short form for the other players in a room
export const packLook = o => [o.hair, o.shirt, o.pants, o.skin, o.g, o.style, o.top, o.legs, o.beard, o.shades];
export const unpackLook = a => tidy(Array.isArray(a) ? { hair: a[0], shirt: a[1], pants: a[2], skin: a[3], g: a[4], style: a[5], top: a[6], legs: a[7], beard: a[8], shades: a[9] } : null);
