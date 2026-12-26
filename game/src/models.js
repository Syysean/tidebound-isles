// Tidebound Isles — procedural low-poly models: landmarks, props, boat and sky furniture.
// Every shape is built from flat-shaded triangles into a MeshBuilder; no textures or assets.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const { rgba, M4, TAU } = TIDE;
  const col = (hex, a = 1, mul = 1) => rgba(hex, a, mul);
  const C = {
    cream: col('#f4e8d2'), paper: col('#fff3dc'), coral: col('#e75d47'), red: col('#cf4938'),
    teal: col('#1c7280'), deepTeal: col('#134b59'), navy: col('#1d3652'), gold: col('#ffc857'),
    amber: col('#f59b3c'), wood: col('#9a6b45'), darkWood: col('#573b2c'), lightWood: col('#c18c5b'),
    stone: col('#a39886'), lightStone: col('#c8bca5'), darkStone: col('#6d6359'),
    grass: col('#5c9e52'), darkGrass: col('#3e7c4a'), lime: col('#8cbb5a'),
    leaf: col('#2f7a4a'), leafLight: col('#5da55a'), palm: col('#3f8f4e'), palmLight: col('#79b35a'),
    trunk: col('#7a5a3c'), sand: col('#e6c184'), rock: col('#82746a'), darkRock: col('#4b3f3e'),
    black: col('#241f24'), skin: col('#e6b184'), window: col('#ffd27a'), lamp: [1.0, 0.55, 0.18, 1],
  };

  // Generalised tapered limb between two points (trunks, masts, torii beams, rigging).
  function limb(mb, p0, p1, r0, r1, sides, color, opts = {}) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    let rx, ry, rz;
    if (Math.abs(uy) < 0.92) { rx = uz; ry = 0; rz = -ux; }
    else { rx = 1; ry = 0; rz = 0; }
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const vx = uy * rz - uz * ry, vy = uz * rx - ux * rz, vz = ux * ry - uy * rx;
    const e = opts.emissive || 0;
    const ring = (p, r, i) => {
      const a = (i / sides) * TAU;
      const c = Math.cos(a) * r, s = Math.sin(a) * r;
      return [p[0] + rx * c + vx * s, p[1] + ry * c + vy * s, p[2] + rz * c + vz * s];
    };
    for (let i = 0; i < sides; i++) {
      mb.quad(ring(p0, r0, i), ring(p0, r0, i + 1), ring(p1, r1, i + 1), ring(p1, r1, i), color, e);
    }
    if (opts.capTop && r1 > 0.01) {
      for (let i = 1; i < sides - 1; i++) mb.tri(p1, ring(p1, r1, i), ring(p1, r1, i + 1), opts.topColor || color, e);
    }
    if (opts.capBottom && r0 > 0.01) {
      for (let i = 1; i < sides - 1; i++) mb.tri(p0, ring(p0, r0, i + 1), ring(p0, r0, i), color, e);
    }
  }

  // A local coordinate frame for assembling angled structures.
  function frame(origin, yaw = 0, roll = 0, pitch = 0) {
    const m = M4.model(origin, yaw, pitch, roll, 1);
    return {
      m,
      p: (x, y, z) => M4.transformPoint(m, [x, y, z]),
      limb: (mb, a, b, r0, r1, sides, color, opts) => limb(mb, M4.transformPoint(m, a), M4.transformPoint(m, b), r0, r1, sides, color, opts),
      quad: (mb, a, b, c, d, color, emissive = 0) => mb.quad(M4.transformPoint(m, a), M4.transformPoint(m, b), M4.transformPoint(m, c), M4.transformPoint(m, d), color, emissive),
      box: (mb, c, s, color, opts = {}) => {
        const w = M4.transformPoint(m, c);
        mb.box(w, s, color, { ...opts, rotY: yaw + (opts.rotY || 0), rotZ: roll + (opts.rotZ || 0), rotX: pitch + (opts.rotX || 0) });
      },
    };
  }
  function rotZ(x, y, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  }

  // ---------- Vegetation and rocks ----------
  function palmTree(mb, x, y, z, scale, rng, colors = {}) {
    const trunk = colors.trunk || C.trunk;
    const leafA = colors.leafA || C.palm;
    const leafB = colors.leafB || C.palmLight;
    const h = 5.2 * scale;
    const lean = rng.range(-0.8, 0.8) * scale;
    const leanZ = rng.range(-0.6, 0.6) * scale;
    let prev = [x, y - 0.2, z];
    const pts = [];
    for (let i = 1; i <= 5; i++) {
      const t = i / 5;
      pts.push([x + lean * t * t + Math.sin(t * 2.2) * 0.2 * scale, y + h * t, z + leanZ * t * t]);
    }
    for (let i = 0; i < pts.length; i++) {
      const p0 = prev, p1 = pts[i];
      const r0 = (0.34 - i * 0.035) * scale, r1 = (0.3 - i * 0.035) * scale;
      limb(mb, p0, p1, r0, r1, 6, i % 2 ? trunk : TIDE.scaleColor(trunk, 0.88));
      prev = p1;
    }
    const top = prev;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(-0.2, 0.2);
      const len = rng.range(2.5, 3.6) * scale;
      const dx = Math.cos(a), dz = Math.sin(a);
      const side = [-dz, dx];
      const w = 0.42 * scale;
      const p0 = [top[0], top[1] + 0.1, top[2]];
      const p1 = [top[0] + dx * len * 0.45, top[1] + len * 0.24, top[2] + dz * len * 0.45];
      const p2 = [top[0] + dx * len, top[1] - len * 0.12, top[2] + dz * len];
      const col1 = i % 2 ? leafA : leafB;
      const l = [p0[0] + side[0] * w, p0[1], p0[2] + side[1] * w];
      const r = [p0[0] - side[0] * w, p0[1], p0[2] - side[1] * w];
      const l1 = [p1[0] + side[0] * w * 0.85, p1[1], p1[2] + side[1] * w * 0.85];
      const r1 = [p1[0] - side[0] * w * 0.85, p1[1], p1[2] - side[1] * w * 0.85];
      mb.tri(l, r, p1, col1);
      mb.tri(r, r1, p1, col1);
      mb.tri(l, p1, l1, col1);
      mb.tri(l1, p1, p2, col1);
      mb.tri(p1, r1, p2, TIDE.scaleColor(col1, 0.85));
    }
    mb.icosa([top[0] + 0.25 * scale, top[1] - 0.2 * scale, top[2] + 0.15 * scale], 0.32 * scale, C.darkWood, { rng, jitter: 0.1 });
    mb.icosa([top[0] - 0.25 * scale, top[1] - 0.25 * scale, top[2] - 0.2 * scale], 0.28 * scale, C.trunk, { rng, jitter: 0.1 });
  }

  function roundTree(mb, x, y, z, scale, rng, colors = {}) {
    const trunk = colors.trunk || C.trunk;
    const leaves = colors.leaves || [C.grass, C.leafLight, C.darkGrass];
    const h = rng.range(2.4, 3.4) * scale;
    limb(mb, [x, y - 0.15, z], [x + rng.range(-0.3, 0.3) * scale, y + h, z + rng.range(-0.3, 0.3) * scale], 0.34 * scale, 0.22 * scale, 6, trunk);
    const topY = y + h + 1.1 * scale;
    const blobs = 3;
    for (let i = 0; i < blobs; i++) {
      const a = (i / blobs) * TAU + rng.range(0, 1.5);
      const r = i === 0 ? 0 : 0.95 * scale;
      const rad = (i === 0 ? 1.55 : rng.range(1.0, 1.35)) * scale;
      mb.icosa([x + Math.cos(a) * r, topY + rng.range(-0.2, 0.45) * scale, z + Math.sin(a) * r], rad, rng.pick(leaves), {
        rng, jitter: 0.18, scale: [1.05, 0.85, 1.0], rotY: rng.range(0, 3),
      });
    }
  }

  function pineTree(mb, x, y, z, scale, rng, colors = {}) {
    const trunk = colors.trunk || C.trunk;
    const leaves = colors.leaves || [C.leaf, C.darkGrass, C.teal];
    limb(mb, [x, y - 0.1, z], [x, y + 2.2 * scale, z], 0.26 * scale, 0.18 * scale, 6, trunk);
    let baseY = y + 1.6 * scale;
    for (let i = 0; i < 3; i++) {
      const r = (1.65 - i * 0.4) * scale;
      const h = (2.1 - i * 0.25) * scale;
      mb.cone([x, baseY, z], r, h, 7, rng.pick(leaves), { rotY: rng.range(0, 3) });
      baseY += h * 0.58;
    }
  }

  function bush(mb, x, y, z, scale, rng, colors = {}) {
    const leaves = colors.leaves || [C.grass, C.leafLight, C.darkGrass];
    mb.icosa([x, y + 0.35 * scale, z], 0.75 * scale, rng.pick(leaves), { rng, jitter: 0.2, scale: [1.2, 0.7, 1.1] });
  }

  function rock(mb, x, y, z, size, rng, color = C.rock) {
    mb.icosa([x, y + size * 0.35, z], size, color, { rng, jitter: 0.32, scale: [1.15, 0.8, 1.0], rotY: rng.range(0, 6) });
  }

  // ---------- Buildings and harbour furniture ----------
  function cottage(mb, x, y, z, yaw, scale, opts = {}) {
    const f = frame([x, y, z], yaw);
    const wall = typeof opts.wall === 'string' ? col(opts.wall) : (opts.wall || C.cream);
    const roof = typeof opts.roof === 'string' ? col(opts.roof) : (opts.roof || C.coral);
    const w = 5.0 * scale, d = 3.8 * scale, h = 2.9 * scale;
    f.box(mb, [0, 0.3 * scale, 0], [w + 0.5 * scale, 0.6 * scale, d + 0.5 * scale], C.stone);
    f.box(mb, [0, 0.6 * scale + h / 2, 0], [w, h, d], wall);
    // Timber frame accents
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        f.box(mb, [sx * w * 0.5, 0.6 * scale + h / 2, sz * d * 0.5], [0.22 * scale, h, 0.22 * scale], C.darkWood);
      }
    }
    const eave = 0.6 * scale + h;
    const ridge = eave + 1.65 * scale;
    const over = 0.55 * scale;
    const hw = w / 2 + over, hd = d / 2 + over;
    const rf = f.p(-hw, eave, hd), rb = f.p(-hw, eave, -hd), rfb = f.p(hw, eave, hd), rbb = f.p(hw, eave, -hd);
    const rr0 = f.p(-hw - 0.1 * scale, ridge, 0), rr1 = f.p(hw + 0.1 * scale, ridge, 0);
    mb.quad(rf, rfb, rr1, rr0, roof);
    mb.quad(rbb, rb, rr0, rr1, TIDE.scaleColor(roof, 0.86));
    const gf0 = f.p(-w / 2, eave - 0.05, d / 2), gf1 = f.p(w / 2, eave - 0.05, d / 2);
    mb.tri(gf0, gf1, f.p(0, ridge - 0.05, 0), TIDE.scaleColor(wall, 0.9));
    const gb0 = f.p(-w / 2, eave - 0.05, -d / 2), gb1 = f.p(w / 2, eave - 0.05, -d / 2);
    mb.tri(gb1, gb0, f.p(0, ridge - 0.05, 0), TIDE.scaleColor(wall, 0.82));
    // Door, windows and chimney
    f.box(mb, [0.9 * scale, 0.6 * scale + 1.05 * scale, d / 2 + 0.04], [0.95 * scale, 2.1 * scale, 0.12 * scale], C.darkWood);
    f.box(mb, [0.9 * scale, 0.6 * scale + 1.05 * scale, d / 2 + 0.1], [0.62 * scale, 1.75 * scale, 0.06 * scale], C.wood);
    for (const wx of [-1.45, 1.9]) {
      f.box(mb, [wx * scale, 0.6 * scale + 1.75 * scale, d / 2 + 0.05], [0.72 * scale, 0.82 * scale, 0.08 * scale], C.window, { emissive: 1.35 });
      f.box(mb, [wx * scale, 0.6 * scale + 1.75 * scale, d / 2 + 0.09], [0.86 * scale, 0.1 * scale, 0.08 * scale], C.darkWood);
    }
    f.box(mb, [w / 2 + 0.04, 0.6 * scale + 1.7 * scale, -0.35 * scale], [0.08 * scale, 0.8 * scale, 0.8 * scale], C.window, { emissive: 1.2 });
    f.box(mb, [w * 0.28, eave + 1.0 * scale, -0.5 * scale], [0.62 * scale, 2.0 * scale, 0.62 * scale], C.stone);
    f.box(mb, [w * 0.28, eave + 2.05 * scale, -0.5 * scale], [0.8 * scale, 0.16 * scale, 0.8 * scale], C.darkStone);
  }

  function dock(mb, start, dir, length, opts = {}) {
    const dx = dir[0], dz = dir[1];
    const px = -dz, pz = dx;
    const width = opts.width || 2.8;
    const deckY = opts.deckY || 1.05;
    const planks = Math.floor(length / 0.95);
    for (let i = 0; i < planks; i++) {
      const t = (i + 0.5) * 0.95;
      const cx = start[0] + dx * t, cz = start[2] + dz * t;
      const shade = i % 2 ? 0.94 : 1.04;
      const c = TIDE.scaleColor(C.lightWood, shade);
      const a = [cx - px * width / 2 - dx * 0.4, deckY, cz - pz * width / 2 - dz * 0.4];
      const b = [cx + px * width / 2 - dx * 0.4, deckY, cz + pz * width / 2 - dz * 0.4];
      const c2 = [cx + px * width / 2 + dx * 0.4, deckY, cz + pz * width / 2 + dz * 0.4];
      const d = [cx - px * width / 2 + dx * 0.4, deckY, cz - pz * width / 2 + dz * 0.4];
      mb.quad(a, b, c2, d, c);
    }
    const postEvery = 2.4;
    for (let t = 1.2; t <= length + 0.2; t += postEvery) {
      for (const s of [-1, 1]) {
        const cx = start[0] + dx * t + px * s * (width / 2 - 0.12);
        const cz = start[2] + dz * t + pz * s * (width / 2 - 0.12);
        limb(mb, [cx, -1.4, cz], [cx, deckY + 0.95, cz], 0.16, 0.13, 6, C.darkWood, { capTop: true });
        if (t > length - 2.5) mb.icosa([cx, deckY + 1.05, cz], 0.2, C.gold, { emissive: 0.45, jitter: 0.05 });
      }
    }
    // Cross braces
    for (let t = 2.4; t <= length; t += 4.8) {
      const cx = start[0] + dx * t, cz = start[2] + dz * t;
      limb(mb, [cx - px * (width / 2 - 0.1), 0.2, cz - pz * (width / 2 - 0.1)], [cx + px * (width / 2 - 0.1), 0.2, cz + pz * (width / 2 - 0.1)], 0.09, 0.09, 5, C.darkWood);
    }
  }

  function mailbox(mb, x, y, z, yaw, opts = {}) {
    const f = frame([x, y, z], yaw);
    f.box(mb, [0, 0.7, 0], [0.24, 1.4, 0.24], C.darkWood);
    f.box(mb, [0, 1.55, 0], [0.95, 0.7, 0.62], opts.color || C.coral);
    f.box(mb, [0, 1.92, 0], [1.02, 0.12, 0.72], opts.roof || C.red);
    f.box(mb, [0, 1.55, 0.33], [0.56, 0.42, 0.06], C.paper, { emissive: 0.9 });
    f.box(mb, [0, 1.55, 0.37], [0.12, 0.12, 0.04], C.coral);
    // A little lantern pole beside it
    f.limb(mb, [0.85, 0, 0.1], [0.85, 2.6, 0.1], 0.07, 0.05, 5, C.darkWood);
    f.box(mb, [0.85, 2.6, 0.1], [0.34, 0.4, 0.34], C.window, { emissive: 1.6 });
    f.box(mb, [0.85, 2.86, 0.1], [0.46, 0.12, 0.46], C.darkWood);
    return [x, y, z];
  }

  // A small floating envelope marker for the quest pickup.
  function buildEnvelopeMesh() {
    const mb = new TIDE.MeshBuilder();
    mb.box([0, 0, 0], [1.05, 0.68, 0.1], C.paper, { emissive: 1.2 });
    mb.box([0, 0.02, 0.07], [0.22, 0.22, 0.04], C.coral, { emissive: 0.6 });
    mb.tri([-0.5, 0.3, 0.07], [0.5, 0.3, 0.07], [0, -0.02, 0.12], col('#d8c3a2'), 0.5);
    mb.box([0, 0, -0.06], [1.05, 0.68, 0.04], C.paper, { emissive: 0.7 });
    return mb;
  }

  // ---------- Lighthouse ----------
  // Builds the tower into mb, the lamp halo into glowMb, and the twin beams into beamMb (local origin at lamp).
  function lighthouse(mb, glowMb, beamMb, x, y, z, opts = {}) {
    const s = opts.scale || 1;
    const H = opts.height || 24;
    const stripeA = opts.stripeA || C.cream;
    const stripeB = opts.stripeB || C.coral;
    const roof = opts.roof || C.red;
    const baseH = 2.0 * s;
    mb.cylinder([x, y - 0.4, z], 4.5 * s, 4.1 * s, baseH + 0.4, 12, C.stone, { topColor: C.lightStone });
    mb.cylinder([x, y + baseH - 0.1, z], 4.35 * s, 4.25 * s, 0.35 * s, 12, C.lightStone);
    const towerTop = y + H - 1.4 * s;
    const towerBaseY = y + baseH;
    const towerH = towerTop - towerBaseY;
    const bands = 7;
    for (let i = 0; i < bands; i++) {
      const t0 = i / bands, t1 = (i + 1) / bands;
      const r0 = (3.35 - t0 * 1.15) * s, r1 = (3.35 - t1 * 1.15) * s;
      mb.cylinder([x, towerBaseY + t0 * towerH, z], r0, r1, towerH / bands + 0.02, 14, i % 2 ? stripeA : stripeB, { cap: i === bands - 1, topColor: i % 2 ? C.lightStone : stripeA });
    }
    // Door and spiral windows
    const doorY = towerBaseY;
    mb.box([x, doorY + 1.1 * s, z + 3.12 * s], [1.15 * s, 2.2 * s, 0.4 * s], C.darkWood);
    mb.box([x, doorY + 2.35 * s, z + 3.2 * s], [1.45 * s, 0.3 * s, 0.45 * s], C.lightStone);
    for (let i = 0; i < 3; i++) {
      const wy = towerBaseY + (0.3 + i * 0.19) * towerH;
      const wr = (3.25 - (0.3 + i * 0.19) * 1.15) * s;
      mb.box([x - wr * 0.82, wy, z + wr * 0.57], [0.45 * s, 0.75 * s, 0.25 * s], C.window, { emissive: 1.5 });
    }
    // Gallery deck and railing
    const gy = towerTop;
    mb.cylinder([x, gy, z], 3.0 * s, 3.15 * s, 0.45 * s, 14, C.darkWood);
    const railN = 12, railR = 2.95 * s, railTop = gy + 1.35 * s;
    for (let i = 0; i < railN; i++) {
      const a = (i / railN) * TAU;
      const px = x + Math.cos(a) * railR, pz = z + Math.sin(a) * railR;
      mb.box([px, gy + 0.85 * s, pz], [0.13 * s, 1.25 * s, 0.13 * s], C.darkWood);
    }
    // ring rail approximated with short horizontal limbs
    for (let i = 0; i < railN; i++) {
      const a0 = (i / railN) * TAU, a1 = ((i + 1) / railN) * TAU;
      limb(mb, [x + Math.cos(a0) * railR, railTop, z + Math.sin(a0) * railR], [x + Math.cos(a1) * railR, railTop, z + Math.sin(a1) * railR], 0.075 * s, 0.075 * s, 5, C.darkWood);
    }
    // Lantern room
    const lampY = y + H;
    const lr = 1.8 * s, lh = 2.6 * s;
    mb.cylinder([x, lampY - lh / 2, z], lr, lr, lh, 10, C.window, { emissive: 1.25, cap: false });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const px = x + Math.cos(a) * (lr + 0.04 * s), pz = z + Math.sin(a) * (lr + 0.04 * s);
      limb(mb, [px, lampY - lh / 2, pz], [px, lampY + lh / 2, pz], 0.1 * s, 0.1 * s, 5, C.darkWood);
    }
    mb.cylinder([x, lampY + lh / 2, z], lr + 0.28 * s, lr + 0.28 * s, 0.32 * s, 10, C.darkWood);
    mb.cone([x, lampY + lh / 2 + 0.32 * s, z], (lr + 0.55) * s, 2.9 * s, 10, roof);
    mb.icosa([x, lampY + lh / 2 + 3.35 * s, z], 0.34 * s, C.gold, { emissive: 0.6, jitter: 0.05 });
    limb(mb, [x, lampY + lh / 2 + 3.55 * s, z], [x, lampY + lh / 2 + 5.0 * s, z], 0.08 * s, 0.03 * s, 5, C.darkWood);

    // Lamp halo (always visible; intensity animated by the game)
    glowMb.icosa([x, lampY, z], 1.55 * s, [1.0, 0.56, 0.18, 1], { jitter: 0.03 });
    glowMb.icosa([x, lampY, z], 3.0 * s, [1.0, 0.45, 0.12, 0.22], { jitter: 0.02 });

    // Twin rotating beams along local +X and -X.
    if (beamMb) {
      const L = 86 * s;
      const beamCol = [1.0, 0.66, 0.3, 1];
      for (const dir of [1, -1]) {
        const segs = 8, sides = 8;
        for (let i = 0; i < segs; i++) {
          const t0 = i / segs, t1 = (i + 1) / segs;
          const r0 = L * 0.075 * t0 + 0.25, r1 = L * 0.075 * t1 + 0.25;
          const a0 = Math.pow(1 - t0, 1.6) * 0.6 + 0.02, a1 = Math.pow(1 - t1, 1.6) * 0.6 + 0.02;
          for (let j = 0; j < sides; j++) {
            const b0 = (j / sides) * TAU, b1 = ((j + 1) / sides) * TAU;
            const p = (t, r, b) => [dir * (0.8 + t * L), Math.cos(b) * r, Math.sin(b) * r];
            const c0 = [beamCol[0], beamCol[1], beamCol[2], a0], c1 = [beamCol[0], beamCol[1], beamCol[2], a1];
            const q0 = p(t0, r0, b0), q1 = p(t0, r0, b1), q2 = p(t1, r1, b1), q3 = p(t1, r1, b0);
            beamMb.tri(q0, q1, q2, c0);
            beamMb.tri(q0, q2, q3, i === 0 ? c0 : c1);
          }
        }
      }
    }
    return { lamp: [x, lampY, z], top: [x, y + H + 4.4 * s, z], base: [x, y, z] };
  }

  // ---------- Windmill ----------
  function windmillTower(mb, x, y, z, yaw, scale) {
    const f = frame([x, y, z], yaw);
    const s = scale;
    mb.cylinder([x, y - 0.3, z], 4.4 * s, 4.0 * s, 1.2 * s, 10, C.stone, { topColor: C.lightStone });
    const th = 12.8 * s;
    mb.cylinder([x, y + 0.9 * s, z], 3.55 * s, 2.7 * s, th, 10, col('#ddcaa8'), { topColor: C.lightStone });
    for (let i = 0; i < 3; i++) {
      const t = 0.22 + i * 0.27;
      const r = (3.55 - t * 0.85) * s + 0.08 * s;
      mb.cylinder([x, y + 0.9 * s + t * th, z], r, r, 0.3 * s, 10, C.darkWood, { cap: false });
    }
    const capBase = y + 0.9 * s + th;
    mb.cylinder([x, capBase, z], 3.25 * s, 3.35 * s, 0.45 * s, 10, C.darkWood);
    mb.cone([x, capBase + 0.45 * s, z], 3.45 * s, 3.1 * s, 10, col('#8d4a3d'));
    f.box(mb, [0, 3.2 * s, 3.2 * s], [1.25 * s, 2.2 * s, 0.45 * s], C.darkWood);
    f.box(mb, [0, 4.3 * s, 3.24 * s], [1.5 * s, 0.28 * s, 0.5 * s], C.lightStone);
    for (let i = 0; i < 3; i++) {
      const wy = (3.6 + i * 2.6) * s;
      const wr = (3.3 - i * 0.25) * s;
      f.box(mb, [wr * 0.55, wy, wr * 0.82], [0.55 * s, 0.85 * s, 0.25 * s], C.window, { emissive: 1.4 });
    }
    const hubLocal = [0, th + 0.95 * s, 3.15 * s];
    const hub = M4.transformPoint(f.m, hubLocal);
    return { hub, yaw, scale: s };
  }

  function windmillBlades(scale) {
    const mb = new TIDE.MeshBuilder();
    const s = scale;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const rot = (x, y) => rotZ(x, y, a);
      const sparC = rotZ(0, 4.7 * s, a);
      mb.box([sparC[0], sparC[1], 0], [0.24 * s, 8.6 * s, 0.22 * s], C.darkWood, { rotZ: a });
      for (const yy of [1.7, 3.2, 4.7, 6.2, 7.6]) {
        const c = rotZ(0.95 * s, yy * s, a);
        mb.box([c[0], c[1], 0.02], [2.15 * s, 0.13 * s, 0.16 * s], C.wood, { rotZ: a });
      }
      // Sail cloth: cream body and coral tip, slightly offset so it reads from both sides.
      const quadArm = (x0, y0, x1, y1, z, color) => {
        const p = (x, y) => { const q = rotZ(x * s, y * s, a); return [q[0], q[1], z]; };
        mb.quad(p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1), color);
      };
      quadArm(0.36, 2.0, 1.9, 2.0, 0.0, C.cream);
      quadArm(0.36, 2.0, 1.9, 2.0, 0.0, C.cream);
      quadArm(0.36, 2.0, 1.9, 5.0, 0.0, C.cream);
      quadArm(0.36, 5.0, 1.9, 6.3, 0.0, C.cream);
      quadArm(0.36, 6.3, 1.9, 7.6, 0.0, C.coral);
      // diagonal sail ribs
      for (const yy of [3.4, 5.2, 7.0]) {
        const c0 = rotZ(0.36 * s, (yy - 0.2) * s, a), c1 = rotZ(1.9 * s, (yy + 0.25) * s, a);
        limb(mb, [c0[0], c0[1], 0.06], [c1[0], c1[1], 0.06], 0.045 * s, 0.045 * s, 4, C.lightWood);
      }
    }
    mb.cylinder([0, -0.35 * s, -0.45 * s], 0.62 * s, 0.62 * s, 0.9 * s, 8, C.darkWood, { rotY: 0 });
    // cylinder is Y-aligned; the hub boss is a small box instead
    mb.box([0, 0, 0.05], [1.3 * s, 1.3 * s, 0.5 * s], C.darkWood, { rotZ: Math.PI / 4 });
    mb.icosa([0, 0, 0.35], 0.42 * s, C.gold, { emissive: 0.3, jitter: 0.05 });
    return mb;
  }

  // ---------- Shrine of Tides ----------
  function shrine(mb, glowMb, x, y, z, yaw) {
    const f = frame([x, y, z], yaw);
    // stepped octagonal plinth
    for (let i = 0; i < 3; i++) {
      const r = (7.2 - i * 1.15);
      mb.cylinder([x, y + i * 0.7 - 0.25, z], r + 0.35, r, 0.78, 8, i % 2 ? C.stone : C.lightStone, { topColor: i % 2 ? C.lightStone : C.stone, rotY: Math.PI / 8 });
    }
    const py = y + 1.85;
    // stairs facing +z
    for (let i = 0; i < 3; i++) {
      f.box(mb, [0, 0.25 + i * 0.58, 7.4 - i * 0.65], [3.2, 0.58, 0.9], C.lightStone);
    }
    // Torii gate
    const pillarX = 3.3, pillarZ = -1.4;
    for (const sx of [-1, 1]) {
      f.box(mb, [sx * pillarX, 0.5, pillarZ], [1.15, 1.0, 1.15], C.darkStone);
      f.limb(mb, [sx * pillarX, 1.0, pillarZ], [sx * pillarX * 0.97, 8.3, pillarZ], 0.46, 0.38, 9, C.coral, { capTop: true, topColor: C.red });
      f.box(mb, [sx * pillarX * 0.97, 8.45, pillarZ], [1.1, 0.35, 1.1], C.black);
    }
    // lower tie beam
    f.limb(mb, [-4.1, 6.35, pillarZ], [4.1, 6.35, pillarZ], 0.32, 0.32, 8, C.coral, { capTop: true, capBottom: true });
    f.box(mb, [0, 6.95, pillarZ], [1.1, 1.1, 0.75], C.black);
    f.box(mb, [0, 6.95, pillarZ + 0.4], [0.8, 0.8, 0.08], C.gold, { emissive: 0.8 });
    // curved top lintel
    const lint = [[-5.3, 9.15], [-3.4, 8.85], [-1.2, 8.75], [1.2, 8.75], [3.4, 8.85], [5.3, 9.15]];
    for (let i = 0; i < lint.length - 1; i++) {
      f.limb(mb, [lint[i][0], lint[i][1], pillarZ], [lint[i + 1][0], lint[i + 1][1], pillarZ], 0.36, 0.36, 8, C.coral);
    }
    f.box(mb, [0, 9.28, pillarZ], [11.2, 0.34, 1.05], C.black);
    // central pedestal and basin
    mb.cylinder([x, py, z], 2.2, 1.8, 0.6, 10, C.darkStone, { topColor: C.stone });
    mb.cylinder([x, py + 0.6, z], 1.35, 1.1, 1.35, 10, C.stone, { topColor: C.lightStone });
    mb.cylinder([x, py + 1.95, z], 1.55, 1.4, 0.28, 10, C.darkStone, { topColor: C.lightStone });
    // stone lanterns around the platform
    for (const [lx, lz] of [[-4.8, 2.8], [4.8, 2.8], [-4.8, -4.0], [4.8, -4.0]]) {
      f.box(mb, [lx, 0.5, lz], [0.95, 1.0, 0.95], C.darkStone);
      f.box(mb, [lx, 1.45, lz], [0.46, 1.0, 0.46], C.stone);
      f.box(mb, [lx, 2.15, lz], [0.82, 0.55, 0.82], C.window, { emissive: 1.55 });
      const roofQ = f.p(lx, 2.45, lz);
      mb.cone(roofQ, 0.72, 0.55, 4, C.darkStone);
    }
    // floating rune rings drawn as additive flat tori
    const ringPos = f.p(0, 3.2, 0);
    const ringModel = M4.multiply(M4.translate(ringPos[0], ringPos[1], ringPos[2]), M4.rotateX(Math.PI / 2));
    const rune = new TIDE.MeshBuilder();
    rune.torus([0, 0, 0], 2.7, 0.085, 28, 5, [0.25, 1.0, 0.86, 1], null, { emissive: 1 });
    glowMb.torus([x, py + 2.5, z], 2.9, 0.09, 32, 5, [0.2, 0.95, 0.8, 0.8], null, { emissive: 1 });
    const crystalPos = f.p(0, 5.3, 0);
    return { crystalPos, crystalModel: ringModel, rune, glow: glowMb, base: [x, y, z] };
  }

  function crystalMesh() {
    const mb = new TIDE.MeshBuilder();
    mb.octa([0, 0, 0], 1.0, 2.0, 1.0, [0.24, 1.0, 0.88, 1], 1.4);
    mb.octa([0.15, 0.3, 0.2], 0.45, 0.9, 0.45, [0.55, 1.0, 0.95, 1], 1.6);
    return mb;
  }

  // ---------- Wreckers' Rest shipwreck ----------
  function shipwreck(mb, x, y, z, yaw, roll, scale = 1) {
    const f = frame([x, y, z], yaw, roll);
    const woodA = col('#4a3026'), woodB = col('#6d4935'), woodC = col('#8a6246');
    const sailA = col('#d8c3a0'), sailB = col('#c05a46');
    const stations = [];
    for (let i = 0; i <= 8; i++) {
      const lx = (-10 + i * 2.5) * scale;
      const t = lx / (10 * scale);
      const w = (3.45 * Math.sqrt(Math.max(0, 1 - t * t)) + 0.2) * scale;
      const keel = (0.55 + 0.28 * (1 - t * t) + Math.max(0, t) * 0.9) * scale;
      const gun = keel + 3.3 * scale;
      stations.push({ lx, w, keel, gun, t });
    }
    const prof = (st, k) => {
      if (k === 0) return f.p(st.lx, st.keel, 0);
      if (k === 1) return f.p(st.lx, st.keel + 0.85 * scale, st.w * 0.56);
      if (k === 2) return f.p(st.lx, st.keel + 1.95 * scale, st.w * 0.96);
      return f.p(st.lx, st.gun, st.w * 1.04);
    };
    for (let i = 0; i < stations.length - 1; i++) {
      const a = stations[i], b = stations[i + 1];
      for (let k = 0; k < 3; k++) {
        const shade = k === 0 ? woodA : k === 1 ? woodB : woodC;
        if (i === 0 || i === 7) {
          // broken ends stay ragged: only lower strakes
          if (k === 2) continue;
        }
        mb.quad(prof(a, k), prof(b, k), prof(b, k + 1), prof(a, k + 1), shade);
      }
      // inner face of the planking gives the broken hull some thickness
      const pa0 = prof(a, 3), pb0 = prof(b, 3), pb1 = prof(b, 2), pa1 = prof(a, 2);
      mb.quad(pb0, pa0, pa1, pb1, TIDE.scaleColor(woodB, 0.8));
    }
    // bare ribs on the open side
    for (let i = 1; i < stations.length - 1; i += 1) {
      const st = stations[i];
      const pts = [
        f.p(st.lx, st.keel, 0),
        f.p(st.lx, st.keel + 0.85 * scale, -st.w * 0.56),
        f.p(st.lx, st.keel + 1.95 * scale, -st.w * 0.96),
        f.p(st.lx, st.gun, -st.w * 1.04),
      ];
      for (let k = 0; k < 3; k++) {
        if ((i + k) % 4 === 0 && k === 2) continue;
        limb(mb, pts[k], pts[k + 1], 0.16 * scale, 0.15 * scale, 5, woodC);
      }
    }
    // remaining deck planks and gunwale rails
    for (let i = 2; i <= 7; i++) {
      const st = stations[i];
      const yD = st.keel + 1.95 * scale;
      const a = f.p(st.lx, yD, 0.2 * scale), b = f.p(stations[i + 1] ? stations[i + 1].lx : st.lx + 1, yD, 0.2 * scale);
      const c = f.p(stations[i + 1] ? stations[i + 1].lx : st.lx + 1, yD, st.w * 0.72), d = f.p(st.lx, yD, st.w * 0.72);
      if (i < 7) mb.quad(a, b, c, d, i % 2 ? woodC : woodB);
      if (i < 7) {
        limb(mb, prof(st, 3), prof(stations[i + 1], 3), 0.18 * scale, 0.18 * scale, 5, woodB);
      }
    }
    // stern castle
    f.box(mb, [-8.4 * scale, 4.3 * scale, 0], [4.4 * scale, 2.5 * scale, 4.8 * scale], woodB);
    f.box(mb, [-8.4 * scale, 5.7 * scale, 0], [4.9 * scale, 0.3 * scale, 5.3 * scale], woodA);
    for (const sx of [-9.6, -7.2]) f.box(mb, [sx * scale, 4.6 * scale, 2.45 * scale], [0.8 * scale, 0.9 * scale, 0.12 * scale], col('#1a2a33'), { emissive: 0.2 });
    // bowsprit
    limb(mb, f.p(9.4 * scale, 4.7 * scale, 0), f.p(16.5 * scale, 6.7 * scale, 0.3 * scale), 0.26 * scale, 0.11 * scale, 6, woodB);
    // broken mast leaning toward the sea
    const mastBase = f.p(2.2 * scale, 3.0 * scale, 0);
    const mastTop = f.p(-2.0 * scale, 13.6 * scale, -1.8 * scale);
    limb(mb, mastBase, mastTop, 0.38 * scale, 0.22 * scale, 7, woodB);
    const mastDir = [mastTop[0] - mastBase[0], mastTop[1] - mastBase[1], mastTop[2] - mastBase[2]];
    const ml = Math.hypot(...mastDir);
    const u = mastDir.map((v) => v / ml);
    const yardC = [mastBase[0] + u[0] * ml * 0.72, mastBase[1] + u[1] * ml * 0.72, mastBase[2] + u[2] * ml * 0.72];
    const yawM = yaw;
    const yard = [yardC[0] + Math.cos(yawM) * 5.2 * scale, yardC[1] + 0.4, yardC[2] - Math.sin(yawM) * 5.2 * scale];
    const yard2 = [yardC[0] - Math.cos(yawM) * 5.2 * scale, yardC[1] - 0.4, yardC[2] + Math.sin(yawM) * 5.2 * scale];
    limb(mb, yard2, yard, 0.18 * scale, 0.18 * scale, 6, woodA);
    // ragged sail hanging from the yard
    const drop = (px, py, pz, d) => [px - 0.25 * d, py - d, pz + 0.35 * d];
    const sTopL = [yard2[0], yard2[1], yard2[2]];
    const sTopR = [yard[0], yard[1], yard[2]];
    const sBotR = drop(yard[0], yard[1], yard[2], 6.6 * scale);
    const sBotM = drop(yardC[0] + 1.5, yardC[1], yardC[2] + 0.4, 5.2 * scale);
    const sBotL = drop(yard2[0], yard2[1], yard2[2], 4.1 * scale);
    mb.tri(sTopL, sTopR, sBotR, sailA);
    mb.tri(sTopL, sBotR, sBotM, TIDE.scaleColor(sailA, 0.92));
    mb.tri(sTopL, sBotM, sBotL, sailB);
    // tattered strip
    mb.tri(sBotL, sBotM, drop(yardC[0] - 1.4, yardC[1], yardC[2] - 0.4, 7.2 * scale), TIDE.scaleColor(sailA, 0.86));
    // crates and barrels on the sand near the wreck
    const rng = new TIDE.RNG(991);
    for (let i = 0; i < 5; i++) {
      const a = rng.range(0, TAU), r = rng.range(4.5, 8.5) * scale;
      const bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
      if (i % 2) {
        mb.box([bx, y + 0.45, bz], [1.0, 1.0, 1.0], i % 3 ? woodB : woodC, { rotY: rng.range(0, 3) });
      } else {
        mb.cylinder([bx, y, bz], 0.55, 0.55, 1.1, 8, woodB, { topColor: woodC });
        mb.cylinder([bx, y + 0.25, bz], 0.58, 0.58, 0.12, 8, C.darkStone, { cap: false });
      }
    }
  }

  // ---------- Buoys, rings and objective pillar ----------
  function buoy(mb, x, z, opts = {}) {
    const s = opts.scale || 1;
    const a = opts.colorA || C.coral, b = opts.colorB || C.cream;
    mb.cylinder([x, 0.05, z], 0.62 * s, 0.5 * s, 0.85 * s, 8, a);
    mb.cylinder([x, 0.9 * s, z], 0.5 * s, 0.34 * s, 0.42 * s, 8, b);
    mb.cone([x, 1.32 * s, z], 0.3 * s, 0.65 * s, 6, a);
    limb(mb, [x, 1.9 * s, z], [x, 3.1 * s, z], 0.07 * s, 0.05 * s, 5, C.darkWood);
    mb.box([x, 3.15 * s, z], [0.38 * s, 0.44 * s, 0.38 * s], C.window, { emissive: 1.3 });
    if (opts.flag) {
      mb.tri([x, 3.1 * s, z], [x, 2.65 * s, z], [x + 0.95 * s, 2.9 * s, z], opts.flag);
    }
  }

  function ringMesh() {
    const mb = new TIDE.MeshBuilder();
    const R = 6.3, tube = 0.52;
    mb.torus([0, 0, 0], R, tube, 26, 7, col('#ffd15c'), col('#ff8a4a'), { emissive: 0.55 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const px = Math.cos(a) * R, py = Math.sin(a) * R;
      mb.octa([px, py, 0], 0.42, 0.62, 0.42, col('#fff0a8'), 1.2);
    }
    return mb;
  }

  function ringGlowMesh() {
    const mb = new TIDE.MeshBuilder();
    mb.torus([0, 0, 0], 6.3, 0.95, 30, 6, [1.0, 0.62, 0.22, 0.45], null, { emissive: 1 });
    mb.torus([0, 0, 0], 7.15, 0.16, 32, 5, [1.0, 0.75, 0.35, 0.75], null, { emissive: 1 });
    return mb;
  }

  function pillarMesh(height = 1, color = [1.0, 0.72, 0.3, 1]) {
    const mb = new TIDE.MeshBuilder();
    const sides = 12, segs = 10;
    const c = [color[0], color[1], color[2], 1];
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const r0 = 1.25 - t0 * 0.55, r1 = 1.25 - t1 * 0.55;
      const a0 = Math.pow(Math.sin(Math.PI * t0), 0.7) * 0.55 + 0.06;
      const a1 = Math.pow(Math.sin(Math.PI * t1), 0.7) * 0.55 + 0.06;
      for (let j = 0; j < sides; j++) {
        const b0 = (j / sides) * TAU, b1 = ((j + 1) / sides) * TAU;
        const p = (t, r, b) => [Math.cos(b) * r, t, Math.sin(b) * r];
        const cc0 = [c[0], c[1], c[2], a0], cc1 = [c[0], c[1], c[2], a1];
        mb.quad(p(t0, r0, b0), p(t0, r0, b1), p(t1, r1, b1), p(t1, r1, b0), i % 2 ? cc0 : cc1);
      }
    }
    return mb;
  }

  // ---------- The boat and its captain ----------
  function boat(mb, glowMb) {
    const zs = [-3.2, -2.4, -1.2, 0, 1.2, 2.4, 3.15, 3.62];
    const ws = [0.55, 1.05, 1.35, 1.46, 1.36, 1.06, 0.6, 0.06];
    const decks = [0.98, 0.9, 0.82, 0.8, 0.84, 0.96, 1.12, 1.2];
    const keels = [-0.28, -0.42, -0.48, -0.5, -0.46, -0.34, -0.12, 0.0];
    const profile = (i, s) => {
      const w = ws[i], d = decks[i], k = keels[i];
      return [
        [s * 0.08, k, zs[i]],
        [s * w * 0.7, k + 0.26, zs[i]],
        [s * w * 0.97, k + (d - k) * 0.62, zs[i]],
        [s * w, d - 0.16, zs[i]],
        [s * w, d, zs[i]],
      ];
    };
    const palette = [col('#155a66'), C.cream, C.coral, C.darkWood];
    for (const s of [-1, 1]) {
      for (let i = 0; i < zs.length - 1; i++) {
        const a = profile(i, s), b = profile(i + 1, s);
        for (let k = 0; k < 4; k++) {
          const shade = k === 1 ? 1.0 : k === 2 ? 1.03 : 1.0;
          mb.quad(a[k], b[k], b[k + 1], a[k + 1], TIDE.scaleColor(palette[k], shade));
        }
      }
    }
    // Transom stern
    const sl = profile(0, -1), sr = profile(0, 1);
    for (let k = 0; k < 4; k++) mb.quad(sr[k], sl[k], sl[k + 1], sr[k + 1], TIDE.scaleColor(palette[k], 0.9));
    // Deck planks
    for (let i = 1; i < zs.length - 1; i++) {
      const d0 = decks[i] - 0.15, d1 = decks[i + 1] - 0.15;
      const w0 = ws[i] * 0.92, w1 = ws[i + 1] * 0.92;
      mb.quad([-w0, d0, zs[i]], [w0, d0, zs[i]], [w1, d1, zs[i + 1]], [-w1, d1, zs[i + 1]], i % 2 ? C.lightWood : col('#b07b4d'));
    }
    // Stern cabin / helm platform
    mb.box([0, 1.25, -2.15], [1.85, 0.86, 1.45], C.cream);
    mb.box([0, 1.73, -2.15], [2.05, 0.16, 1.65], C.teal);
    mb.box([0, 1.35, -1.41], [0.62, 0.42, 0.06], C.window, { emissive: 1.3 });
    // Tiller
    limb(mb, [0, 1.45, -1.55], [0.35, 1.75, -2.15], 0.055, 0.045, 5, C.darkWood);
    // Mast, boom and rigging
    const mastBase = [0, 0.82, 0.35], mastTop = [0, 8.35, 0.35];
    limb(mb, mastBase, mastTop, 0.17, 0.11, 7, C.darkWood);
    limb(mb, [0, 2.32, 0.35], [0, 2.68, -2.95], 0.1, 0.085, 6, C.darkWood);
    const rig = col('#332a25');
    limb(mb, mastTop, [0, 1.25, 3.5], 0.026, 0.02, 4, rig);
    limb(mb, mastTop, [0, 1.05, -3.05], 0.026, 0.02, 4, rig);
    for (const s of [-1, 1]) limb(mb, [0, 7.9, 0.35], [s * 1.32, 0.88, -0.75], 0.024, 0.02, 4, rig);
    // Main sail: gaff quadrilateral with billow and a coral stripe.
    const A = [0, 2.45, 0.35], B = [0, 7.75, 0.35], Cc = [0, 7.1, -1.85], D = [0, 2.72, -2.92];
    const patch = (u, v) => {
      const top = [TIDE.lerp(A[0], B[0], v), TIDE.lerp(A[1], B[1], v), TIDE.lerp(A[2], B[2], v)];
      const bot = [TIDE.lerp(D[0], Cc[0], v), TIDE.lerp(D[1], Cc[1], v), TIDE.lerp(D[2], Cc[2], v)];
      const x = TIDE.lerp(bot[0], top[0], u) + 0.58 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v * 0.92 + 0.16);
      return [x, TIDE.lerp(bot[1], top[1], u), TIDE.lerp(bot[2], top[2], u)];
    };
    const rows = 6, cols = 5;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u0 = c / cols, u1 = (c + 1) / cols, v0 = r / rows, v1 = (r + 1) / rows;
        let cc = C.cream;
        if (r === 2) cc = C.coral;
        else if (r === 3 && c === 2) cc = C.gold;
        else if (r === 4 && (c === 1 || c === 3)) cc = col('#f6dca8');
        mb.quad(patch(u0, v0), patch(u1, v0), patch(u1, v1), patch(u0, v1), cc);
      }
    }
    // Jib
    const jA = [0, 1.2, 3.4], jB = [0, 6.25, 0.55], jC = [0, 1.0, 1.55];
    const mid = [(jA[0] + jB[0] + jC[0]) / 3 + 0.5, (jA[1] + jB[1] + jC[1]) / 3, (jA[2] + jB[2] + jC[2]) / 3];
    const mAB = [(jA[0] + jB[0]) / 2 + 0.28, (jA[1] + jB[1]) / 2, (jA[2] + jB[2]) / 2];
    const mBC = [(jB[0] + jC[0]) / 2 + 0.32, (jB[1] + jC[1]) / 2, (jB[2] + jC[2]) / 2];
    const mCA = [(jC[0] + jA[0]) / 2 + 0.22, (jC[1] + jA[1]) / 2, (jC[2] + jA[2]) / 2];
    mb.tri(jA, mAB, mid, C.paper); mb.tri(mAB, jB, mid, C.paper); mb.tri(jB, mBC, mid, C.cream);
    mb.tri(mBC, jC, mid, C.cream); mb.tri(jC, mCA, mid, C.paper); mb.tri(mCA, jA, mid, C.paper);
    // Pennant
    mb.tri([0, 8.32, 0.28], [0, 7.98, 0.28], [0, 8.14, -1.2], C.coral);
    mb.tri([0, 8.32, 0.28], [0, 8.14, -1.2], [0, 8.48, 0.28], C.red);

    // Stern lantern on a crooked post
    limb(mb, [0.55, 0.95, -3.0], [0.7, 2.0, -3.15], 0.06, 0.05, 5, C.darkWood);
    mb.box([0.7, 2.02, -3.15], [0.34, 0.42, 0.34], C.window, { emissive: 1.6 });
    glowMb.icosa([0.7, 2.02, -3.15], 0.42, [1.0, 0.56, 0.2, 0.8], { jitter: 0.04 });
    // Bowsprit, deck cargo, coiled rope and a bow lantern for a lived-in boat.
    limb(mb, [0, 1.1, 3.3], [0, 1.68, 4.85], 0.08, 0.045, 5, C.darkWood);
    mb.box([-0.52, 1.02, -0.15], [0.56, 0.42, 0.58], C.lightWood, { rotY: 0.2 });
    mb.box([-0.52, 1.26, -0.15], [0.6, 0.06, 0.62], C.wood, { rotY: 0.2 });
    mb.cylinder([0.64, 0.86, -0.45], 0.25, 0.22, 0.46, 8, C.wood, { topColor: C.lightWood });
    mb.cylinder([0.08, 0.83, 0.98], 0.27, 0.25, 0.09, 9, col('#c9b184'));
    mb.cylinder([0.08, 0.9, 0.98], 0.17, 0.16, 0.07, 8, col('#b59a6c'));
    mb.box([0, 1.42, 3.22], [0.24, 0.3, 0.24], C.window, { emissive: 1.35 });
    mb.box([0, 1.6, 3.22], [0.34, 0.08, 0.34], C.darkWood);
    return { wake: [0, 0.05, -3.0], mastTop };
  }

  // ---------- Round-2 landmark, town and collectible models ----------
  function townsfolk(mb, opts = {}) {
    const s = opts.scale || 1;
    const asCol = (v, fb) => (typeof v === 'string' ? col(v) : (v || fb));
    const coat = asCol(opts.coat, col('#2a4d6b'));
    const trim = asCol(opts.trim, C.gold);
    const pants = asCol(opts.pants, col('#263445'));
    const skin = asCol(opts.skin, C.skin);
    const hair = asCol(opts.hair, col('#3a2a22'));
    const ox = opts.ox || 0, oy = opts.oy || 0, oz = opts.oz || 0;
    const p = (x, y, z) => [x * s + ox, y * s + oy, z * s + oz];
    for (const sx of [-0.16, 0.16]) {
      mb.box(p(sx, 0.38, 0), [0.22 * s, 0.74 * s, 0.26 * s], pants);
      mb.box(p(sx, 0.08, 0.05), [0.25 * s, 0.18 * s, 0.38 * s], col('#2b2220'));
    }
    mb.box(p(0, 1.08, 0), [0.68 * s, 0.86 * s, 0.44 * s], coat);
    mb.box(p(0, 0.68, 0), [0.72 * s, 0.16 * s, 0.48 * s], trim);
    mb.box(p(0, 1.36, 0.2 * s), [0.46 * s, 0.18 * s, 0.12 * s], trim);
    limb(mb, p(-0.4, 1.42, 0), p(-0.52, 0.98, 0.05), 0.12 * s, 0.1 * s, 6, coat);
    mb.icosa(p(-0.52, 0.94, 0.06), 0.13 * s, skin, { jitter: 0.05 });
    if (opts.pose === 'wave') {
      limb(mb, p(0.4, 1.42, 0), p(0.62, 1.72, 0.1), 0.12 * s, 0.1 * s, 6, coat);
      limb(mb, p(0.62, 1.72, 0.1), p(0.68, 2.02, 0.12), 0.1 * s, 0.09 * s, 6, coat);
      mb.icosa(p(0.68, 2.06, 0.12), 0.13 * s, skin, { jitter: 0.05 });
    } else if (opts.pose === 'helm') {
      for (const sx of [-1, 1]) {
        limb(mb, p(sx * 0.4, 1.42, 0), p(sx * 0.36, 1.2, 0.42 * s), 0.12 * s, 0.1 * s, 6, coat);
        limb(mb, p(sx * 0.36, 1.2, 0.42 * s), p(sx * 0.24, 1.26, 0.62 * s), 0.1 * s, 0.09 * s, 6, coat);
        mb.icosa(p(sx * 0.24, 1.28, 0.64 * s), 0.13 * s, skin, { jitter: 0.05 });
      }
    } else if (opts.pose === 'hold') {
      limb(mb, p(0.4, 1.42, 0), p(0.55, 1.1, 0.3), 0.12 * s, 0.1 * s, 6, coat);
      mb.icosa(p(0.55, 1.06, 0.32), 0.13 * s, skin, { jitter: 0.05 });
    } else {
      limb(mb, p(0.4, 1.42, 0), p(0.52, 0.98, 0.05), 0.12 * s, 0.1 * s, 6, coat);
      mb.icosa(p(0.52, 0.94, 0.06), 0.13 * s, skin, { jitter: 0.05 });
    }
    mb.icosa(p(0, 1.82, 0.02), 0.27 * s, skin, { jitter: 0.06, scale: [0.95, 1.08, 0.95] });
    mb.icosa(p(0, 1.98, -0.05), 0.27 * s, hair, { jitter: 0.1, scale: [1.02, 0.55, 1.02] });
    if (opts.beard) mb.icosa(p(0, 1.67, 0.2 * s), 0.2 * s, opts.beard === true ? hair : asCol(opts.beard, hair), { jitter: 0.12, scale: [1, 0.9, 0.7] });
    const hat = opts.hat || 'cap';
    const hatC = asCol(opts.hatColor, col('#b84830'));
    if (hat === 'straw') {
      mb.cylinder(p(0, 2.0, 0.02), 0.47 * s, 0.45 * s, 0.06 * s, 10, col('#e9c97a'));
      mb.cylinder(p(0, 2.06, 0.02), 0.27 * s, 0.22 * s, 0.2 * s, 10, col('#e9c97a'), { topColor: col('#f1d58d') });
      mb.cylinder(p(0, 2.06, 0.02), 0.29 * s, 0.28 * s, 0.07 * s, 10, trim, { cap: false });
    } else if (hat === 'tricorn') {
      mb.cylinder(p(0, 2.02, 0.02), 0.5 * s, 0.44 * s, 0.07 * s, 9, hatC);
      mb.cylinder(p(0, 2.08, 0.02), 0.27 * s, 0.23 * s, 0.22 * s, 9, hatC, { topColor: TIDE.scaleColor(hatC, 1.12) });
      mb.box(p(0, 2.1, 0.32 * s), [0.62 * s, 0.06 * s, 0.22 * s], hatC);
    } else if (hat === 'hood') {
      mb.icosa(p(0, 1.95, -0.04), 0.37 * s, coat, { jitter: 0.08, scale: [1.05, 1.08, 0.98] });
    } else if (hat === 'kerchief') {
      mb.cylinder(p(0, 2.01, 0), 0.3 * s, 0.26 * s, 0.15 * s, 9, trim, { topColor: trim });
    } else if (hat === 'cap') {
      mb.cylinder(p(0, 2.02, 0), 0.31 * s, 0.29 * s, 0.17 * s, 9, hatC, { topColor: TIDE.scaleColor(hatC, 1.12) });
      mb.box(p(0, 2.03, 0.28 * s), [0.5 * s, 0.06 * s, 0.3 * s], hatC);
    }
    if (opts.apron) mb.box(p(0, 1.05, 0.24 * s), [0.46 * s, 0.74 * s, 0.06 * s], asCol(opts.apron, C.cream));
    if (opts.satchel) {
      const sc = asCol(opts.satchel, C.wood);
      mb.box(p(0.42, 1.0, 0.08), [0.24 * s, 0.32 * s, 0.18 * s], sc);
      limb(mb, p(-0.3, 1.5, 0.1), p(0.42, 1.15, 0.12), 0.04 * s, 0.04 * s, 4, sc);
    }
    if (opts.lantern) mb.box(p(-0.64, 0.92, 0.1), [0.2 * s, 0.28 * s, 0.2 * s], C.window, { emissive: 1.5 });
    if (opts.tool === 'staff') limb(mb, p(-0.66, 0.2, 0.12), p(-0.68, 2.1, 0.12), 0.05 * s, 0.04 * s, 5, C.darkWood);
    return { height: 2.25 * s };
  }

  function harborCrane(mb, x, y, z, yaw, scale = 1) {
    const f = frame([x, y, z], yaw); const s = scale;
    const wood = C.darkWood, wood2 = C.wood, accent = col('#c14d3d');
    f.box(mb, [0, 0.35 * s, 0], [3.8 * s, 0.7 * s, 2.8 * s], C.stone);
    f.box(mb, [0, 1.45 * s, 0], [2.6 * s, 1.5 * s, 2.2 * s], wood2);
    for (const sx of [-1.05, 1.05]) for (const sz of [-0.85, 0.85]) {
      f.limb(mb, [sx * s, 1.0 * s, sz * s], [sx * s, 8.2 * s, sz * s], 0.16 * s, 0.12 * s, 6, wood);
    }
    for (const yy of [2.8, 4.7, 6.6]) f.box(mb, [0, yy * s, 0], [2.35 * s, 0.16 * s, 1.95 * s], wood);
    f.box(mb, [0, 7.2 * s, 0], [2.45 * s, 1.85 * s, 2.2 * s], col('#d9c6a4'));
    f.box(mb, [0, 8.3 * s, 0], [2.95 * s, 0.3 * s, 2.75 * s], accent);
    f.box(mb, [0, 7.25 * s, 1.15 * s], [0.82 * s, 0.7 * s, 0.1 * s], C.window, { emissive: 1.3 });
    f.limb(mb, [0, 8.0 * s, 0.5 * s], [0, 11.0 * s, 7.6 * s], 0.22 * s, 0.16 * s, 6, wood);
    f.limb(mb, [0, 8.4 * s, 0.0], [0, 9.9 * s, 4.4 * s], 0.16 * s, 0.12 * s, 6, wood2);
    const tip = f.p(0, 11.0 * s, 7.5 * s);
    mb.icosa(tip, 0.36 * s, accent, { jitter: 0.08 });
    limb(mb, f.p(0, 10.8 * s, 7.35 * s), f.p(0, 4.3 * s, 7.35 * s), 0.05 * s, 0.05 * s, 4, col('#d8c8a4'));
    f.box(mb, [0, 3.7 * s, 7.35 * s], [1.35 * s, 1.35 * s, 1.35 * s], wood2);
    f.box(mb, [0, 7.4 * s, -2.1 * s], [1.1 * s, 1.1 * s, 1.1 * s], C.darkStone);
    f.limb(mb, [0, 8.0 * s, 0], [0, 7.5 * s, -2.1 * s], 0.12 * s, 0.1 * s, 5, wood);
  }

  function watchtower(mb, glowMb, x, y, z, yaw, scale = 1) {
    const s = scale; const f = frame([x, y, z], yaw);
    mb.cylinder([x, y - 0.5 * s, z], 4.4 * s, 4.0 * s, 1.7 * s, 10, C.stone, { topColor: C.lightStone });
    const th = 7.6 * s;
    mb.cylinder([x, y + 1.0 * s, z], 3.05 * s, 2.4 * s, th, 10, col('#a69a86'), { topColor: C.lightStone });
    mb.cylinder([x, y + 3.6 * s, z], 2.9 * s, 2.72 * s, 0.3 * s, 10, C.darkStone, { cap: false });
    mb.cylinder([x, y + 6.3 * s, z], 2.65 * s, 2.5 * s, 0.28 * s, 10, C.darkStone, { cap: false });
    f.box(mb, [0, 2.0 * s, 2.7 * s], [1.0 * s, 1.9 * s, 0.35 * s], C.darkWood);
    for (let i = 0; i < 3; i++) f.box(mb, [2.2 * s * (i % 2 ? 1 : -1), (3.2 + i * 1.7) * s, 1.4 * s], [0.42 * s, 0.7 * s, 0.25 * s], C.window, { emissive: 1.4 });
    const gy = y + 1.0 * s + th;
    mb.cylinder([x, gy, z], 2.5 * s, 3.1 * s, 0.5 * s, 10, C.darkWood);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      f.box(mb, [Math.cos(a) * 2.9 * s, 8.95 * s, Math.sin(a) * 2.9 * s], [0.13 * s, 1.15 * s, 0.13 * s], C.darkWood);
    }
    mb.cylinder([x, gy + 0.5 * s, z], 2.25 * s, 2.45 * s, 2.35 * s, 8, col('#ead9b8'), { topColor: C.lightStone });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      f.box(mb, [Math.cos(a) * 2.22 * s, 9.95 * s, Math.sin(a) * 2.22 * s], [0.55 * s, 0.78 * s, 0.22 * s], C.window, { emissive: 1.5 });
    }
    mb.cone([x, gy + 2.85 * s, z], 3.0 * s, 2.8 * s, 8, col('#1e6676'));
    mb.icosa([x, gy + 5.9 * s, z], 0.34 * s, C.gold, { emissive: 0.6, jitter: 0.05 });
    limb(mb, [x, gy + 6.05 * s, z], [x, gy + 7.6 * s, z], 0.08 * s, 0.03 * s, 5, C.darkWood);
    const lamp = [x, gy + 5.35 * s, z];
    glowMb.icosa(lamp, 0.75 * s, [1.0, 0.64, 0.24, 0.9], { jitter: 0.04 });
    // long banner on the seaward side
    const b0 = f.p(0, 9.4 * s, 2.9 * s), b1 = f.p(0, 7.9 * s, 2.9 * s), b2 = f.p(1.4 * s, 8.65 * s, 2.9 * s);
    mb.tri(b0, b1, b2, C.coral); mb.tri(b0, b2, f.p(0.5 * s, 9.2 * s, 2.9 * s), C.gold);
    return { lamp };
  }

  function seaArch(mb, x, y, z, yaw, scale = 1, rng) {
    const s = scale; const f = frame([x, y, z], yaw);
    const rocks = [col('#7a6a60'), col('#8b796d'), col('#665a54')];
    for (const side of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const lx = side * (4.8 + (k % 2 ? 0.35 : -0.2)) * s, ly = (0.9 + k * 1.95) * s, lz = rng.range(-0.4, 0.4) * s;
        mb.icosa(f.p(lx, ly, lz), (2.15 - k * 0.14) * s, rng.pick(rocks), { rng, jitter: 0.22, scale: [1.12, 1.18, 1.0], rotY: rng.range(0, 3) });
      }
    }
    for (let i = 0; i <= 7; i++) {
      const t = i / 7, lx = (-4.9 + 9.8 * t) * s, ly = (9.8 + Math.sin(t * Math.PI) * 3.7) * s, lz = rng.range(-0.3, 0.3) * s;
      mb.icosa(f.p(lx, ly, lz), (1.7 - 0.35 * Math.abs(t - 0.5)) * s, rng.pick(rocks), { rng, jitter: 0.2, scale: [1.05, 1.0, 1.0], rotY: rng.range(0, 3) });
    }
    mb.icosa(f.p(0, 13.9 * s, 0), 2.7 * s, C.grass, { rng, jitter: 0.16, scale: [1.65, 0.45, 1.1] });
    mb.icosa(f.p(-3.5 * s, 12.5 * s, 0), 1.5 * s, C.grass, { rng, jitter: 0.15, scale: [1.2, 0.5, 1.0] });
  }

  function whaleboneGate(mb, x, y, z, yaw, scale = 1) {
    const s = scale; const f = frame([x, y, z], yaw);
    const bone = col('#e7dcc3'), boneD = col('#c5b79d'), boneHi = col('#f5eedb');
    f.box(mb, [-3.3 * s, 0.35 * s, 0], [1.9 * s, 0.7 * s, 2.6 * s], C.darkStone);
    f.box(mb, [3.3 * s, 0.35 * s, 0], [1.9 * s, 0.7 * s, 2.6 * s], C.darkStone);
    for (const side of [-1, 1]) {
      let prev = null;
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const lx = side * (3.3 - 3.0 * t * t) * s;
        const ly = (0.7 + 9.4 * Math.pow(t, 0.82)) * s;
        const pt = f.p(lx, ly, 0);
        if (prev) limb(mb, prev, pt, (0.46 - 0.2 * (k - 1) / 6) * s, (0.46 - 0.2 * k / 6) * s, 7, k % 2 ? bone : boneHi);
        prev = pt;
      }
      // ribs trailing behind the jaw arch
      for (let j = 0; j < 4; j++) {
        const zz = (-3.6 + j * 2.2) * s;
        let p0 = f.p(side * 2.7 * s, 0.5 * s, zz), p1 = f.p(side * 3.0 * s, 3.5 * s, zz), p2 = f.p(side * 1.7 * s, 6.4 * s, zz);
        limb(mb, p0, p1, 0.26 * s, 0.2 * s, 6, boneD);
        limb(mb, p1, p2, 0.2 * s, 0.13 * s, 6, bone);
      }
    }
    // spine and a whale skull crowning the gate
    limb(mb, f.p(0, 10.05 * s, -3.6 * s), f.p(0, 10.25 * s, 4.0 * s), 0.36 * s, 0.3 * s, 7, boneHi);
    for (let j = 0; j < 5; j++) {
      const zz = (-3.2 + j * 1.6) * s;
      f.box(mb, [0, 10.35 * s, zz], [0.5 * s, 0.24 * s, 0.35 * s], boneD);
    }
    mb.icosa(f.p(0, 10.45 * s, 4.5 * s), 1.05 * s, boneHi, { jitter: 0.12, scale: [0.85, 1.1, 1.5], rotY: yaw });
    f.box(mb, [-0.45 * s, 10.1 * s, 5.2 * s], [0.34 * s, 0.34 * s, 0.5 * s], col('#2b2524'));
    f.box(mb, [0.45 * s, 10.1 * s, 5.2 * s], [0.34 * s, 0.34 * s, 0.5 * s], col('#2b2524'));
    f.limb(mb, f.p(-0.45 * s, 9.6 * s, 5.1 * s), f.p(0.45 * s, 9.6 * s, 5.1 * s), 0.16 * s, 0.16 * s, 5, boneD);
  }

  function sunkenBell(mb, glowMb, x, y, z, yaw = 0, scale = 1) {
    const s = scale; const f = frame([x, y, z], yaw);
    for (const side of [-1, 1]) {
      f.box(mb, [side * 2.6 * s, 0.4 * s, 0], [1.0 * s, 0.8 * s, 1.3 * s], C.stone);
      f.limb(mb, [side * 2.6 * s, 0.8 * s, 0], [side * 2.25 * s, 7.2 * s, 0], 0.25 * s, 0.18 * s, 6, C.darkWood);
      f.limb(mb, [side * 2.6 * s, 1.0 * s, 0], [side * 1.05 * s, 6.25 * s, 0], 0.13 * s, 0.1 * s, 5, C.wood);
    }
    f.limb(mb, [-2.65 * s, 7.0 * s, 0], [2.65 * s, 7.0 * s, 0], 0.27 * s, 0.27 * s, 7, C.darkWood);
    f.box(mb, [0, 7.25 * s, 0], [2.1 * s, 0.32 * s, 0.65 * s], C.wood);
    const bellY = y + 5.2 * s;
    mb.cylinder([x, bellY - 0.95 * s, z], 1.12 * s, 0.38 * s, 1.85 * s, 10, col('#b97c2a'), { topColor: col('#e2b44c') });
    mb.cylinder([x, bellY - 1.08 * s, z], 1.2 * s, 1.12 * s, 0.2 * s, 10, col('#8d5c20'));
    mb.icosa([x, bellY - 1.12 * s, z], 0.3 * s, col('#e2b44c'), { jitter: 0.05 });
    mb.cylinder([x, bellY + 0.9 * s, z], 0.36 * s, 0.2 * s, 0.55 * s, 8, col('#6b4a2a'));
    limb(mb, [x, bellY + 1.3 * s, z], [x, y + 7.0 * s, z], 0.08 * s, 0.08 * s, 5, col('#3a2c22'));
    limb(mb, [x + 0.9 * s, y + 6.4 * s, z + 0.2 * s], [x + 1.35 * s, y + 1.7 * s, z + 0.4 * s], 0.055 * s, 0.05 * s, 4, col('#d8c8a4'));
    glowMb.icosa([x, bellY, z], 1.9 * s, [1.0, 0.68, 0.25, 0.24], { jitter: 0.05 });
    return { bell: [x, bellY, z] };
  }

  function crystalGrotto(mb, glowMb, x, y, z, yaw, scale = 1) {
    const s = scale; const f = frame([x, y, z], yaw); const rng = new TIDE.RNG(3371);
    const rocks = [col('#5f6e69'), col('#6f7d73'), col('#4f5e5e')];
    const chunks = [[-5.0, 1.8, -2.0, 4.1], [5.0, 2.0, -2.0, 4.3], [-4.3, 5.3, -1.6, 3.5], [4.3, 5.5, -1.6, 3.5], [0, 7.8, -2.6, 4.3], [-2.5, 3.4, -3.8, 3.5], [2.5, 3.6, -3.8, 3.5], [0, 4.9, -4.3, 4.7]];
    for (const [lx, ly, lz, rad] of chunks) mb.icosa(f.p(lx * s, ly * s, lz * s), rad * s, rng.pick(rocks), { rng, jitter: 0.24, scale: [1.08, 1.05, 1.0], rotY: rng.range(0, 3) });
    mb.icosa(f.p(0, 3.2 * s, -3.4 * s), 2.9 * s, col('#182a2c'), { rng, jitter: 0.1, scale: [1.0, 1.15, 0.75] });
    const gems = [[-2.3, 2.3, 0.6, 0.55, 1.4], [2.0, 2.9, 0.8, 0.48, 1.2], [0.2, 4.3, 0.3, 0.62, 1.7], [-3.9, 6.4, -0.4, 0.42, 1.0], [3.7, 6.8, -0.5, 0.5, 1.1], [0.7, 8.8, -1.0, 0.45, 1.25], [-1.5, 1.2, 1.1, 0.34, 0.9], [3.2, 1.4, 1.2, 0.3, 0.8]];
    for (const [lx, ly, lz, rad, hh] of gems) {
      const pos = f.p(lx * s, ly * s, lz * s);
      mb.octa(pos, rad * s, hh * s, rad * s, col('#5ff5e0'), 1.5);
    }
    glowMb.icosa(f.p(0, 3.5 * s, 0.3 * s), 2.6 * s, [0.2, 1.0, 0.86, 0.2], { jitter: 0.05 });
  }

  function standingStones(mb, glowMb, x, y, z, scale = 1, yaw = 0) {
    const s = scale; const f = frame([x, y, z], yaw); const rng = new TIDE.RNG(5519);
    const stones = [col('#8a8072'), col('#756c60'), col('#9a8f7f')];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.25, r = 7.6 * s;
      const lx = Math.cos(a) * r, lz = Math.sin(a) * r, h = (3.7 + rng.range(-0.5, 1.0)) * s;
      f.box(mb, [lx, h / 2, lz], [1.45 * s, h, 0.95 * s], rng.pick(stones), { rotY: -a + rng.range(-0.2, 0.2) });
      f.box(mb, [lx, h + 0.18 * s, lz], [1.75 * s, 0.42 * s, 1.15 * s], col('#5e5850'), { rotY: -a + 0.1 });
    }
    f.box(mb, [0, 1.5 * s, 0], [1.6 * s, 3.0 * s, 1.05 * s], col('#4e4944'));
    f.box(mb, [0, 1.75 * s, 0.55 * s], [0.52 * s, 1.25 * s, 0.08 * s], col('#ffb347'), { emissive: 1.5 });
    f.box(mb, [0, 3.15 * s, 0], [1.95 * s, 0.3 * s, 1.3 * s], col('#6d655c'));
    glowMb.icosa(f.p(0, 1.9 * s, 0.3 * s), 1.25 * s, [1.0, 0.65, 0.25, 0.28], { jitter: 0.05 });
  }

  function pearlClamMesh() {
    const mb = new TIDE.MeshBuilder();
    mb.cylinder([0, -0.55, 0], 1.25, 1.0, 0.75, 8, col('#4f6b70'), { topColor: col('#6f8a86') });
    mb.icosa([0, 0.18, 0], 0.92, col('#d9b8a8'), { jitter: 0.12, scale: [1.2, 0.28, 0.92] });
    mb.icosa([0, 0.46, -0.7], 0.84, col('#eccabd'), { jitter: 0.12, scale: [1.12, 0.22, 0.82] });
    mb.icosa([0, 0.66, 0], 0.4, col('#fff6da'), { jitter: 0.05, emissive: 1.35 });
    return mb;
  }
  function pearlGlowMesh() {
    const mb = new TIDE.MeshBuilder();
    mb.icosa([0, 0.68, 0], 0.95, [0.75, 0.95, 1.0, 0.28], { jitter: 0.04 });
    return mb;
  }

  function photoFrameMesh() {
    const mb = new TIDE.MeshBuilder();
    const gold = col('#ffcf57'), wood = col('#7c5238');
    for (const sx of [-2.2, 2.2]) mb.box([sx, 1.9, 0], [0.24, 3.8, 0.24], wood);
    mb.box([0, 3.9, 0], [4.85, 0.28, 0.28], wood);
    mb.box([0, 1.25, 0], [3.5, 0.16, 0.2], gold, { emissive: 0.7 });
    mb.box([0, 3.55, 0], [3.5, 0.16, 0.2], gold, { emissive: 0.7 });
    mb.box([-1.66, 2.4, 0], [0.16, 2.3, 0.2], gold, { emissive: 0.7 });
    mb.box([1.66, 2.4, 0], [0.16, 2.3, 0.2], gold, { emissive: 0.7 });
    mb.box([0, 4.12, 0], [0.9, 0.42, 0.26], col('#1d3652'));
    mb.box([0, 4.12, 0.15], [0.38, 0.3, 0.1], col('#bfe8e5'), { emissive: 0.8 });
    mb.tri([-2.2, 3.7, 0], [-2.2, 3.15, 0], [-3.15, 3.42, 0], C.coral);
    mb.tri([2.2, 3.7, 0], [2.2, 3.15, 0], [3.15, 3.42, 0], C.coral);
    return mb;
  }

  function dinghyMesh() {
    const mb = new TIDE.MeshBuilder();
    const zs = [-1.5, -0.8, 0, 0.8, 1.35], ws = [0.42, 0.7, 0.8, 0.64, 0.2], ds = [0.42, 0.38, 0.36, 0.4, 0.5], ks = [-0.12, -0.2, -0.24, -0.18, -0.05];
    const prof = (i, s) => [[s * 0.05, ks[i], zs[i]], [s * ws[i] * 0.75, ks[i] + 0.14, zs[i]], [s * ws[i], ds[i], zs[i]]];
    const pal = [col('#1a606c'), C.lightWood, C.cream];
    for (const s of [-1, 1]) for (let i = 0; i < zs.length - 1; i++) {
      const a = prof(i, s), b = prof(i + 1, s);
      for (let k = 0; k < 2; k++) mb.quad(a[k], b[k], b[k + 1], a[k + 1], pal[k]);
    }
    for (let i = 1; i < zs.length - 1; i++) {
      mb.quad([-ws[i] * 0.9, ds[i] - 0.08, zs[i]], [ws[i] * 0.9, ds[i] - 0.08, zs[i]], [ws[i + 1] * 0.9, ds[i + 1] - 0.08, zs[i + 1]], [-ws[i + 1] * 0.9, ds[i + 1] - 0.08, zs[i + 1]], i % 2 ? C.lightWood : C.wood);
    }
    mb.box([0, 0.48, -0.2], [1.25, 0.12, 0.32], C.darkWood);
    limb(mb, [0, 0.42, 0.35], [0, 2.5, 0.35], 0.06, 0.045, 5, C.darkWood);
    mb.tri([0, 2.45, 0.32], [0, 2.0, 0.32], [0, 2.22, -0.95], C.paper);
    mb.box([0.15, 0.78, -0.6], [0.42, 0.42, 0.42], col('#d9c6a4'), { rotY: 0.25 });
    return mb;
  }

  function marketStall(mb, x, y, z, yaw, scale = 1, opts = {}) {
    const f = frame([x, y, z], yaw); const s = scale;
    const a = typeof opts.a === 'string' ? col(opts.a) : (opts.a || C.coral);
    const b = typeof opts.b === 'string' ? col(opts.b) : (opts.b || C.cream);
    const wood = C.wood, dark = C.darkWood;
    for (const sx of [-1.4, 1.4]) for (const sz of [-0.85, 0.85]) f.limb(mb, [sx * s, 0, sz * s], [sx * s, 2.75 * s, sz * s], 0.1 * s, 0.08 * s, 5, dark);
    f.box(mb, [0, 0.85 * s, 0.45 * s], [2.9 * s, 0.75 * s, 0.85 * s], wood);
    f.box(mb, [0, 1.25 * s, 0.45 * s], [3.1 * s, 0.14 * s, 1.0 * s], C.lightWood);
    for (let i = 0; i < 4; i++) {
      const x0 = (-1.65 + i * 0.825) * s, x1 = x0 + 0.825 * s;
      const cc = i % 2 ? a : b;
      f.quad(mb, [x0, 2.95 * s, -1.15 * s], [x1, 2.95 * s, -1.15 * s], [x1, 2.35 * s, 1.15 * s], [x0, 2.35 * s, 1.15 * s], cc);
    }
    f.limb(mb, [-1.55 * s, 2.95 * s, -1.05 * s], [1.55 * s, 2.95 * s, -1.05 * s], 0.08 * s, 0.08 * s, 5, dark);
    // produce and wares on the counter
    const fruits = [col('#e65c47'), col('#ffc857'), col('#6fb35a'), col('#f59b3c')];
    for (let i = 0; i < 6; i++) {
      const px = (-1.0 + (i % 3) * 0.95) * s, pz = (0.25 + (i > 2 ? 0.45 : 0)) * s;
      mb.icosa(f.p(px, 1.45 * s, pz), 0.2 * s, fruits[i % fruits.length], { jitter: 0.1 });
    }
    f.box(mb, [-1.1 * s, 0.35 * s, -0.9 * s], [0.8 * s, 0.7 * s, 0.8 * s], wood);
    f.box(mb, [1.15 * s, 0.32 * s, -0.85 * s], [0.9 * s, 0.64 * s, 0.9 * s], C.lightWood);
  }

  function lampPost(mb, x, y, z, scale = 1, glowMb = null) {
    const s = scale;
    mb.cylinder([x, y, z], 0.32 * s, 0.24 * s, 0.4 * s, 6, C.darkStone);
    limb(mb, [x, y + 0.3 * s, z], [x, y + 3.5 * s, z], 0.09 * s, 0.07 * s, 5, C.darkWood);
    limb(mb, [x, y + 3.45 * s, z], [x + 0.7 * s, y + 3.75 * s, z], 0.06 * s, 0.05 * s, 5, C.darkWood);
    mb.box([x + 0.7 * s, y + 3.45 * s, z], [0.36 * s, 0.46 * s, 0.36 * s], C.window, { emissive: 1.55 });
    mb.box([x + 0.7 * s, y + 3.72 * s, z], [0.46 * s, 0.12 * s, 0.46 * s], C.darkWood);
    if (glowMb) glowMb.icosa([x + 0.7 * s, y + 3.45 * s, z], 0.4 * s, [1.0, 0.58, 0.22, 0.7], { jitter: 0.04 });
  }

  // ---------- Sky furniture and distant silhouettes ----------
  function cloud(mb, x, y, z, scale, rng) {
    const white = col('#ffe4d0'), pink = col('#f4b7a8'), warm = col('#ffd3a6');
    const n = rng.int(4, 6);
    for (let i = 0; i < n; i++) {
      const ox = rng.range(-2.6, 2.6) * scale, oz = rng.range(-1.1, 1.1) * scale;
      const rad = rng.range(1.1, 2.0) * scale;
      const cc = rng.pick([white, pink, warm]);
      mb.icosa([x + ox, y + rng.range(-0.25, 0.45) * scale, z + oz], rad, cc, {
        rng, jitter: 0.16, scale: [1.75, 0.62, 1.05], rotY: rng.range(0, 3), emissive: 0.22,
      });
    }
  }

  function seaStack(mb, x, z, height, rng, tone = C.rock) {
    let y = -4;
    const tiers = 3 + Math.floor(height / 16);
    let r = height * 0.28 + 3;
    for (let i = 0; i < tiers; i++) {
      const h = (height / tiers) * rng.range(0.8, 1.2);
      const rr = r * rng.range(0.78, 1.05);
      mb.cylinder([x + rng.range(-2, 2), y, z + rng.range(-2, 2)], rr, rr * rng.range(0.68, 0.9), h, 7, TIDE.scaleColor(tone, rng.range(0.85, 1.1)), { rotY: rng.range(0, 3) });
      y += h * 0.88;
      r *= 0.72;
    }
    mb.icosa([x, y + 0.4, z], r * 1.35, tone, { rng, jitter: 0.28, scale: [1.1, 0.8, 1.0] });
    mb.icosa([x + rng.range(-1, 1), y + 0.2, z + rng.range(-1, 1)], r * 1.25, C.grass, { rng, jitter: 0.2, scale: [1.1, 0.45, 1.0] });
  }

  function birdMesh() {
    const mb = new TIDE.MeshBuilder();
    const dark = col('#243642'), light = col('#f2e5cc');
    mb.tri([0, 0, 0.45], [-1.5, 0.15, -0.15], [0, 0, -0.35], dark);
    mb.tri([0, 0, 0.45], [0, 0, -0.35], [1.5, 0.15, -0.15], dark);
    mb.tri([0, 0.08, 0.5], [0, 0.12, -0.2], [0.16, -0.04, 0.1], light);
    return mb;
  }

  function messageBottleMesh() {
    const mb = new TIDE.MeshBuilder();
    const glass = col('#2b9a8b'), glass2 = col('#9ef8e4'), cork = col('#c99b54'), paper = col('#fff1cf');
    mb.cylinder([0, 0, 0], 0.17, 0.22, 0.68, 7, glass, { topColor: glass2, emissive: 0.28 });
    mb.cylinder([0, 0.68, 0], 0.09, 0.09, 0.22, 6, glass, { topColor: glass2 });
    mb.cylinder([0, 0.9, 0], 0.12, 0.12, 0.12, 6, cork);
    mb.box([0, 0.36, -0.08], [0.23, 0.34, 0.04], paper, { rotY: 0.2 });
    return mb;
  }

  function captainMesh(pose = 'helm') {
    const mb = new TIDE.MeshBuilder();
    townsfolk(mb, {
      scale: 1.22, coat: '#ff9a2e', trim: '#1b6b80', pants: '#19384f', skin: '#e2ad82', hair: '#5b3520',
      hat: 'tricorn', hatColor: '#153753', satchel: '#7c4b2c', pose: pose === 'wave' ? 'wave' : (pose === 'helm' ? 'helm' : 'hold'),
    });
    mb.box([0, 1.98, 0.02], [0.64, 0.16, 0.54], col('#ff4f36'));
    return mb;
  }

  function captainScarfMesh() {
    const mb = new TIDE.MeshBuilder();
    const c = col('#ff4f36'), c2 = col('#ffd05a');
    mb.tri([0, 0, 0], [1.25, 0.12, -0.55], [0.18, 0.26, 0.05], c);
    mb.tri([0, 0, 0], [1.25, 0.12, -0.55], [0.55, -0.05, -0.35], c2);
    mb.tri([0, -0.02, 0], [1.55, -0.08, -0.95], [0.6, 0.16, -0.45], c);
    return mb;
  }

  function gliderMesh() {
    const mb = new TIDE.MeshBuilder();
    const wingA = col('#ffd24a'), wingB = col('#ff7d52'), wingC = col('#3fd4c2'), frame = col('#1f3a4a'), bar = col('#f4e8d2');
    const nose = [0, 0.2, 3.0], ltip = [-5.2, 0.1, -1.8], rtip = [5.2, 0.1, -1.8], tail = [0, 0.15, -1.2];
    mb.tri(nose, ltip, tail, wingA); mb.tri(nose, tail, rtip, wingA);
    mb.tri([-2.2, 0.18, -0.1], [-5.2, 0.1, -1.8], [-2.6, 0.16, -0.9], wingB);
    mb.tri([2.2, 0.18, -0.1], [2.6, 0.16, -0.9], [5.2, 0.1, -1.8], wingB);
    mb.tri([-0.8, 0.2, 1.2], [-1.7, 0.16, -0.5], [-0.7, 0.16, -0.5], wingC);
    mb.tri([0.8, 0.2, 1.2], [0.7, 0.16, -0.5], [1.7, 0.16, -0.5], wingC);
    limb(mb, nose, tail, 0.09, 0.06, 5, frame);
    limb(mb, ltip, [0, 0.12, -0.5], 0.06, 0.05, 4, frame);
    limb(mb, rtip, [0, 0.12, -0.5], 0.06, 0.05, 4, frame);
    limb(mb, [-1.6, 0.0, -0.4], [1.6, 0.0, -0.4], 0.07, 0.06, 5, bar);
    for (const sx of [-0.65, 0.65]) limb(mb, [sx, 0.0, -0.4], [sx * 0.5, -1.75, 0.05], 0.05, 0.04, 4, frame);
    townsfolk(mb, {
      scale: 0.95, ox: 0, oy: -2.55, oz: 0.05, coat: '#ff9a2e', trim: '#1b6b80', pants: '#19384f',
      skin: '#e2ad82', hair: '#5b3520', hat: 'tricorn', hatColor: '#153753', pose: 'wave',
    });
    mb.tri([0.25, -1.1, 0.05], [1.2, -1.25, -0.45], [0.35, -1.25, 0.1], col('#ff4f36'));
    limb(mb, [-1.2, -1.15, -0.3], [1.2, -1.15, -0.3], 0.06, 0.05, 5, bar);
    return mb;
  }

  function whaleMesh() {
    const mb = new TIDE.MeshBuilder();
    const body = col('#2e5870'), belly = col('#cfe1dd'), fin = col('#1e4058');
    mb.icosa([0, 0, 0], 2.3, body, { jitter: 0.07, scale: [1.15, 0.72, 2.5] });
    mb.icosa([0, -0.55, 0.2], 1.8, belly, { jitter: 0.06, scale: [1.0, 0.5, 2.2] });
    mb.icosa([0, 0.2, 4.8], 1.0, body, { jitter: 0.08, scale: [1.0, 0.85, 1.25] });
    mb.icosa([0, 0.3, -5.3], 1.15, body, { jitter: 0.1, scale: [0.85, 0.55, 1.2] });
    mb.tri([0, 0.3, -5.7], [-2.4, 0.8, -7.4], [0, 0.4, -6.6], fin);
    mb.tri([0, 0.3, -5.7], [0, 0.4, -6.6], [2.4, 0.8, -7.4], fin);
    mb.tri([-1.8, -0.3, 1.6], [-4.2, -0.8, 0.4], [-1.8, -0.3, 0.2], fin);
    mb.tri([1.8, -0.3, 1.6], [1.8, -0.3, 0.2], [4.2, -0.8, 0.4], fin);
    mb.tri([0, 1.4, -1.2], [0, 2.6, -2.0], [0, 1.3, -2.4], fin);
    mb.icosa([-1.05, 0.35, 3.75], 0.14, col('#0c1d27'), { jitter: 0.02 });
    mb.icosa([1.05, 0.35, 3.75], 0.14, col('#0c1d27'), { jitter: 0.02 });
    return mb;
  }

  TIDE.Models = {
    limb, frame, palmTree, roundTree, pineTree, bush, rock, cottage, dock, mailbox,
    buildEnvelopeMesh, lighthouse, windmillTower, windmillBlades, shrine, crystalMesh,
    shipwreck, buoy, ringMesh, ringGlowMesh, pillarMesh, boat, cloud, seaStack, birdMesh, C,
    townsfolk, harborCrane, watchtower, seaArch, whaleboneGate, sunkenBell, crystalGrotto,
    standingStones, pearlClamMesh, pearlGlowMesh, photoFrameMesh, dinghyMesh, marketStall, lampPost,
    messageBottleMesh, captainMesh, captainScarfMesh, gliderMesh, whaleMesh,
  };
})();
