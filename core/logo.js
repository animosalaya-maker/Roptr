// Roptır logo mark: an isometric block made of 2x2x2 cubes; one corner cube is knocked loose
// and flies off with two small chips ("everything breaks"). Returns an SVG string.
export function mark({ size = 200, top = '#FFA35C', left = '#FF6A2B', right = '#C9461A', inner = '#7A2A10', chip = '#3FE0C5' } = {}) {
  const s = 46, c = Math.cos(Math.PI / 6), n = Math.sin(Math.PI / 6);
  const P = (x, y, z) => [(x - z) * c * s, (x + z) * n * s - y * s];
  const poly = (pts, fill, extra = '') => `<polygon points="${pts.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ')}" fill="${fill}" ${extra}/>`;
  const cube = (x, y, z, k = 1, cols = {}) => {
    const T = cols.top || top, L = cols.left || left, R = cols.right || right;
    const v = (a, b, d) => P(x + a * k, y + b * k, z + d * k);
    return poly([v(0, 1, 0), v(1, 1, 0), v(1, 1, 1), v(0, 1, 1)], T) +      // top
           poly([v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)], L) +      // +z face (left on screen)
           poly([v(1, 0, 0), v(1, 0, 1), v(1, 1, 1), v(1, 1, 0)], R);       // +x face (right on screen)
  };
  // the block: all cubes except the top front corner (1,1,1)
  const cells = [];
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) if (!(x === 1 && y === 1 && z === 1)) cells.push([x, y, z]);
  cells.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  let body = '';
  for (const [x, y, z] of cells) {
    // faces that look into the hole are darker (the "inside" of the block)
    const cols = {};
    if (x === 0 && y === 1 && z === 1) cols.right = inner;
    if (x === 1 && y === 1 && z === 0) cols.left = inner;
    if (x === 1 && y === 0 && z === 1) cols.top = inner;
    body += cube(x, y, z, 1, cols);
  }
  // the loose cube, lifted and turned
  const [lx, ly] = P(1.75, 2.75, 1.05);
  const loose = `<g transform="translate(${lx.toFixed(1)} ${ly.toFixed(1)}) rotate(-14) translate(${(-lx).toFixed(1)} ${(-ly).toFixed(1)})">${cube(1.45, 2.45, 0.95, 0.74)}</g>`;
  const chips = cube(2.35, 2.05, 0.2, 0.28, { top: chip, left: '#22B9A2', right: '#178576' }) +
                cube(0.35, 2.75, 1.9, 0.2, { top: chip, left: '#22B9A2', right: '#178576' });
  // viewBox around the drawing
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-118 -138 236 236">${body}${loose}${chips}</svg>`;
}
