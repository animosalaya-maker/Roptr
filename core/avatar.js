// Profile pictures: drawn here (no image files), each a symbol on a coloured tile.
// The rare ones (from «باس روبتر») have a gold frame and shine.
import { AVATARS } from './catalog.js';

const SHAPE = {
  cube: '<path d="M32 12l18 10v20L32 52 14 42V22z" fill="#fff" opacity=".95"/><path d="M32 32l18-10v20L32 52z" fill="#000" opacity=".22"/><path d="M32 32L14 22v20l18 10z" fill="#000" opacity=".1"/>',
  bolt: '<path d="M36 8L16 36h13l-4 20 22-30H34z" fill="#fff"/>',
  leaf: '<path d="M14 48C14 26 30 14 52 14c0 22-12 38-34 38z" fill="#fff"/><path d="M18 46L42 22" stroke="#000" stroke-opacity=".25" stroke-width="3" stroke-linecap="round"/>',
  shield: '<path d="M32 10l18 7v14c0 12-8 20-18 24-10-4-18-12-18-24V17z" fill="#fff"/><path d="M32 10v45c-10-4-18-12-18-24V17z" fill="#000" opacity=".12"/>',
  star: '<path d="M32 9l6.5 14.5 15.5 1.6-11.7 10.4 3.4 15.3L32 43l-13.7 7.8 3.4-15.3L10 25.1l15.5-1.6z" fill="#fff"/>',
  target: '<circle cx="32" cy="32" r="19" fill="none" stroke="#fff" stroke-width="6"/><circle cx="32" cy="32" r="7" fill="#fff"/>',
  wrench: '<path d="M44 12a10 10 0 0 0-11 13L13 45l6 6 20-20a10 10 0 0 0 13-11l-6 6-6-2-2-6z" fill="#fff"/>',
  paw: '<circle cx="21" cy="26" r="5" fill="#fff"/><circle cx="31" cy="19" r="5" fill="#fff"/><circle cx="42" cy="22" r="5" fill="#fff"/><circle cx="47" cy="32" r="4.5" fill="#fff"/><path d="M33 30c8 0 14 9 13 15-1 5-7 5-13 3-6 2-12 2-13-3-1-6 5-15 13-15z" fill="#fff"/>',
  crown: '<path d="M12 44l4-24 10 10 6-16 6 16 10-10 4 24z" fill="#fff"/><rect x="12" y="46" width="40" height="6" rx="2" fill="#fff"/><circle cx="32" cy="36" r="3" fill="#000" opacity=".25"/>',
  flame: '<path d="M32 8c3 10 16 16 16 30a16 16 0 0 1-32 0c0-8 5-12 7-18 3 5 4 8 7 8 1-8 0-12 2-20z" fill="#fff"/><path d="M32 30c2 5 8 7 8 13a8 8 0 0 1-16 0c0-5 5-7 8-13z" fill="#000" opacity=".22"/>',
  snow: '<g stroke="#fff" stroke-width="4.5" stroke-linecap="round"><path d="M32 10v44M13 21l38 22M13 43l38-22"/><path d="M26 13l6 5 6-5M26 51l6-5 6 5"/></g>',
  rocket: '<path d="M32 8c9 6 12 16 11 28H21C20 24 23 14 32 8z" fill="#fff"/><circle cx="32" cy="24" r="4.5" fill="#000" opacity=".3"/><path d="M21 30l-7 10 9-2zM43 30l7 10-9-2z" fill="#fff"/><path d="M26 40h12l-6 14z" fill="#fff" opacity=".7"/>',
  gem: '<path d="M20 14h24l10 12-22 28L10 26z" fill="#fff"/><path d="M10 26h44M24 14l-4 12 12 28 12-28-4-12" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/>',
  dragon: '<path d="M14 44c4-14 14-24 30-26l-4 6 10-2-6 8 6 2c-10 4-14 12-22 14l4 6c-8 0-14-2-18-8z" fill="#fff"/><circle cx="40" cy="26" r="2.6" fill="#000" opacity=".4"/>',
  planet: '<circle cx="32" cy="32" r="13" fill="#fff"/><ellipse cx="32" cy="34" rx="25" ry="7" fill="none" stroke="#fff" stroke-width="3.5" transform="rotate(-18 32 34)"/>',
};
export const avatarOf = id => AVATARS.find(a => a.id === id) || AVATARS[0];
export function avatarSVG(id, size = 40) {
  const a = avatarOf(id), g = 'g' + a.id;
  const frame = a.pass ? `<rect x="2" y="2" width="60" height="60" rx="14" fill="none" stroke="#FFC93C" stroke-width="4"/><path d="M8 14 L14 8" stroke="#fff" stroke-opacity=".7" stroke-width="3" stroke-linecap="round"/>` : '';
  return `<svg class="avatar" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a.bg}"/><stop offset="1" stop-color="${a.bg2 || a.bg}"/></linearGradient></defs>`
    + `<rect width="64" height="64" rx="15" fill="url(#${g})"/><g transform="translate(32 33) scale(.78) translate(-32 -32)">${SHAPE[a.shape] || SHAPE.cube}</g>${frame}</svg>`;
}
