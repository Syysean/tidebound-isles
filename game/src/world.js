// Tidebound Isles — the seeded archipelago: five islands, their landmarks, docks,
// sailing lanes, ring course and every coordinate the game and map share.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const { M4, rgba, TAU, clamp, lerp, smoothstep, fbm2, wrapAngle, RNG } = TIDE;
  const Models = TIDE.Models;
  const C = Models.C;
  const col = (h, a = 1, m = 1) => rgba(h, a, m);

  const ISLAND_DEFS = [
    {
      id: 'lantern', name: 'Lantern Cay', epithet: 'Where every voyage begins',
      center: [0, 0], radius: 44, maxH: 11, seed: 101,
      shape: [0.13, 0.4, 0.08, 1.3, 0.05, 0.9],
      hills: [{ dx: -14, dz: -22, h: 6.8, sigma: 13 }, { dx: 9, dz: 4, h: 3.0, sigma: 14 }, { dx: 23, dz: -5, h: 2.2, sigma: 10 }],
      harborAngle: 1.16, biome: 'lantern',
    },
    {
      id: 'windmill', name: 'Windmill Rise', epithet: 'Golden fields above the tide',
      center: [-190, -70], radius: 56, maxH: 22, seed: 202,
      shape: [0.14, 1.1, 0.08, 0.2, 0.05, 2.4],
      hills: [{ dx: -10, dz: -20, h: 9.0, sigma: 16 }, { dx: 18, dz: 11, h: 3.0, sigma: 13 }, { dx: -47, dz: -4, h: 4.5, sigma: 10 }],
      harborAngle: 0.35, biome: 'windmill',
      wheat: [{ dx: 4, dz: 17, r: 11 }, { dx: 26, dz: -4, r: 8 }],
    },
    {
      id: 'ember', name: 'Emberpeak', epithet: 'The mountain that remembers fire',
      center: [160, -160], radius: 58, maxH: 34, seed: 303,
      shape: [0.15, 2.1, 0.07, 1.1, 0.04, 0.2],
      hills: [{ dx: 0, dz: -12, h: 12.0, sigma: 24 }],
      harborAngle: 2.2, biome: 'ember', volcano: true,
    },
    {
      id: 'shrine', name: 'Shrine of Tides', epithet: 'An old prayer in the salt wind',
      center: [220, 100], radius: 42, maxH: 15, seed: 404,
      shape: [0.12, 0.8, 0.07, 2.6, 0.04, 1.7],
      hills: [{ dx: 0, dz: -14, h: 5.8, sigma: 11 }, { dx: -16, dz: 6, h: 2.4, sigma: 10 }],
      harborAngle: 2.45, biome: 'shrine',
    },
    {
      id: 'wreck', name: "Wreckers' Rest", epithet: 'A galleon and her secrets, beached',
      center: [-155, 195], radius: 50, maxH: 14, seed: 505,
      shape: [0.14, 1.7, 0.08, 0.6, 0.05, 2.8],
      hills: [{ dx: 5, dz: -8, h: 4.5, sigma: 15 }, { dx: -18, dz: 18, h: 3.0, sigma: 10 }, { dx: -36, dz: -30, h: 4.2, sigma: 10 }],
      harborAngle: -0.9, biome: 'wreck',
    },
  ];

  // Main landmark local offsets (dx, dz from the island centre), plus extra beacons.
  const LANDMARK_LOCAL = {
    lantern: { dx: -18, dz: -24 },
    windmill: { dx: -10, dz: -20 },
    ember: { dx: 0, dz: -12 },
    shrine: { dx: 0, dz: -14 },
    wreck: { dx: -18, dz: 20 },
  };
  const BEACON_LOCAL = {
    windmill: { dx: -47, dz: -4 },
    wreck: { dx: -36, dz: -30 },
  };
  // Round-3 small-sight clearings (dx, dz, footprint radius), kept free of trees/rocks.
  const R3_SIGHT_LOCAL = {
    lantern: [[25, -15, 12], [-29, 29, 12]],
    windmill: [[-13, 47, 12], [-36, -36, 12]],
    ember: [[58, 0, 12], [-40, 0, 12]],
    shrine: [[-8, 31, 12], [-30, -18, 12]],
    wreck: [[47, 13, 12], [0, 45, 12]],
  };

  function radiusAt(is, theta) {
    const s = is.shape;
    return is.radius * (1 + s[0] * Math.sin(3 * theta + s[1]) + s[2] * Math.sin(5 * theta + s[3]) + s[4] * Math.sin(2 * theta + s[5]));
  }
  function heightAt(is, x, z) {
    const dx = x - is.center[0], dz = z - is.center[1];
    const r = Math.hypot(dx, dz);
    const theta = Math.atan2(dz, dx);
    const R = radiusAt(is, theta);
    const t = r / R;
    if (t >= 1.16) return -5.5 - (t - 1.16) * 12;
    if (t > 1) return -5.5 * Math.pow((t - 1) / 0.16, 1.2);
    let h = is.maxH * Math.pow(1 - t * t, 1.25);
    const taper = 1 - smoothstep(0.78, 1.0, t);
    for (const hill of is.hills) {
      const ddx = dx - hill.dx, ddz = dz - hill.dz;
      h += hill.h * Math.exp(-(ddx * ddx + ddz * ddz) / (2 * hill.sigma * hill.sigma)) * taper;
    }
    h += (fbm2(dx * 0.07 + is.seed, dz * 0.07 + is.seed, is.seed, 3) - 0.5) * 2.2 * (1 - t);
    if (is.volcano) {
      const cx = 0, cz = -12;
      const dr = Math.hypot(dx - cx, dz - cz);
      h -= 9.5 * Math.exp(-(dr * dr) / (2 * 7.5 * 7.5));
    }
    return Math.max(h, -0.08);
  }
  function localToWorld(is, dx, dz) {
    return { x: is.center[0] + dx, z: is.center[1] + dz };
  }
  function polarPoint(is, theta, t) {
    const R = radiusAt(is, theta);
    return { x: is.center[0] + Math.cos(theta) * R * t, z: is.center[1] + Math.sin(theta) * R * t, R };
  }
  function facingYaw(theta) { return Math.PI / 2 - theta; }

  // Layout: docks, harbours, landmark spots, ring course.
  function buildLayout(islands) {
    const map = {};
    for (const is of islands) {
      const theta = is.harborAngle;
      const dir = [Math.cos(theta), Math.sin(theta)];
      const R = radiusAt(is, theta);
      const shore = polarPoint(is, theta, 0.94);
      const end = polarPoint(is, theta, 1.17);
      const boatStart = polarPoint(is, theta, 1.29);
      const heading = Math.atan2(-dir[0], -dir[1]);
      const lm = localToWorld(is, LANDMARK_LOCAL[is.id].dx, LANDMARK_LOCAL[is.id].dz);
      const landmarkY = heightAt(is, lm.x, lm.z);
      map[is.id] = {
        harbor: { theta, dir, R, shore, end, boatStart, heading },
        landmark: { x: lm.x, y: landmarkY, z: lm.z },
        landmarkY,
      };
      if (BEACON_LOCAL[is.id]) {
        const b = localToWorld(is, BEACON_LOCAL[is.id].dx, BEACON_LOCAL[is.id].dz);
        map[is.id].beacon = { x: b.x, z: b.z, y: heightAt(is, b.x, b.z) };
      }
    }
    return map;
  }

  function makeTerrainColor(is, cx, cz, ny, avgY) {
    const dx = cx - is.center[0], dz = cz - is.center[1];
    const theta = Math.atan2(dz, dx);
    const R = radiusAt(is, theta);
    const t = Math.hypot(dx, dz) / R;
    const n = fbm2(cx * 0.12 + is.seed, cz * 0.12 - is.seed, is.seed, 2);
    const facet = TIDE.hash2(Math.floor(cx * 1.7), Math.floor(cz * 1.7), is.seed + 41);
    const jitter = 0.78 + n * 0.20 + facet * 0.22;
    let hex, emissive = 0;
    if (is.volcano) {
      const dr = Math.hypot(dx, dz + 12);
      const ang = Math.atan2(dz + 12, dx);
      const onFlow = dr > 5 && dr < 34 && (Math.abs(wrapAngle(ang - 0.7)) < 0.085 + 0.025 * Math.sin(dr * 0.4) || Math.abs(wrapAngle(ang - 2.75)) < 0.08);
      if (dr < 8.5 || onFlow) {
        const hot = n > 0.5 ? '#ffb03a' : '#ff6a1f';
        return { c: rgba(hot, 1, hot === '#ffb03a' ? 1.9 : 1.5), e: 1.65 };
      }
    }
    if (t > 0.93 && avgY < 1.8) hex = '#d6b27c';
    else if (ny < 0.68) hex = is.biome === 'ember' ? '#322a2f' : is.biome === 'shrine' ? '#586b63' : '#756257';
    else if (avgY < 0.55) hex = is.biome === 'ember' ? '#50413e' : '#dab77e';
    else if (avgY > is.maxH * 0.74) hex = is.biome === 'ember' ? '#4a3a42' : is.biome === 'shrine' ? '#a8b29e' : '#ab957e';
    else {
      const palettes = {
        lantern: ['#1f9a4d', '#4fc864'], windmill: ['#9ab82e', '#dce04c'], ember: ['#5a403d', '#7a5548'],
        shrine: ['#188a70', '#44c79c'], wreck: ['#6f9940', '#a0c95a'],
      };
      const p = palettes[is.biome] || palettes.lantern;
      hex = n > 0.55 ? p[1] : p[0];
      if (is.wheat) {
        for (const wf of is.wheat) {
          if (Math.hypot(dx - wf.dx, dz - wf.dz) < wf.r) { hex = n > 0.45 ? '#d8b455' : '#e8c866'; break; }
        }
      }
    }
    const c = rgba(hex, 1, jitter);
    return { c, e: emissive };
  }

  function buildTerrain(mb, is) {
    const rings = [0, 0.06, 0.13, 0.21, 0.3, 0.39, 0.48, 0.57, 0.66, 0.74, 0.81, 0.87, 0.92, 0.955, 0.98, 1.0, 1.025, 1.06, 1.11, 1.16];
    const SEG = 72;
    const grid = [];
    for (let k = 0; k < rings.length; k++) {
      const ring = [];
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * TAU;
        const R = radiusAt(is, a);
        const rr = R * rings[k];
        const x = is.center[0] + Math.cos(a) * rr, z = is.center[1] + Math.sin(a) * rr;
        ring.push([x, heightAt(is, x, z), z]);
      }
      grid.push(ring);
    }
    for (let k = 0; k < rings.length - 1; k++) {
      for (let j = 0; j < SEG; j++) {
        const a = grid[k][j], b = grid[k][(j + 1) % SEG], c = grid[k + 1][(j + 1) % SEG], d = grid[k + 1][j];
        if (k === 0) {
          if (a[1] < -0.01 && c[1] < -0.01 && d[1] < -0.01) continue;
          const cx = (a[0] + c[0] + d[0]) / 3, cz = (a[2] + c[2] + d[2]) / 3, cy = (a[1] + c[1] + d[1]) / 3;
          const ny = slopeNY(is, cx, cz);
          const cc = makeTerrainColor(is, cx, cz, ny, cy);
          mb.tri(a, c, d, cc.c, cc.e);
        } else {
          const cx = (a[0] + b[0] + c[0] + d[0]) / 4, cz = (a[2] + b[2] + c[2] + d[2]) / 4, cy = (a[1] + b[1] + c[1] + d[1]) / 4;
          const ny = slopeNY(is, cx, cz);
          const cc = makeTerrainColor(is, cx, cz, ny, cy);
          mb.tri(a, b, c, cc.c, cc.e);
          mb.tri(a, c, d, cc.c, cc.e);
        }
      }
    }
  }

  function slopeNY(is, x, z) {
    const e = 1.5;
    const hx = (heightAt(is, x + e, z) - heightAt(is, x - e, z)) / (2 * e);
    const hz = (heightAt(is, x, z + e) - heightAt(is, x, z - e)) / (2 * e);
    return 1 / Math.sqrt(1 + hx * hx + hz * hz);
  }

  function buildFoam(mb, is) {
    const SEG = 96;
    const bands = [[0.955, 0.0, 0.0], [0.988, 0.64, 0.1], [1.02, 0.38, 0.1], [1.075, 0.0, 0.04]];
    for (let j = 0; j < SEG; j++) {
      const a0 = (j / SEG) * TAU, a1 = ((j + 1) / SEG) * TAU;
      for (let b = 0; b < bands.length - 1; b++) {
        const t0 = bands[b][0], t1 = bands[b + 1][0];
        const al0 = bands[b][1], al1 = bands[b + 1][1];
        const p = (a, t, al) => {
          const R = radiusAt(is, a);
          return [is.center[0] + Math.cos(a) * R * t, 0.11, is.center[1] + Math.sin(a) * R * t, 0.92, 0.89, 0.8, al];
        };
        const q0 = p(a0, t0, al0), q1 = p(a1, t0, al0), q2 = p(a1, t1, al1), q3 = p(a0, t1, al1);
        // MeshBuilder.quad takes a colour array, so feed vertex colours through manual triangles here.
        mb.tri(q0.slice(0, 3), q1.slice(0, 3), q2.slice(0, 3), [q0[3], q0[4], q0[5], al0]);
        mb.tri(q0.slice(0, 3), q2.slice(0, 3), q3.slice(0, 3), [q0[3], q0[4], q0[5], al1]);
        if (al1 > 0.05) {
          const q4 = p(a0, (t0 + t1) / 2, (al0 + al1) * 0.4);
          const q5 = p(a1, (t0 + t1) / 2, (al0 + al1) * 0.4);
          mb.tri(q0.slice(0, 3), q5.slice(0, 3), q4.slice(0, 3), [0.95, 0.9, 0.82, al1 * 0.6]);
        }
      }
    }
  }

  function isExcluded(is, x, z, list, extra = 0) {
    for (const e of list) if (Math.hypot(x - e.x, z - e.z) < e.r + extra) return true;
    return false;
  }

  function buildIslandProps(mb, is, layout, excl) {
    const rng = new RNG(is.seed * 7919 + 13);
    const safe = (tmin, tmax, hmin, radius, extra = 0) => {
      for (let tries = 0; tries < 40; tries++) {
        const a = rng.range(0, TAU), t = rng.range(tmin, tmax);
        const p = polarPoint(is, a, t);
        const h = heightAt(is, p.x, p.z);
        if (h < hmin) continue;
        if (isExcluded(is, p.x, p.z, excl.concat(radius), extra)) continue;
        return { x: p.x, z: p.z, y: h, a };
      }
      return null;
    };
    const counts = {
      lantern: { palm: 15, round: 10, pine: 0, bush: 20, rock: 8 },
      windmill: { palm: 3, round: 14, pine: 2, bush: 16, rock: 6 },
      ember: { palm: 0, round: 0, pine: 4, bush: 0, rock: 26 },
      shrine: { palm: 2, round: 5, pine: 14, bush: 12, rock: 8 },
      wreck: { palm: 10, round: 7, pine: 2, bush: 14, rock: 12 },
    }[is.id];
    for (let i = 0; i < counts.palm; i++) {
      const p = safe(0.52, 0.93, 0.65, 2.2);
      if (p) Models.palmTree(mb, p.x, p.y - 0.1, p.z, rng.range(0.78, 1.3), rng, is.biome === 'ember' ? { trunk: '#4e3a32', leafA: '#5e5a3a', leafB: '#777049' } : {});
    }
    for (let i = 0; i < counts.round; i++) {
      const p = safe(0.2, 0.82, 1.6, 2.0);
      if (p) Models.roundTree(mb, p.x, p.y - 0.15, p.z, rng.range(0.8, 1.25), rng, is.biome === 'windmill' ? { leaves: ['#7da447', '#a4bc55', '#5e8a45'] } : {});
    }
    for (let i = 0; i < counts.pine; i++) {
      const p = safe(0.22, 0.82, 1.2, 2.0);
      if (p) Models.pineTree(mb, p.x, p.y - 0.1, p.z, rng.range(0.8, 1.25), rng, is.biome === 'ember' ? { leaves: ['#4a4d3b', '#5a5442', '#3d4034'] } : {});
    }
    for (let i = 0; i < counts.bush; i++) {
      const p = safe(0.3, 0.9, 0.4, 1.0);
      if (p) Models.bush(mb, p.x, p.y, p.z, rng.range(0.7, 1.3), rng);
    }
    for (let i = 0; i < counts.rock; i++) {
      const p = safe(0.15, 0.94, 0.1, 1.3);
      if (p) Models.rock(mb, p.x, p.y - 0.05, p.z, rng.range(0.55, 1.7) * (is.biome === 'ember' ? 1.25 : 1), rng, is.biome === 'ember' ? col('#3e3438') : TIDE.Models.C.rock);
    }
    if (is.id === 'windmill') {
      for (let i = 0; i < 5; i++) {
        const p = safe(0.35, 0.8, 1.4, 3.0);
        if (p) {
          const c = col('#e2bd58');
          mb.cone([p.x, p.y, p.z], 1.25, 1.7, 8, c);
          mb.cylinder([p.x, p.y + 0.1, p.z], 1.3, 1.3, 0.25, 8, col('#c9a44a'));
        }
      }
    }
    if (is.id === 'ember') {
      // Obsidian spires ringing the crater.
      const vx = is.center[0], vz = is.center[1] - 12;
      for (let i = 0; i < 9; i++) {
        const a = rng.range(0, TAU), r = rng.range(8.5, 15);
        const x = vx + Math.cos(a) * r, z = vz + Math.sin(a) * r;
        const h = heightAt(is, x, z);
        const hh = rng.range(2.0, 5.0);
        mb.cylinder([x, h - 0.2, z], rng.range(0.7, 1.4), 0.08, hh, 5, col('#32272c'), { rotY: rng.range(0, 3) });
      }
    }
    if (is.id === 'shrine') {
      // mossy standing stones along the path to the shrine
      for (let i = 0; i < 8; i++) {
        const p = polarPoint(is, is.harborAngle + rng.range(-0.4, 0.4), rng.range(0.58, 0.8));
        const y = heightAt(is, p.x, p.z);
        mb.box([p.x, y + 1.0, p.z], [0.8, 2.2, 0.7], col('#89988a'), { rotY: rng.range(0, 3) });
      }
    }
  }

  function buildHarborProps(mb, is, layout) {
    const h = layout.harbor;
    const length = h.R * 0.24;
    Models.dock(mb, [h.shore.x, 0, h.shore.z], h.dir, length, { deckY: 1.15 });
    // end platform
    const ex = h.end.x, ez = h.end.z;
    mb.box([ex, 1.09, ez], [3.8, 0.2, 3.8], col('#c08a58'), { rotY: Math.PI / 2 - h.theta });
    // crate and barrel dressing at far end
    mb.box([ex - h.dir[0] * 1.2 + h.dir[1] * 1.1, 1.5, ez - h.dir[1] * 1.2 - h.dir[0] * 1.1], [0.9, 0.9, 0.9], col('#9b6a45'), { rotY: h.theta });
    mb.cylinder([ex + h.dir[1] * 1.1, 1.18, ez - h.dir[0] * 1.1], 0.42, 0.42, 0.8, 8, col('#7e5639'));
    return { deckY: 1.3 };
  }

  function buildCottages(mb, is, layout) {
    const h = layout.harbor;
    if (is.id === 'lantern') {
      const spots = [[-0.35, 0.81, 0.95], [0.26, 0.78, 0.9], [0.5, 0.8, 0.8], [-0.56, 0.84, 0.72]];
      for (const [da, t, sc] of spots) {
        const a = h.theta + da; const p = polarPoint(is, a, t);
        const y = heightAt(is, p.x, p.z) - 0.2;
        Models.cottage(mb, p.x, y, p.z, facingYaw(a) + (da < 0 ? 0.1 : -0.1), sc, { wall: '#fff0cc', roof: da > 0.3 ? '#ff5a3c' : '#e0442e' });
      }
    }
    if (is.id === 'windmill') {
      const spots = [[-0.36, 0.82, 0.9], [0.24, 0.8, 0.85], [0.45, 0.77, 0.78]];
      for (const [da, t, sc] of spots) {
        const a = h.theta + da; const p = polarPoint(is, a, t);
        const y = heightAt(is, p.x, p.z) - 0.2;
        Models.cottage(mb, p.x, y, p.z, facingYaw(a), sc, { wall: '#fff0c2', roof: da < 0 ? '#ffbe30' : '#f0a41a' });
      }
    }
    if (is.id === 'wreck') {
      const a = h.theta - 0.55; const p = polarPoint(is, a, 0.75);
      Models.cottage(mb, p.x, heightAt(is, p.x, p.z) - 0.25, p.z, facingYaw(a), 0.72, { wall: '#ecd6aa', roof: '#a85e30' });
    }
    if (is.id === 'ember') {
      const spots = [[-0.32, 0.8, 0.82], [0.36, 0.78, 0.78]];
      for (const [da, t, sc] of spots) {
        const a = h.theta + da; const p = polarPoint(is, a, t);
        Models.cottage(mb, p.x, heightAt(is, p.x, p.z) - 0.2, p.z, facingYaw(a), sc, { wall: '#7a4a3a', roof: '#c14a2e' });
      }
    }
    if (is.id === 'shrine') {
      const spots = [[-0.32, 0.8, 0.82], [0.32, 0.78, 0.78]];
      for (const [da, t, sc] of spots) {
        const a = h.theta + da; const p = polarPoint(is, a, t);
        Models.cottage(mb, p.x, heightAt(is, p.x, p.z) - 0.2, p.z, facingYaw(a), sc, { wall: '#e6f2dd', roof: '#17978f' });
      }
    }
  }

  function buildHarborLife(mb, is, layout, glowMb) {
    const h = layout.harbor;
    const palettes = {
      lantern: [['#e75d47', '#f4e8d2'], ['#2b8a9c', '#ffd15c']],
      windmill: [['#d9a441', '#f4e8d2']],
      ember: [['#7a3e35', '#e2bd58']],
      shrine: [['#2f8f86', '#f4e8d2']],
      wreck: [['#8a5a3c', '#e2bd58']],
    }[is.id];
    const stallAngles = is.id === 'lantern' ? [-0.17, 0.17] : [-0.16];
    stallAngles.forEach((da, i) => {
      const a = h.theta + da, p = polarPoint(is, a, 0.895);
      const y = heightAt(is, p.x, p.z) - 0.05;
      const pal = palettes[i % palettes.length];
      Models.marketStall(mb, p.x, y, p.z, facingYaw(a), 0.82, { a: pal[0], b: pal[1] });
    });
    // Warm dock lamps (the additive halo makes the harbour read at dusk-like angles too).
    const lampSpots = is.id === 'lantern' ? [[3.0, -1.25], [8.4, -1.25], [4.8, 1.25]] : [[3.2, -1.25], [Math.min(8.5, h.R * 0.18), 1.25]];
    for (const [along, side] of lampSpots) {
      const p = dockPos(layout, along, side, 1.15);
      Models.lampPost(mb, p.x, p.y, p.z, 0.82, glowMb);
    }
    // Cargo piles at the shore end of the dock.
    const rng = new RNG(is.seed * 31 + 7);
    for (let i = 0; i < 4; i++) {
      const a = h.theta + (i % 2 ? 0.09 : -0.09), p = polarPoint(is, a, 0.91 + i * 0.006);
      const y = heightAt(is, p.x, p.z);
      if (i % 2) mb.box([p.x, y + 0.38, p.z], [0.85, 0.85, 0.85], i % 3 ? C.wood : C.lightWood, { rotY: rng.range(0, 3) });
      else mb.cylinder([p.x, y, p.z], 0.42, 0.42, 0.9, 8, C.wood, { topColor: C.lightWood });
    }
    // A small flag pole on the quay.
    const fp = polarPoint(is, h.theta - 0.11, 0.925);
    const fy = heightAt(is, fp.x, fp.z);
    Models.limb(mb, [fp.x, fy, fp.z], [fp.x, fy + 5.6, fp.z], 0.09, 0.06, 5, C.darkWood);
    mb.tri([fp.x, fy + 5.5, fp.z], [fp.x, fy + 4.6, fp.z], [fp.x + 1.7, fy + 5.05, fp.z], C.coral);
    mb.tri([fp.x, fy + 5.5, fp.z], [fp.x + 1.7, fy + 5.05, fp.z], [fp.x, fy + 5.0, fp.z], C.gold);
  }

  function pennantString(mb, x1, y1, z1, x2, y2, z2, n, colors) {
    Models.limb(mb, [x1, y1, z1], [x2, y2, z2], 0.055, 0.04, 4, C.darkWood);
    const dx = x2 - x1, dz = z2 - z1, dl = Math.hypot(dx, dz) || 1;
    const nx = -dz / dl, nz = dx / dl;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = lerp(x1, x2, t), z = lerp(z1, z2, t);
      const y = lerp(y1, y2, t) - Math.sin(Math.PI * t) * 0.42;
      const c = colors[i % colors.length];
      mb.tri([x - nx * 0.30, y, z - nz * 0.30], [x + nx * 0.30, y, z + nz * 0.30], [x, y - 0.62, z], c);
    }
  }

  function buildHarborDensity(mb, is, layout, glowMb, world) {
    const h = layout.harbor, rng = new RNG(is.seed * 97 + 3);
    // Extra crate/barrel stacks for a working-quay silhouette.
    for (let i = 0; i < 4; i++) {
      const a = h.theta + (i % 2 ? 0.075 : -0.075), p = polarPoint(is, a, 0.925 + i * 0.006);
      const y = heightAt(is, p.x, p.z);
      if (i % 2) mb.box([p.x, y + 0.32, p.z], [0.75, 0.75, 0.75], i % 3 ? C.wood : C.lightWood, { rotY: rng.range(0, 3) });
      else mb.cylinder([p.x, y, p.z], 0.38, 0.38, 0.82, 8, C.wood, { topColor: C.lightWood });
    }
    // Net racks: two posts, a sagging line, and hanging mesh threads.
    for (const da of [-0.235, 0.235]) {
      const a = h.theta + da, p = polarPoint(is, a, 0.90), y = heightAt(is, p.x, p.z);
      const px = Math.cos(a) * 3.6, pz = Math.sin(a) * 3.6;
      Models.limb(mb, [p.x - px * 0.5, y, p.z - pz * 0.5], [p.x - px * 0.5, y + 3.0, p.z - pz * 0.5], 0.09, 0.06, 5, C.darkWood);
      Models.limb(mb, [p.x + px * 0.5, y, p.z + pz * 0.5], [p.x + px * 0.5, y + 3.0, p.z + pz * 0.5], 0.09, 0.06, 5, C.darkWood);
      Models.limb(mb, [p.x - px * 0.5, y + 2.9, p.z - pz * 0.5], [p.x + px * 0.5, y + 2.9, p.z + pz * 0.5], 0.04, 0.04, 4, C.cream);
      for (let j = 0; j < 5; j++) {
        const xx = p.x - px * 0.5 + px * (j + 0.5) / 5, zz = p.z - pz * 0.5 + pz * (j + 0.5) / 5;
        Models.limb(mb, [xx, y + 2.85, zz], [xx, y + 1.35 + (j % 2) * 0.25, zz], 0.028, 0.02, 3, col('#e6d7b4'));
      }
    }
    // Mooring posts along the dock edge.
    for (const side of [-1, 1]) for (const along of [1.8, 6.2]) {
      const p = dockPos(layout, along, side * 1.36, 1.15);
      mb.cylinder([p.x, 0.52, p.z], 0.16, 0.2, 1.25, 6, C.darkWood);
      mb.cylinder([p.x, 1.72, p.z], 0.23, 0.23, 0.16, 6, C.wood);
    }
    // Pennant strings between tall quay posts.
    for (const da of [-0.12, 0.12]) {
      const p = polarPoint(is, h.theta + da, 0.91), y = heightAt(is, p.x, p.z);
      mb.cylinder([p.x, y, p.z], 0.13, 0.10, 5.1, 5, C.darkWood);
    }
    const pa = polarPoint(is, h.theta - 0.12, 0.91), pb = polarPoint(is, h.theta + 0.12, 0.91);
    pennantString(mb, pa.x, heightAt(is, pa.x, pa.z) + 5.0, pa.z, pb.x, heightAt(is, pb.x, pb.z) + 5.0, pb.z, 9, [C.coral, C.gold, C.teal, C.cream]);
    const da1 = dockPos(layout, 2.0, -1.30, 1.15), da2 = dockPos(layout, 7.0, -1.30, 1.15);
    pennantString(mb, da1.x, 4.2, da1.z, da2.x, 4.2, da2.z, 7, [C.gold, C.coral, C.teal]);

    // Two moored rowboats in the shallows beside each harbor (meshes drawn per frame).
    for (const side of [-1, 1]) {
      const a = h.theta + side * 0.245, p = polarPoint(is, a, 1.055);
      world.mooredBoats.push({ x: p.x, z: p.z, y: 0.08, yaw: facingYaw(a) + (side > 0 ? 0.28 : -0.28), phase: rng.range(0, 6) });
    }
  }

  function buildLane(a, b, islands) {
    const ax = a.x, az = a.z, bx = b.x, bz = b.z;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len, pz = dx / len;
    let best = null;
    for (const off of [-110, -80, -50, 50, 80, 110, -140, 140]) {
      // keep the arc's control point outside every island's shoreline
      const cx = mx + px * off, cz = mz + pz * off;
      let minClear = 1e9;
      for (const is of islands) {
        for (let k = 0; k <= 30; k++) {
          const t = k / 30, u = 1 - t;
          const qx = u * u * ax + 2 * u * t * cx + t * t * bx;
          const qz = u * u * az + 2 * u * t * cz + t * t * bz;
          const R = radiusAt(is, Math.atan2(qz - is.center[1], qx - is.center[0]));
          minClear = Math.min(minClear, Math.hypot(qx - is.center[0], qz - is.center[1]) - R);
        }
      }
      if (!best || minClear > best.clear) best = { cx, cz, clear: minClear, off };
    }
    const pts = [];
    for (let i = 0; i <= 36; i++) {
      const t = i / 36, u = 1 - t;
      pts.push({ x: u * u * ax + 2 * u * t * best.cx + t * t * bx, z: u * u * az + 2 * u * t * best.cz + t * t * bz });
    }
    return { points: pts, ctrl: [best.cx, best.cz], clear: best.clear };
  }

  function dockPos(L, along, side, y = 1.17) {
    const h = L.harbor, d = h.dir, e = h.end;
    return { x: e.x - d[0] * along + d[1] * side, z: e.z - d[1] * along - d[0] * side, y };
  }

  function buildIsletBase(mb, il, rng) {
    mb.cylinder([il.x, -3, il.z], il.r * 1.06, il.r * 0.92, il.h + 3, 9, il.tone, { topColor: TIDE.scaleColor(il.tone, 1.12), rotY: rng.range(0, 3) });
    mb.icosa([il.x, il.h + 0.02, il.z], il.r * 0.86, TIDE.scaleColor(il.tone, 1.12), { rng, jitter: 0.12, scale: [1, 0.07, 1] });
    for (let i = 0; i < 5; i++) {
      const a = rng.range(0, TAU), rr = il.r * rng.range(0.85, 1.05);
      mb.icosa([il.x + Math.cos(a) * rr, rng.range(0.1, 1.1), il.z + Math.sin(a) * rr], il.r * rng.range(0.16, 0.28), TIDE.scaleColor(il.tone, rng.range(0.8, 1.1)), { rng, jitter: 0.3, scale: [1.1, 0.8, 1.0] });
    }
  }

  function buildWorld(gl) {
    const islands = JSON.parse(JSON.stringify(ISLAND_DEFS));
    const layout = buildLayout(islands);
    const mb = new TIDE.MeshBuilder();
    const foamMb = new TIDE.MeshBuilder();
    const glowStaticMb = new TIDE.MeshBuilder();
    const cloudMb = new TIDE.MeshBuilder();
    const backdropMb = new TIDE.MeshBuilder();

    const world = {
      islands, layout, seed: 20261225,
      start: null, letterPickup: null, delivery: null, regattaStart: null,
      rings: [], lanes: [], lighthouses: [], landmarks: [], ringCount: 10,
      windmill: null, shrine: null, volcano: null,
      islets: [
        { id: 'watch-isle', x: 95, z: -70, r: 10, h: 5.2, tone: col('#6d635b') },
        { id: 'arch-isle', x: -82, z: 58, r: 10, h: 4.4, tone: col('#77695f') },
        { id: 'bell-shoal', x: 105, z: 82, r: 11, h: 2.2, tone: col('#5d6a66') },
        { id: 'shrine-isle', x: 285, z: 155, r: 9, h: 4.0, tone: col('#6a6c63') },
      ],
      npcs: [], pearls: [], photoSpots: [], rivalPath: null,
      bottles: [], signalFires: [], mooredBoats: [], ambientBoats: [],
      cargoPickup: null, cargoDrop: null,
      glideSites: [], whaleRoute: [], whaleName: 'The Lantern Whale',
      waterIslands: new Float32Array(20),
    };
    for (let i = 0; i < islands.length; i++) {
      const is = islands[i];
      world.waterIslands[i * 4] = is.center[0]; world.waterIslands[i * 4 + 1] = is.center[1]; world.waterIslands[i * 4 + 2] = is.radius; world.waterIslands[i * 4 + 3] = 0;
    }

    // Harbour facts and quest points.
    world.start = { x: layout.lantern.harbor.boatStart.x, z: layout.lantern.harbor.boatStart.z, heading: layout.lantern.harbor.heading };
    world.letterPickup = { x: layout.lantern.harbor.end.x, y: 1.9, z: layout.lantern.harbor.end.z, r: 12 };
    world.delivery = { x: layout.windmill.harbor.end.x, y: 1.9, z: layout.windmill.harbor.end.z, r: 13, island: 'Windmill Rise' };
    world.regattaStart = { x: 46, z: 72, r: 12 };

    const ringCoords = [
      [66, 44], [86, 8], [100, -36], [112, -78], [72, -110], [22, -88],
      [-28, -92], [-76, -58], [-70, 10], [-14, 68],
    ];
    for (let i = 0; i < ringCoords.length; i++) {
      const prev = i === 0 ? world.regattaStart : { x: ringCoords[i - 1][0], z: ringCoords[i - 1][1] };
      const next = i === ringCoords.length - 1 ? world.regattaStart : { x: ringCoords[i + 1][0], z: ringCoords[i + 1][1] };
      const dx = next.x - prev.x, dz = next.z - prev.z;
      world.rings.push({ x: ringCoords[i][0], z: ringCoords[i][1], yaw: Math.atan2(dx, dz), y: 4.7, r: 6.1 });
    }

    // Sailing lanes between island harbours (four arcs across the open water).
    for (const dst of ['windmill', 'ember', 'shrine', 'wreck']) {
      const lane = buildLane(layout.lantern.harbor.end, layout[dst].harbor.end, islands);
      lane.from = 'lantern'; lane.to = dst; lane.name = layout.lantern.harbor.end ? (islands[0].name + ' — ' + islands.find((i) => i.id === dst).name) : '';
      world.lanes.push(lane);
      let acc = 0;
      for (let i = 2; i < lane.points.length - 2; i++) {
        const p = lane.points[i], q = lane.points[i - 1];
        acc += Math.hypot(p.x - q.x, p.z - q.z);
        if (acc >= 20) {
          let inWater = true;
          for (const is of islands) {
            const R = radiusAt(is, Math.atan2(p.z - is.center[1], p.x - is.center[0]));
            if (Math.hypot(p.x - is.center[0], p.z - is.center[1]) < R * 1.05 + 2) inWater = false;
          }
          for (const il of world.islets) if (Math.hypot(p.x - il.x, p.z - il.z) < il.r * 1.2 + 2) inWater = false;
          if (inWater) Models.buoy(backdropMb, p.x, p.z, { scale: 0.85, colorA: '#e75d47', colorB: '#f4e8d2', flag: i % 4 === 0 ? col('#ffd15c') : null });
          acc = 0;
        }
      }
    }

    // Regatta gate at the start buoy: two tall floats and a golden banner.
    {
      const sx = world.regattaStart.x, sz = world.regattaStart.z;
      Models.buoy(backdropMb, sx, sz, { scale: 1.0, colorA: '#ffcf57', colorB: '#1c7280', flag: col('#ffcf57') });
      for (const side of [-1, 1]) {
        Models.buoy(backdropMb, sx + side * 3.1, sz, { scale: 0.8, colorA: '#f4e8d2', colorB: '#e75d47', flag: col('#e75d47') });
        Models.limb(backdropMb, [sx + side * 3.1, 2.4, sz], [sx + side * 3.1, 5.0, sz], 0.1, 0.07, 6, Models.C.darkWood);
      }
      Models.limb(backdropMb, [sx - 3.2, 4.9, sz], [sx + 3.2, 4.9, sz], 0.09, 0.09, 6, Models.C.darkWood);
      for (let i = 0; i < 5; i++) {
        const a = sx - 3.2 + i * 6.4 / 5;
        backdropMb.tri([a, 4.82, sz], [a + 1.28, 4.82, sz], [a + 0.64, 3.8, sz], i % 2 ? col('#ffcf57') : col('#e75d47'));
      }
    }

    // Small rock islets carry the watchtower, the Saltgate arch and the Sunken Bell.
    {
      const rng = new RNG(4411);
      for (const il of world.islets) buildIsletBase(mb, il, rng);
    }

    // Rival race path: reverse of the Windmill Rise sailing lane, from Windmill dock to Lantern dock.
    {
      const laneToMill = world.lanes.find((l) => l.to === 'windmill');
      const pts = laneToMill.points.slice().reverse();
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      world.rivalPath = { points: pts, cum, total: cum[cum.length - 1] };
    }

    // Island terrain, foam, props, docks and cottages; exclusions keep groves out of landmarks.
    for (const is of islands) {
      const L = layout[is.id];
      buildTerrain(mb, is);
      buildFoam(foamMb, is);
      const excl = [
        { x: L.landmark.x, z: L.landmark.z, r: is.id === 'ember' ? 24 : 15 },
        { x: L.harbor.end.x, z: L.harbor.end.z, r: 13 },
        { x: L.harbor.shore.x, z: L.harbor.shore.z, r: 10 },
      ];
      if (L.beacon) excl.push({ x: L.beacon.x, z: L.beacon.z, r: 12 });
      const extraSites = { ember: [[18, 26, 15]], shrine: [[24, 12, 15]], wreck: [[22, -30, 15]] }[is.id] || [];
      for (const [dx, dz, r] of extraSites) excl.push({ x: is.center[0] + dx, z: is.center[1] + dz, r });
      for (const [dx, dz, r] of R3_SIGHT_LOCAL[is.id] || []) excl.push({ x: is.center[0] + dx, z: is.center[1] + dz, r });
      buildIslandProps(mb, is, L, excl);
      buildHarborProps(mb, is, L);
      buildCottages(mb, is, L);
      buildHarborLife(mb, is, L, glowStaticMb);
      buildHarborDensity(mb, is, L, glowStaticMb, world);
    }

    // Main landmark geometry and light sources.
    // 1) Lantern Cay's grand lighthouse.
    {
      const is = islands.find((i) => i.id === 'lantern'); const L = layout.lantern;
      const glow = new TIDE.MeshBuilder(), beam = new TIDE.MeshBuilder();
      const ret = Models.lighthouse(mb, glow, beam, L.landmark.x, L.landmark.y, L.landmark.z, { scale: 1, height: 25, stripeA: Models.C.cream, stripeB: Models.C.coral, roof: Models.C.red });
      world.lighthouses.push({ id: 'lantern', islandId: 'lantern', name: 'Grand Lighthouse', x: L.landmark.x, y: L.landmark.y, z: L.landmark.z, lamp: ret.lamp, scale: 1, glowMesh: glow.build(gl), beamMesh: beam.build(gl) });
      world.landmarks.push({ id: 'grand-lighthouse', type: 'lighthouse', islandId: 'lantern', name: 'Grand Lighthouse', x: L.landmark.x, y: L.landmark.y, z: L.landmark.z });
    }
    // 2) Windmill Rise windmill and its westwatch beacon.
    {
      const is = islands.find((i) => i.id === 'windmill'); const L = layout.windmill;
      const wm = Models.windmillTower(mb, L.landmark.x, L.landmark.y, L.landmark.z, facingYaw(is.harborAngle), 1);
      world.windmill = { hub: wm.hub, yaw: wm.yaw, scale: wm.scale };
      world.landmarks.push({ id: 'highfield-mill', type: 'windmill', islandId: 'windmill', name: 'Highfield Mill', x: L.landmark.x, y: L.landmark.y, z: L.landmark.z });
      const b = L.beacon;
      const glow = new TIDE.MeshBuilder(), beam = new TIDE.MeshBuilder();
      const ret = Models.lighthouse(mb, glow, beam, b.x, b.y, b.z, { scale: 0.66, height: 15, stripeA: Models.C.cream, stripeB: '#2b8a9c', roof: '#1d6675' });
      world.lighthouses.push({ id: 'windwatch', islandId: 'windmill', name: 'Westwatch Light', x: b.x, y: b.y, z: b.z, lamp: ret.lamp, scale: 0.66, glowMesh: glow.build(gl), beamMesh: beam.build(gl) });
      world.landmarks.push({ id: 'westwatch-light', type: 'lighthouse', islandId: 'windmill', name: 'Westwatch Light', x: b.x, y: b.y, z: b.z });
    }
    // 3) Emberpeak volcano details plus smoke point.
    {
      const is = islands.find((i) => i.id === 'ember'); const L = layout.ember;
      const vx = is.center[0], vz = is.center[1] - 12;
      world.volcano = { x: vx, z: vz, y: heightAt(is, vx, vz) };
      world.landmarks.push({ id: 'cinder-crown', type: 'volcano', islandId: 'ember', name: 'Cinder Crown', x: vx, y: world.volcano.y, z: vz });
      // jagged rim crown
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU, r = 8.5 + Math.sin(i * 2.1) * 1.2;
        const x = vx + Math.cos(a) * r, z = vz + Math.sin(a) * r;
        const y = heightAt(is, x, z);
        mb.cylinder([x, y - 0.4, z], 0.75, 0.1, 2.6 + (i % 3) * 1.1, 5, col('#2c2329'), { rotY: i });
      }
    }
    // 4) Shrine of Tides.
    {
      const is = islands.find((i) => i.id === 'shrine'); const L = layout.shrine;
      const glow = new TIDE.MeshBuilder();
      const ret = Models.shrine(mb, glow, L.landmark.x, L.landmark.y, L.landmark.z, 0.05);
      world.shrine = { crystalPos: ret.crystalPos, crystalModel: ret.crystalModel, base: [L.landmark.x, L.landmark.y, L.landmark.z] };
      world.landmarks.push({ id: 'tidecaller-shrine', type: 'shrine', islandId: 'shrine', name: 'Tidecaller Shrine', x: L.landmark.x, y: L.landmark.y, z: L.landmark.z });
      // static cyan glow mesh (halo will be animated separately from the crystal mesh)
      glow.torus([L.landmark.x, L.landmark.y + 5.1, L.landmark.z], 3.6, 0.1, 28, 5, [0.2, 0.95, 0.8, 0.5], null, { emissive: 1 });
      world.shrineGlow = glow.build(gl);
      world.shrine.rune = ret.rune.build(gl);
      world.shrine.ringModel = ret.crystalModel;
    }
    // 5) Wreckers' Rest shipwreck and Cormorant Light.
    {
      const is = islands.find((i) => i.id === 'wreck'); const L = layout.wreck;
      const wy = heightAt(is, L.landmark.x, L.landmark.z);
      Models.shipwreck(mb, L.landmark.x, wy - 0.4, L.landmark.z, 0.65, -0.2, 0.92);
      world.landmarks.push({ id: 'broken-meridian', type: 'shipwreck', islandId: 'wreck', name: 'The Broken Meridian', x: L.landmark.x, y: wy, z: L.landmark.z });
      const b = L.beacon;
      const glow = new TIDE.MeshBuilder(), beam = new TIDE.MeshBuilder();
      const ret = Models.lighthouse(mb, glow, beam, b.x, b.y, b.z, { scale: 0.66, height: 15, stripeA: Models.C.cream, stripeB: '#2b8a9c', roof: '#1d6675' });
      world.lighthouses.push({ id: 'cormorant', islandId: 'wreck', name: 'Cormorant Light', x: b.x, y: b.y, z: b.z, lamp: ret.lamp, scale: 0.66, glowMesh: glow.build(gl), beamMesh: beam.build(gl) });
      world.landmarks.push({ id: 'cormorant-light', type: 'lighthouse', islandId: 'wreck', name: 'Cormorant Light', x: b.x, y: b.y, z: b.z });
    }

    // Harbour mailboxes: Lantern Cay holds the letter, Windmill Rise receives it.
    {
      const e = layout.lantern.harbor.end;
      Models.mailbox(mb, e.x, 1.2, e.z, 0, { color: Models.C.coral, roof: Models.C.red });
      const we = layout.windmill.harbor.end;
      Models.mailbox(mb, we.x, 1.2, we.z, 0.5, { color: '#2b8a9c', roof: '#1d6675' });
    }

    // ---------- Round-2 landmarks ----------
    {
      const lanternIs = islands.find((i) => i.id === 'lantern');
      const h = layout.lantern.harbor;
      for (const da of [-0.105, 0.105]) {
        const c = polarPoint(lanternIs, h.theta + da, 0.925);
        Models.harborCrane(mb, c.x, heightAt(lanternIs, c.x, c.z) - 0.25, c.z, facingYaw(h.theta), 0.8);
      }
      const cc = polarPoint(lanternIs, h.theta, 0.955);
      world.landmarks.push({ id: 'harbor-cranes', type: 'crane', islandId: 'lantern', name: 'The Harbor Cranes', x: cc.x, y: heightAt(lanternIs, cc.x, cc.z), z: cc.z });
    }
    {
      const il = world.islets.find((i) => i.id === 'watch-isle');
      Models.watchtower(mb, glowStaticMb, il.x, il.h - 0.2, il.z, facingYaw(0.7), 0.92);
      world.landmarks.push({ id: 'moonwake-watchtower', type: 'watchtower', islandId: 'sea', name: 'Moonwake Watchtower', x: il.x, y: il.h, z: il.z });
    }
    {
      const il = world.islets.find((i) => i.id === 'arch-isle');
      Models.seaArch(mb, il.x, il.h - 0.25, il.z, 0.45, 0.92, new RNG(8842));
      world.landmarks.push({ id: 'saltgate-arch', type: 'arch', islandId: 'sea', name: 'The Saltgate Arch', x: il.x, y: il.h, z: il.z });
    }
    {
      const is = islands.find((i) => i.id === 'wreck');
      const x = is.center[0] + 22, z = is.center[1] - 30, y = heightAt(is, x, z);
      Models.whaleboneGate(mb, x, y - 0.15, z, facingYaw(0.35), 0.95);
      world.landmarks.push({ id: 'whalebone-gate', type: 'whalebone', islandId: 'wreck', name: 'The Whalebone Gate', x, y, z });
    }
    {
      const il = world.islets.find((i) => i.id === 'bell-shoal');
      const ret = Models.sunkenBell(mb, glowStaticMb, il.x, il.h - 0.25, il.z, 0.35, 1.0);
      world.bell = { x: il.x, y: il.h, z: il.z, bellPos: ret.bell, name: 'The Sunken Bell' };
      world.landmarks.push({ id: 'sunken-bell', type: 'bell', islandId: 'sea', name: 'The Sunken Bell', x: il.x, y: il.h, z: il.z });
    }
    {
      const is = islands.find((i) => i.id === 'shrine');
      const x = is.center[0] + 24, z = is.center[1] + 12, y = heightAt(is, x, z);
      Models.crystalGrotto(mb, glowStaticMb, x, y - 0.15, z, facingYaw(0.46), 0.9);
      world.landmarks.push({ id: 'crystal-grotto', type: 'grotto', islandId: 'shrine', name: 'The Crystal Grotto', x, y, z });
    }
    {
      const is = islands.find((i) => i.id === 'ember');
      const x = is.center[0] + 18, z = is.center[1] + 26, y = heightAt(is, x, z);
      Models.standingStones(mb, glowStaticMb, x, y - 0.1, z, 0.95, 0.35);
      world.landmarks.push({ id: 'tidewatchers', type: 'stones', islandId: 'ember', name: 'The Tidewatchers', x, y, z });
    }

    // ---------- Round-3 small named sights: 14 more landmarks, 28 in total ----------
    {
      const rng = new RNG(3307);
      const addSight = (id, name, type, islandId, x, z, discoverR = 42) => {
        const y = islandId === 'sea' ? 4.2 : heightAt(islands.find((i) => i.id === islandId), x, z);
        world.landmarks.push({ id, name, type, islandId, x, y, z, discoverR });
      };
      const makeBrazier = (x, y, z) => {
        mb.cylinder([x, y, z], 1.15, 1.35, 0.32, 8, col('#6c5948'), { topColor: col('#806b56') });
        for (let i = 0; i < 5; i++) {
          const a = i * 1.257;
          Models.limb(mb, [x + Math.cos(a) * 1.0, y + 0.2, z + Math.sin(a) * 1.0], [x + Math.cos(a) * 0.42, y + 1.05, z + Math.sin(a) * 0.42], 0.1, 0.06, 5, C.darkWood);
        }
        mb.cylinder([x, y + 1.12, z], 0.55, 0.72, 0.22, 8, col('#4b4239'));
        mb.icosa([x, y + 1.2, z], 0.42, col('#5a3826'), { rng, jitter: 0.3, scale: [1.4, 0.55, 1.4] });
      };
      const makePools = (x, y, z) => {
        mb.cylinder([x, y - 0.05, z], 2.55, 2.25, 0.18, 10, col('#2ab7b5'), { topColor: col('#9affee'), emissive: 0.3 });
        for (let i = 0; i < 9; i++) {
          const a = i * 0.7;
          mb.icosa([x + Math.cos(a) * 2.85, y + 0.15, z + Math.sin(a) * 2.85], 0.55 + (i % 3) * 0.18, i % 2 ? C.rock : C.darkStone, { rng, jitter: 0.3, scale: [1.2, 0.7, 1.0] });
        }
      };
      const makeSteps = (x, y, z) => {
        for (let i = 0; i < 5; i++) mb.box([x + i * 0.55, y + i * 0.28, z - i * 0.45], [2.0 - i * 0.2, 0.35, 1.2], i % 2 ? C.lightStone : C.stone, { rotY: 0.25 });
        mb.cylinder([x - 0.4, y, z - 1.0], 0.45, 0.32, 2.8, 6, C.stone);
        mb.icosa([x - 0.4, y + 2.8, z - 1.0], 0.5, C.gold, { rng, jitter: 0.1, scale: [1, 1.2, 1] });
      };
      const makeMasts = (x, y, z) => {
        for (let i = 0; i < 3; i++) {
          const px = x + (i - 1) * 2.1, pz = z + (i % 2) * 1.2, h = 5.6 + i * 1.1;
          Models.limb(mb, [px, y, pz], [px + 0.5 * i, y + h, pz + 0.2], 0.19, 0.1, 6, C.darkWood);
          mb.tri([px + 0.4 * i, y + h - 0.4, pz], [px + 2.0 + 0.4 * i, y + h - 1.1, pz], [px + 0.4 * i, y + h - 2.2, pz], i % 2 ? col('#d9c7a0') : col('#b05a40'));
          mb.tri([px + 0.4 * i, y + h - 0.4, pz], [px + 0.4 * i, y + h - 2.2, pz], [px - 0.9, y + h - 1.5, pz], col('#a9987a'));
        }
      };
      const makeDriftwood = (x, y, z) => {
        Models.limb(mb, [x - 1.6, y, z], [x - 1.1, y + 4.4, z], 0.24, 0.15, 6, col('#8b7a64'));
        Models.limb(mb, [x + 1.5, y, z + 0.2], [x + 1.0, y + 4.1, z + 0.2], 0.24, 0.14, 6, col('#8b7a64'));
        Models.limb(mb, [x - 1.5, y + 3.7, z], [x + 1.5, y + 4.8, z], 0.2, 0.12, 5, col('#77664f'));
        for (let i = 0; i < 4; i++) Models.limb(mb, [x + (i - 1.5) * 0.7, y + 4.0, z], [x + (i - 1.5) * 0.7, y + 5.5, z], 0.06, 0.04, 4, col('#5e5140'));
      };

      // 3 signal fires (the "Keep the Fires Burning" voyage)
      let s = [25, -15]; makeBrazier(s[0], heightAt(islands[0], s[0], s[1]), s[1]); addSight('northwatch-signal', 'Northwatch Signal Fire', 'brazier', 'lantern', s[0], s[1], 40);
      s = [-226, -106]; makeBrazier(s[0], heightAt(islands[1], s[0], s[1]), s[1]); addSight('harvest-watchfire', 'Harvest Watchfire', 'brazier', 'windmill', s[0], s[1], 42);
      s = [218, -160]; makeBrazier(s[0], heightAt(islands[2], s[0], s[1]), s[1]); addSight('emberwatch-signal', 'Emberwatch Signal Fire', 'brazier', 'ember', s[0], s[1], 42);

      // tide pools, steps and wreck masts
      s = [-29, 29]; makePools(s[0], heightAt(islands[0], s[0], s[1]), s[1]); addSight('tallow-tidepools', 'The Tallow Tide Pools', 'pools', 'lantern', s[0], s[1], 40);
      s = [-203, -23]; makeSteps(s[0], heightAt(islands[1], s[0], s[1]), s[1]); addSight('millstone-steps', 'The Millstone Steps', 'steps', 'windmill', s[0], s[1], 42);
      s = [120, -160]; makePools(s[0], heightAt(islands[2], s[0], s[1]), s[1]); addSight('cinder-mirrorpool', 'The Cinder Mirror Pool', 'pools', 'ember', s[0], s[1], 40);
      s = [212, 131]; makePools(s[0], heightAt(islands[3], s[0], s[1]), s[1]); addSight('moonpool-terrace', 'The Moonpool Terrace', 'pools', 'shrine', s[0], s[1], 42);
      s = [190, 82]; makeSteps(s[0], heightAt(islands[3], s[0], s[1]), s[1]); addSight('pilgrims-steps', "The Pilgrim's Steps", 'steps', 'shrine', s[0], s[1], 40);
      s = [-108, 208]; makeMasts(s[0], heightAt(islands[4], s[0], s[1]), s[1]); addSight('meridian-masts', "The Meridian's Masts", 'masts', 'wreck', s[0], s[1], 42);
      s = [-155, 240]; makeDriftwood(s[0], heightAt(islands[4], s[0], s[1]), s[1]); addSight('driftwood-gate', 'The Driftwood Gate', 'driftwood', 'wreck', s[0], s[1], 40);

      // sea sights: sea stacks, a shrine islet and a brass buoy line
      Models.seaStack(mb, -300, -150, 17, rng, col('#7d6c61')); addSight('spire-sea-stack', 'The Spire Sea Stack', 'stack', 'sea', -300, -150, 44);
      Models.seaStack(mb, 300, -250, 19, rng, col('#6d605a')); addSight('gull-rock', 'Gull Rock', 'stack', 'sea', 300, -250, 44);
      {
        const il = world.islets.find((i) => i.id === 'shrine-isle');
        Models.standingStones(mb, glowStaticMb, il.x, il.h - 0.1, il.z, 0.82, 0.4);
        mb.box([il.x, il.h + 0.62, il.z], [1.5, 0.5, 1.1], C.lightStone, { rotY: 0.2 });
        mb.icosa([il.x, il.h + 1.1, il.z], 0.58, col('#5ff5e3'), { rng, jitter: 0.08, scale: [1, 1.5, 1], emissive: 1.6 });
        addSight('shrine-islet', 'The Shrine Islet', 'islet', 'sea', il.x, il.z, 44);
      }
      {
        for (let i = 0; i < 5; i++) Models.buoy(backdropMb, 128 + i * 16, 15, { scale: 0.62, colorA: '#ffc857', colorB: '#1c7280', flag: i === 2 ? col('#ffcf57') : null });
        addSight('brass-buoy-line', 'The Brass Buoy Line', 'buoys', 'sea', 160, 15, 42);
      }
      world.signalFires = world.landmarks.filter((l) => l.type === 'brazier');
    }

    const LM_ORDER = ['grand-lighthouse', 'highfield-mill', 'westwatch-light', 'cinder-crown', 'tidecaller-shrine', 'broken-meridian', 'cormorant-light', 'harbor-cranes', 'moonwake-watchtower', 'saltgate-arch', 'whalebone-gate', 'sunken-bell', 'crystal-grotto', 'tidewatchers', 'northwatch-signal', 'tallow-tidepools', 'millstone-steps', 'harvest-watchfire', 'emberwatch-signal', 'cinder-mirrorpool', 'moonpool-terrace', 'pilgrims-steps', 'meridian-masts', 'driftwood-gate', 'spire-sea-stack', 'gull-rock', 'shrine-islet', 'brass-buoy-line'];
    const DISCOVER_R = { 'grand-lighthouse': 60, 'highfield-mill': 68, 'westwatch-light': 46, 'cinder-crown': 88, 'tidecaller-shrine': 78, 'broken-meridian': 90, 'cormorant-light': 46, 'harbor-cranes': 34, 'moonwake-watchtower': 48, 'saltgate-arch': 46, 'whalebone-gate': 50, 'sunken-bell': 50, 'crystal-grotto': 48, 'tidewatchers': 54 };
    world.landmarks.sort((a, b) => LM_ORDER.indexOf(a.id) - LM_ORDER.indexOf(b.id));
    for (const lm of world.landmarks) lm.discoverR = lm.discoverR || DISCOVER_R[lm.id] || 50;

    // ---------- Ten named townsfolk at the harbours and landmarks ----------
    {
      const addNpc = (id, name, role, pos, look, talkR = 9) => {
        const b = new TIDE.MeshBuilder();
        Models.townsfolk(b, look);
        world.npcs.push({ id, name, role, x: pos.x, y: pos.y, z: pos.z, yaw: pos.yaw || 0, talkR, mesh: b.build(gl) });
      };
      const dockLook = (L) => ({ x: 0, z: 0, y: 1.17, yaw: facingYaw(L.harbor.theta) });
      const onDock = (L, along, side) => { const p = dockPos(L, along, side, 1.17); return { ...dockLook(L), x: p.x, y: 1.17, z: p.z }; };
      addNpc('maren', 'Maren', 'Postmistress', onDock(layout.lantern, 4.1, -1.0), { coat: '#2f5d7c', trim: '#ffd36a', apron: '#f4e8d2', hat: 'kerchief', hair: '#6b3f2a', satchel: '#8a5a3c', pose: 'hold' }, 9);
      addNpc('tomas', 'Tomas', 'Harbor Master', onDock(layout.lantern, 4.1, 1.0), { coat: '#1e6676', trim: '#f4e8d2', hat: 'tricorn', hatColor: '#18384c', beard: true, pose: 'hold', lantern: true }, 9);
      {
        const lh = world.lighthouses.find((l) => l.id === 'lantern'), isL = islands.find((i) => i.id === 'lantern');
        const rx = lh.x - isL.center[0], rz = lh.z - isL.center[1], rl = Math.hypot(rx, rz) || 1, ux = rx / rl, uz = rz / rl, px = -uz, pz = ux;
        const x = lh.x + ux * 6.5 + px * 4.5, z = lh.z + uz * 6.5 + pz * 4.5;
        addNpc('isolde', 'Isolde', 'Lighthouse Keeper', { x, y: heightAt(isL, x, z), z, yaw: Math.atan2(ux, uz) }, { coat: '#d9a441', trim: '#7a3e2f', hat: 'cap', hatColor: '#c14d3d', lantern: true, pose: 'wave', hair: '#5a3a22' }, 13);
      }
      addNpc('rowan', 'Rowan', 'Windmill Elder', onDock(layout.windmill, 4.8, -0.9), { coat: '#6f7d3a', trim: '#e2bd58', hat: 'straw', beard: '#d8d0c0', pose: 'hold', apron: '#d9c6a4' }, 9);
      addNpc('vex', 'Vex', 'Rival Captain', onDock(layout.windmill, 8.3, 0.75), { coat: '#7a2f3a', trim: '#1d3652', hat: 'tricorn', hatColor: '#1d2333', pose: 'wave', beard: true, satchel: '#3b2d25' }, 9);
      {
        const lh = world.lighthouses.find((l) => l.id === 'windwatch'), isW = islands.find((i) => i.id === 'windmill');
        const rx = lh.x - isW.center[0], rz = lh.z - isW.center[1], rl = Math.hypot(rx, rz) || 1, ux = rx / rl, uz = rz / rl, px = -uz, pz = ux;
        // Westwatch Light stands right on the shore, so Brann keeps his feet on the landward side.
        const x = lh.x - ux * 3.2 + px * 2.0, z = lh.z - uz * 3.2 + pz * 2.0;
        addNpc('brann', 'Brann', 'Westwatch Keeper', { x, y: Math.max(0.2, heightAt(isW, x, z)), z, yaw: Math.atan2(ux, uz) }, { coat: '#2b6b72', trim: '#ffcf57', hat: 'cap', hatColor: '#1e4e59', beard: '#8a7a6a', lantern: true, pose: 'hold' }, 9);
      }
      addNpc('sora', 'Sora', 'Pearl Diver', onDock(layout.shrine, 4.8, -0.8), { coat: '#2f8f86', trim: '#f4e8d2', hat: 'kerchief', hair: '#2b2a33', pose: 'hold', satchel: '#c58b2f', skin: '#c98f66' }, 9);
      {
        const il = world.islets.find((i) => i.id === 'bell-shoal');
        addNpc('odo', 'Odo', 'Bell Hermit', { x: il.x + 4.2, y: il.h + 0.62, z: il.z + 0.7, yaw: Math.PI / 2 }, { coat: '#5c4b6b', trim: '#d9b45a', hat: 'hood', beard: '#cfc8ba', pose: 'hold', lantern: true, tool: 'staff' }, 11);
      }
      addNpc('finn', 'Finn', 'Castaway Sailor', onDock(layout.ember, 4.0, 0.72), { coat: '#8a6a4a', trim: '#e75d47', hat: 'kerchief', pose: 'wave', beard: '#5a3a22' }, 9);
      addNpc('meg', 'Meg', 'Wreck Salvager', onDock(layout.wreck, 4.8, -0.8), { coat: '#6d4f3c', trim: '#ffc857', hat: 'straw', pose: 'hold', apron: '#8a6246', hair: '#b0a79a' }, 9);
    }

    // ---------- Tide pearls, photo viewpoints and collectibles ----------
    {
      const spots = [[58, 62], [125, 20], [150, 140], [40, 135], [-60, 130], [-100, -10], [-15, -140], [190, -40]];
      world.pearls = spots.map(([x, z], i) => ({ id: 'pearl-' + (i + 1), x, z, y: 0.3, r: 9 }));
    }
    {
      const defs = [
        { id: 'photo-lighthouse', landmarkId: 'grand-lighthouse', name: 'Grand Lighthouse', island: 'lantern', theta: Math.atan2(-24, -18) + 0.42 },
        { id: 'photo-windmill', landmarkId: 'highfield-mill', name: 'Highfield Mill', island: 'windmill', theta: Math.atan2(-20, -10) + 0.38 },
        { id: 'photo-volcano', landmarkId: 'cinder-crown', name: 'Cinder Crown', island: 'ember', theta: Math.PI / 2 + 0.3 },
        { id: 'photo-wreck', landmarkId: 'broken-meridian', name: 'The Broken Meridian', island: 'wreck', theta: Math.atan2(20, -18) - 0.3 },
      ];
      world.photoSpots = defs.map((d) => {
        const is = islands.find((i) => i.id === d.island);
        const p = polarPoint(is, d.theta, 1.13);
        return { id: d.id, landmarkId: d.landmarkId, name: d.name, x: p.x, z: p.z, y: 0.15, r: 13, yaw: facingYaw(d.theta) };
      });
    }

    // ---------- Round-3 message bottles, cargo run and ambient sails ----------
    {
      const defs = [
        { id: 'bottle-1', x: 70, z: -20, text: '“The lighthouse is brightest after the storm.” — a friend on the tide' },
        { id: 'bottle-2', x: -70, z: -40, text: '“The Sunken Bell rings true for those who listen.” — O.' },
        { id: 'bottle-3', x: 250, z: -60, text: '“Eight pearls, five bottles, one golden hour. Sail on.” — the post office' },
        { id: 'bottle-4', x: 120, z: 170, text: '“The whales still sing beneath the Whalebone Gate.” — Meg' },
        { id: 'bottle-5', x: -220, z: -160, text: '“Meet me where the Shrine meets the sea.” — S.' },
      ];
      world.bottles = defs.map((d) => ({ ...d, y: 0.25, r: 9 }));
    }
    {
      world.cargoPickup = { x: 31, z: 44, r: 12, y: 0.55, name: 'Cargo for the Shrine' };
      world.cargoDrop = { x: layout.shrine.harbor.end.x, z: layout.shrine.harbor.end.z, r: 15, y: 1.5, name: 'Shrine of Tides' };
    }
    {
      const tints = [[1.28, 0.72, 0.58, 1], [1.05, 0.95, 0.6, 1], [0.62, 0.95, 1.1, 1], [1.08, 0.62, 0.82, 1], [0.8, 1.08, 0.74, 1], [1.18, 0.85, 0.42, 1], [0.72, 0.84, 1.2, 1], [1.2, 0.68, 0.65, 1]];
      for (let i = 0; i < 8; i++) world.ambientBoats.push({ lane: i % 4, phase: 0.07 + i * 0.117, dir: i % 2 ? -1 : 1, speed: 0.0055 + (i % 3) * 0.0018, scale: 0.74 + (i % 2) * 0.1, tint: tints[i] });
    }

    // Distant sea stacks: a ring of silhouettes that gives the horizon depth.
    {
      const rng = new RNG(8801);
      const spots = [[-370, -40, 58], [-340, 140, 34], [-300, 280, 42], [-120, 390, 30], [120, 385, 48], [330, 310, 36], [385, 110, 55], [360, -120, 43], [290, -300, 50], [90, -360, 36], [-150, -350, 40], [-340, -260, 32]];
      for (const [x, z, h] of spots) Models.seaStack(backdropMb, x, z, h, rng, rng.pick([Models.C.rock, Models.C.darkRock, col('#6e5f59')]));
      // a low rock arch to the south-west, visible on the sail to Wreckers' Rest
      const ax = -270, az = 290;
      Models.rock(backdropMb, ax - 8, heightAt(islands[4], ax - 8, az) * 0 + 1, az, 7, rng, col('#6e5f59'));
    }

    // High low-poly clouds catching the last light.
    {
      const rng = new RNG(771);
      const spots = [[-180, 120, -420, 14], [90, 132, -510, 18], [350, 115, -260, 12], [420, 150, 80, 15], [180, 125, 420, 17], [-120, 118, 480, 13], [-420, 140, 120, 16], [-360, 105, -260, 12], [30, 165, -620, 15], [520, 135, -40, 12]];
      for (const [x, y, z, s] of spots) Models.cloud(cloudMb, x, y, z, s * 0.55, rng);
    }

    // Build every mesh once.
    world.meshes = {
      static: mb.build(gl), foam: foamMb.build(gl), glowStatic: glowStaticMb.build(gl),
      clouds: cloudMb.build(gl), backdrop: backdropMb.build(gl),
      ring: Models.ringMesh().build(gl), ringGlow: Models.ringGlowMesh().build(gl),
      pillar: Models.pillarMesh().build(gl), envelope: Models.buildEnvelopeMesh().build(gl),
      crystal: Models.crystalMesh().build(gl), windmillBlades: Models.windmillBlades(world.windmill.scale).build(gl),
      bird: Models.birdMesh().build(gl),
      pearlBase: Models.pearlClamMesh().build(gl), pearlGlow: Models.pearlGlowMesh().build(gl),
      photoFrame: Models.photoFrameMesh().build(gl), dinghy: Models.dinghyMesh().build(gl),
      bottle: Models.messageBottleMesh().build(gl),
      captain: Models.captainMesh('helm').build(gl), captainWave: Models.captainMesh('wave').build(gl),
      captainWalk: Models.captainMesh('walk').build(gl),
      captainScarf: Models.captainScarfMesh().build(gl), glider: Models.gliderMesh().build(gl), whale: Models.whaleMesh().build(gl),
      signalFlame: (() => { const b = new TIDE.MeshBuilder(); b.cone([0, 0, 0], 0.68, 1.45, 6, col('#ffb03a'), 1.8); b.cone([0, 0.25, 0], 0.32, 0.95, 5, col('#fff08a'), 2.2); return b.build(gl); })(),
      festivalLantern: (() => { const b = new TIDE.MeshBuilder(); b.icosa([0, 0, 0], 0.42, [1.0, 0.56, 0.2, 1], { jitter: 0.06, emissive: 1.7 }); b.box([0, -0.42, 0], [0.09, 0.24, 0.09], [0.5, 0.2, 0.1, 1]); return b.build(gl); })(),
      cargo: (() => { const b = new TIDE.MeshBuilder(); b.box([0, 0.36, 0], [1.35, 0.72, 1.0], C.wood); b.box([0.62, 0.86, 0.1], [0.62, 0.62, 0.62], C.lightWood, { rotY: 0.3 }); b.box([-0.35, 1.0, -0.15], [0.5, 0.5, 0.5], C.wood, { rotY: -0.2 }); b.box([0, 0.74, 0], [1.42, 0.08, 1.05], col('#e7c46a')); return b.build(gl); })(),
    };
    world.boat = { wake: [0, 0.05, -3.0], mastTop: [0, 8.35, 0.35] };
    // build boat meshes separately so the glow lantern stays a distinct additive mesh
    {
      const bm = new TIDE.MeshBuilder(), gm = new TIDE.MeshBuilder();
      world.boat = Models.boat(bm, gm);
      world.meshes.boat = bm.build(gl);
      world.meshes.boatGlow = gm.build(gl);
    }

    // Round-4 glide launch sites and the whale's route through the open strait.
    {
      const emberIs = islands.find((i) => i.id === 'ember');
      world.glideSites = [
        { id: 'moonwake', name: 'Moonwake Watchtower', x: 95, z: -70, y: 21.5, heading: -1.2 },
        { id: 'emberpeak', name: 'Emberpeak', x: 160, z: -172, y: Math.max(38, heightAt(emberIs, 160, -172) + 8), heading: 0.0 },
        { id: 'grand-lighthouse', name: 'Grand Lighthouse', x: -18, z: -24, y: 41, heading: 0.64 },
      ];
      world.whaleRoute = [{ x: 60, z: 15 }, { x: 100, z: 25 }, { x: 140, z: 45 }, { x: 170, z: 70 }];
    }

    // Legend and discovery data.
    world.landmarkByIsland = {};
    for (const lm of world.landmarks) if (!world.landmarkByIsland[lm.islandId]) world.landmarkByIsland[lm.islandId] = lm;
    world.radiusAt = radiusAt;
    world.heightAt = heightAt;
    world.env = {
      sunDir: norm3([-0.48, 0.235, -0.845]),
      sunColor: [1.78, 0.90, 0.44],
      skyAmbient: [0.70, 0.64, 0.55], groundAmbient: [0.36, 0.29, 0.21],
      zenith: [0.050, 0.125, 0.30], mid: [0.46, 0.19, 0.28], horizon: [1.16, 0.56, 0.24], ground: [0.74, 0.36, 0.20],
      cloudLit: [1.30, 0.82, 0.55], cloudDark: [0.52, 0.26, 0.35],
      fogColor: [0.83, 0.47, 0.23], fogDensity: 0.00045,
      waterDeep: [0.020, 0.175, 0.24], waterShallow: [0.075, 0.56, 0.53],
    };
    return world;
  }

  function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  TIDE.World = { islands: ISLAND_DEFS, radiusAt, heightAt, buildWorld, polarPoint };

  TIDE.buildWorld = buildWorld;
})();
