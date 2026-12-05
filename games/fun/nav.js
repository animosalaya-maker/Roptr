// Finding a way on foot through a block world (for the computer players): a walk can step up one
// block, drop down up to three, and needs two free blocks for the body.
export function makeNav(world) {
  const { sx, sy, sz } = world;
  const stand = (x, y, z) => y > 0 && y < sy - 1 && !world.blocks(x, y, z) && !world.blocks(x, y + 1, z) && world.blocks(x, y - 1, z);
  const key = (x, y, z) => x + sx * (z + sz * y);
  // the floor a body at (x, y, z) stands on (searching a little up and down)
  const floorAt = (x, y, z) => { x = Math.floor(x); z = Math.floor(z); y = Math.floor(y + 0.2); for (const d of [0, 1, -1, 2, -2, -3]) if (stand(x, y + d, z)) return y + d; return -1; };
  function path(from, to, max = 6000) {
    const fx = Math.floor(from.x), fz = Math.floor(from.z), fy = floorAt(from.x, from.y, from.z);
    const tx = Math.floor(to.x), tz = Math.floor(to.z), ty = floorAt(to.x, to.y, to.z);
    if (fy < 0 || ty < 0) return null;
    const goal = key(tx, ty, tz), prev = new Map([[key(fx, fy, fz), -1]]), q = [[fx, fy, fz]];
    let best = null, bestD = 1e9;
    for (let h = 0; h < q.length && h < max; h++) {
      const [x, y, z] = q[h], k = key(x, y, z);
      const dd = Math.abs(x - tx) + Math.abs(z - tz) + Math.abs(y - ty) * 2; if (dd < bestD) { bestD = dd; best = k; }
      if (k === goal) break;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        for (const dy of [0, 1, -1, -2, -3]) {
          const ny = y + dy; if (!stand(nx, ny, nz)) continue;
          if (dy === 1 && world.blocks(x, y + 2, z)) continue;          // no room to jump up
          if (dy < 0 && (world.blocks(nx, y, nz) || world.blocks(nx, y + 1, nz))) continue;   // a wall in the way of the drop
          const nk = key(nx, ny, nz); if (!prev.has(nk)) { prev.set(nk, k); q.push([nx, ny, nz]); }
          break;
        }
      }
    }
    const out = []; let k = prev.has(goal) ? goal : best;
    while (k !== -1 && k !== undefined) { const y = Math.floor(k / (sx * sz)), r = k - y * sx * sz, z = Math.floor(r / sx), x = r - z * sx; out.push({ x: x + 0.5, y, z: z + 0.5 }); k = prev.get(k); }
    return out.reverse();
  }
  // move a unit along its path; returns true when it got there
  function follow(S, u, dt) {
    const p = u.path; if (!p || !p.length) { S.move(u, { x: 0, z: 0 }, false, dt); return true; }
    let w = p[0];
    while (p.length > 1 && Math.hypot(w.x - u.pos.x, w.z - u.pos.z) < 0.45 && Math.abs(w.y - u.pos.y) < 1.3) { p.shift(); w = p[0]; }
    const dx = w.x - u.pos.x, dz = w.z - u.pos.z, l = Math.hypot(dx, dz);
    if (p.length === 1 && l < 0.4) { p.shift(); S.move(u, { x: 0, z: 0 }, false, dt); return true; }
    const wish = l > 0.01 ? { x: dx / l, z: dz / l } : { x: 0, z: 0 };
    if (l > 0.05) u.yaw = Math.atan2(wish.x, wish.z);
    const jump = w.y > u.pos.y + 0.4 && l < 1.6 || (u.blocked && u.onGround);
    u.blocked = false; S.move(u, wish, jump, dt);
    // not getting anywhere: let the caller look for a new way
    u.navT = (u.navT || 0) + dt;
    if (u.navT > 1) { u.navT = 0; if (u.lastNav && u.lastNav.distanceTo(u.pos) < 0.5) u.path = null; u.lastNav = u.pos.clone(); }
    return false;
  }
  return { stand, floorAt, path, follow };
}
