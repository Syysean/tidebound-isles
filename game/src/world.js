// Tidebound Isles — the seeded archipelago: five islands, their landmarks, docks,
// sailing lanes, ring course and every coordinate the game and map share.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const { M4, rgba, TAU, clamp, lerp, smoothstep, fbm2, wrapAngle, RNG } = TIDE;
  const Models = TIDE.Models;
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
        lantern: ['#3e7d46', '#5d9a4f'], windmill: ['#7c9a42', '#a8b652'], ember: ['#47483a', '#5b4f43'],
        shrine: ['#2f7e63', '#4c9a76'], wreck: ['#548a49', '#789e54'],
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
        Models.cottage(mb, p.x, y, p.z, facingYaw(a) + (da < 0 ? 0.1 : -0.1), sc, { wall: '#f1e3c8', roof: da > 0.3 ? '#d95b47' : '#c14d3d' });
      }
    }
    if (is.id === 'windmill') {
      const spots = [[-0.36, 0.82, 0.9], [0.24, 0.8, 0.85], [0.45, 0.77, 0.78]];
      for (const [da, t, sc] of spots) {
        const a = h.theta + da; const p = polarPoint(is, a, t);
        const y = heightAt(is, p.x, p.z) - 0.2;
        Models.cottage(mb, p.x, y, p.z, facingYaw(a), sc, { wall: '#efe0c2', roof: da < 0 ? '#8e4d3a' : '#c55b44' });
      }
    }
    if (is.id === 'wreck') {
      const a = h.theta - 0.55; const p = polarPoint(is, a, 0.75);
      Models.cottage(mb, p.x, heightAt(is, p.x, p.z) - 0.25, p.z, facingYaw(a), 0.72, { wall: '#d9c9ac', roof: '#7e5140' });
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
    };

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
      buildIslandProps(mb, is, L, excl);
      buildHarborProps(mb, is, L);
      buildCottages(mb, is, L);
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
    }

    // Harbour mailboxes: Lantern Cay holds the letter, Windmill Rise receives it.
    {
      const e = layout.lantern.harbor.end;
      Models.mailbox(mb, e.x, 1.2, e.z, 0, { color: Models.C.coral, roof: Models.C.red });
      const we = layout.windmill.harbor.end;
      Models.mailbox(mb, we.x, 1.2, we.z, 0.5, { color: '#2b8a9c', roof: '#1d6675' });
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
    };
    world.boat = { wake: [0, 0.05, -3.0], mastTop: [0, 8.35, 0.35] };
    // build boat meshes separately so the glow lantern stays a distinct additive mesh
    {
      const bm = new TIDE.MeshBuilder(), gm = new TIDE.MeshBuilder();
      world.boat = Models.boat(bm, gm);
      world.meshes.boat = bm.build(gl);
      world.meshes.boatGlow = gm.build(gl);
    }

    // Legend and discovery data.
    world.landmarkByIsland = {};
    for (const lm of world.landmarks) world.landmarkByIsland[lm.islandId] = lm;
    world.radiusAt = radiusAt;
    world.heightAt = heightAt;
    world.env = {
      sunDir: norm3([-0.48, 0.235, -0.845]),
      sunColor: [1.5, 0.68, 0.3],
      skyAmbient: [0.62, 0.58, 0.52], groundAmbient: [0.30, 0.23, 0.17],
      zenith: [0.038, 0.085, 0.22], mid: [0.42, 0.16, 0.24], horizon: [1.05, 0.52, 0.24], ground: [0.68, 0.34, 0.2],
      cloudLit: [1.1, 0.70, 0.48], cloudDark: [0.48, 0.25, 0.34],
      fogColor: [0.73, 0.40, 0.24], fogDensity: 0.00062,
      waterDeep: [0.018, 0.085, 0.13], waterShallow: [0.045, 0.28, 0.29],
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
