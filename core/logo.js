// Blora logo mark: a block world. A 2x2x2 orange block (the world) with a mint ring around it,
// like a little planet, and a small cube moon riding the ring. Returns an SVG string.
export function mark({ size = 200, top = '#FFA35C', left = '#FF6A2B', right = '#C9461A', seam = '#9A3612', ring = '#3FE0C5', ringBack = '#1B8F7E' } = {}) {
  const s = 46, c = Math.cos(Math.PI / 6), n = Math.sin(Math.PI / 6);
  const P = (x, y, z) => [(x - z) * c * s, (x + z) * n * s - y * s];
  const poly = (pts, fill, extra = '') => `<polygon points="${pts.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ')}" fill="${fill}" ${extra}/>`;
  const cube = (x, y, z, k, T, L, R, line) => {
    const v = (a, b, d) => P(x + a * k, y + b * k, z + d * k), st = line ? `stroke="${line}" stroke-width="2.2" stroke-linejoin="round"` : '';
    return poly([v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1)], T, st) +
           poly([v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)], L, st) +
           poly([v(1, 0, 0), v(1, 0, 1), v(1, 1, 1), v(1, 1, 0)], R, st);
  };
  // the world: 8 cubes with thin seams so it reads as blocks
  const cells = [];
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) cells.push([x, y, z]);
  cells.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  let body = '';
  for (const [x, y, z] of cells) body += cube(x, y, z, 1, top, left, right, seam);
  // a bright corner on the top so it shines a little
  const [hx, hy] = P(0.5, 2, 0.5);
  const shine = `<ellipse cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" rx="13" ry="7" fill="#FFD3A8" opacity=".55"/>`;
  // the ring: back half behind the block, front half over it
  const R = 'rotate(-16)', rx = 122, ry = 33, w = 10;
  const ringBackSvg = `<g transform="${R}"><ellipse cx="0" cy="6" rx="${rx}" ry="${ry}" fill="none" stroke="${ringBack}" stroke-width="${w}"/></g>`;
  const ringFront = `<g transform="${R}"><clipPath id="bl-front"><rect x="-200" y="6" width="400" height="200"/></clipPath>
    <ellipse cx="0" cy="6" rx="${rx}" ry="${ry}" fill="none" stroke="${ring}" stroke-width="${w}" clip-path="url(#bl-front)"/></g>`;
  // the moon: a small mint cube on the front of the ring (right side)
  const a = 0.5, mx = rx * Math.cos(a), my = 6 + ry * Math.sin(a), r = -16 * Math.PI / 180;
  const ox = mx * Math.cos(r) - my * Math.sin(r), oy = mx * Math.sin(r) + my * Math.cos(r);
  const k = 0.5, [cx0, cy0] = P(k / 2, k / 2, k / 2);
  const moon = `<g transform="translate(${(ox - cx0).toFixed(1)} ${(oy - cy0).toFixed(1)})">${cube(0, 0, 0, k, '#9FF3E4', ring, '#1B8F7E', '#14705F')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-136 -128 272 272">${ringBackSvg}${body}${shine}${ringFront}${moon}</svg>`;
}
