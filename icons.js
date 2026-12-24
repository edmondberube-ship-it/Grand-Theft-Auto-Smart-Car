// The little pictures for the shops: on the map, in the corner map and in How to play. Each is drawn in a 24 by 24 box.
export const ICONS = {
  toy: ['#d8432e', 'M2 16v-4.3l3-1 2.7-4.6h7.8l3.6 4.6 2.9 1V16h-1.6a2.7 2.7 0 0 0-5.3 0H9.1a2.7 2.7 0 0 0-5.3 0zM8.7 7.7 6.9 10.8h4.3V7.7zM12.7 7.7v3.1h4.3l-2.4-3.1zM8.4 16.6a2 2 0 1 0-4 0 2 2 0 0 0 4 0zM19.7 16.6a2 2 0 1 0-4 0 2 2 0 0 0 4 0z'],
  garage: ['#ee7a14', 'M21.3 7.2a5.6 5.6 0 0 1-7.5 5.9l-6.9 7a2.2 2.2 0 0 1-3.1-3.1l7-6.9a5.6 5.6 0 0 1 6.9-7.4l-3.3 3.3.5 2.9 2.9.5z'],
  market: ['#238a48', 'M1.5 3.2h3.7l.9 3h16.2l-2.7 8.6H8.6l.4 1.5h10.3v1.9H7.5L3.8 5.1H1.5zM11 20.3a1.7 1.7 0 1 0-3.4 0 1.7 1.7 0 0 0 3.4 0zM19.2 20.3a1.7 1.7 0 1 0-3.4 0 1.7 1.7 0 0 0 3.4 0z'],
  guns: ['#59662b', 'M2 5.6h19.8v4.9h-8.2l-1 2.9c-.3.8-.9 1.2-1.7 1.2H8.8L7.6 20H2.4l2.2-9.5H2zM9.7 10.7l-.5 2.1h1.2c.3 0 .5-.1.6-.4l.6-1.7z'],
  burger: ['#b8860b', 'M2.8 10.6c0-4 4-6.4 9.2-6.4s9.2 2.4 9.2 6.4zM2 12.2h20v3H2zM2.8 16.8h18.4v.7c0 1.5-1.1 2.6-2.6 2.6H5.4c-1.5 0-2.6-1.1-2.6-2.6z'],
  police: ['#17327a', 'M12 1.800 20.500 4.600v6.600c0 5.300-3.500 9.200-8.500 11.200-5-2-8.500-5.900-8.500-11.200V4.600zM12 6.600l-1.500 3.200-3.500.4 2.600 2.400-.7 3.500 3.100-1.700 3.100 1.700-.7-3.500 2.600-2.400-3.500-.4z'],
  hair: ['#147072', 'M5.6 14.2a3.7 3.7 0 1 0 3.5 4.9c.3-.9.2-1.8-.1-2.6l2.4-2.5 7.5 7.3h3.3L13.7 11.6l8.5-8.8h-3.3l-7.5 7.3L9 7.6c.3-.8.4-1.7.1-2.6a3.7 3.7 0 1 0-3.5 4.9c.6 0 1.100-.1 1.600-.4l2.100 2.100-2.100 2.100c-.5-.3-1-.4-1.600-.5zM5.600 4.500a1.700 1.700 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400zM5.600 16.200a1.700 1.700 0 1 1 0 3.400 1.700 1.700 0 0 1 0-3.400z'],
  clothes: ['#c23a68', 'M8.2 3.4c.6 1.7 2 2.7 3.8 2.7s3.2-1 3.8-2.7l6.9 3.3-2.1 5.2-2.7-.9v9.8H6.1V11l-2.7.9-2.1-5.2z'],
};
const paths = {};
// White picture centred on the current origin, size across
export function drawIcon(g, type, size) { const p = paths[type] ??= new Path2D(ICONS[type][1]); g.save(); g.scale(size / 24, size / 24); g.translate(-12, -12); g.fillStyle = '#fff'; g.fill(p, 'evenodd'); g.restore(); }
export const badge = type => `<i class="shopicon" style="background:${ICONS[type][0]}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" fill-rule="evenodd" d="${ICONS[type][1]}"/></svg></i>`;
