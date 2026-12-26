// Tidebound Isles — the brass minimap and the full parchment sea chart.
// Both are drawn with Canvas 2D from the same world data the 3D game uses.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const TAU = Math.PI * 2;

  const ISLAND_MAP_COLORS = {
    lantern: ['#7aa35f', '#d6c783', '#4f7a50'],
    windmill: ['#a3ad5a', '#e0cf86', '#6e8a4c'],
    ember: ['#6d5957', '#b09580', '#4c3d42'],
    shrine: ['#4a947c', '#bdd0a5', '#346a5b'],
    wreck: ['#84975f', '#dcc38a', '#587749'],
  };
  const ISLAND_LABEL_OFFSET = {
    lantern: [0, 132], windmill: [0, 100], ember: [70, 140], shrine: [0, 104], wreck: [0, 86],
  };
  const LM_TYPE_LABEL = {
    lighthouse: 'lighthouse', windmill: 'windmill', volcano: 'volcano', shrine: 'shrine',
    shipwreck: 'shipwreck', crane: 'harbor cranes', watchtower: 'watchtower', arch: 'sea arch',
    whalebone: 'whale bones', bell: 'sunken bell', grotto: 'crystal cave', stones: 'standing stones',
    brazier: 'signal fire', pools: 'tide pools', steps: 'stone steps', masts: 'wreck masts',
    driftwood: 'driftwood gate', stack: 'sea stack', islet: 'shrine islet', buoys: 'buoy chain',
  };

  function islandPath(ctx, world, is, tx) {
    ctx.beginPath();
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU;
      const R = world.radiusAt(is, a);
      const p = tx(is.center[0] + Math.cos(a) * R, is.center[1] + Math.sin(a) * R);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
  }

  function star(ctx, x, y, r, n = 5, inner = 0.45) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      const rr = i % 2 ? r * inner : r;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
  }

  function drawBoatIcon(ctx, x, y, heading, s = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(Math.sin(heading), -Math.cos(heading)));
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(0, 2 * s, 10 * s, 16 * s, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3d2';
    ctx.beginPath(); ctx.moveTo(0, -16 * s); ctx.lineTo(9 * s, 10 * s); ctx.lineTo(0, 5 * s); ctx.lineTo(-9 * s, 10 * s); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#173d47'; ctx.lineWidth = 2.5 * s; ctx.stroke();
    ctx.fillStyle = '#ff8a57';
    ctx.beginPath(); ctx.moveTo(0, -16 * s); ctx.lineTo(0, 8 * s); ctx.lineTo(11 * s, 5 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffcf5a'; ctx.beginPath(); ctx.arc(0, 0, 2.5 * s, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawBoatArrow(ctx, x, y, ang, s) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = '#ffd36a'; ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.7, s * 0.6); ctx.lineTo(-s * 0.35, 0); ctx.lineTo(-s * 0.7, -s * 0.6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawPin(ctx, x, y, num, discovered, r = 10.5) {
    ctx.save();
    ctx.shadowColor = 'rgba(45,30,12,.35)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = discovered ? '#e7b24a' : '#f8ebca'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#3d2d1d'; ctx.lineWidth = 2.3; ctx.stroke();
    ctx.fillStyle = '#312416'; ctx.font = '700 ' + (r * 1.32).toFixed(0) + 'px Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(num), x, y + 0.8);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  // Top compass strip: cardinal points, landmark ticks and the tracked objective tick.
  function drawCompass(canvas, state) {
    const W = 900, H = 68;
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(2, 2, W - 4, H - 4, 16);
    ctx.fillStyle = 'rgba(7, 34, 43, .84)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 135, .52)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.clip();
    const headingDeg = ((state.player.heading * 180 / Math.PI) + 180 + 360) % 360;
    const span = 104, px = W / span, c = W / 2;
    const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let d = Math.floor((headingDeg - span / 2) / 5) * 5; d <= headingDeg + span / 2; d += 5) {
      const m = ((d % 360) + 360) % 360, x = c + (d - headingDeg) * px;
      if (m % 45 === 0) {
        ctx.strokeStyle = m === 0 ? '#ffd36a' : 'rgba(255,236,196,.92)'; ctx.lineWidth = m % 90 === 0 ? 3.5 : 2.4;
        ctx.beginPath(); ctx.moveTo(x, H - 8); ctx.lineTo(x, H - 26); ctx.stroke();
        ctx.font = (m % 90 === 0 ? '700 20px' : '700 15px') + ' "Segoe UI", sans-serif';
        ctx.fillStyle = m === 0 ? '#ffd36a' : '#ffe8b8'; ctx.textAlign = 'center';
        ctx.fillText(cardinals[m / 45], x, 23);
      } else if (m % 15 === 0) {
        ctx.strokeStyle = 'rgba(255,234,190,.58)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, H - 8); ctx.lineTo(x, H - 18); ctx.stroke();
      } else { ctx.strokeStyle = 'rgba(255,234,190,.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, H - 8); ctx.lineTo(x, H - 13); ctx.stroke(); }
    }
    const bearingTo = (x, z) => ((Math.atan2(x - state.player.x, -(z - state.player.z)) * 180 / Math.PI) + 360) % 360;
    let tickCount = 0;
    for (const lm of state.world.landmarks || []) {
      const b = bearingTo(lm.x, lm.z); let delta = ((b - headingDeg + 540) % 360) - 180;
      if (Math.abs(delta) > span / 2) continue;
      tickCount++;
      const x = c + delta * px, got = state.landmarks && state.landmarks.has(lm.id);
      ctx.strokeStyle = got ? '#e9c25c' : 'rgba(255,235,190,.34)'; ctx.lineWidth = got ? 3 : 2;
      ctx.beginPath(); ctx.moveTo(x, H - 10); ctx.lineTo(x, H - 27); ctx.stroke();
      if (got) { ctx.beginPath(); ctx.arc(x, H - 30, 3.2, 0, TAU); ctx.fillStyle = '#ffe08a'; ctx.fill(); }
    }
    if (state.target) {
      const b = bearingTo(state.target.x, state.target.z); let delta = ((b - headingDeg + 540) % 360) - 180;
      const clamped = Math.max(-span / 2 + 8, Math.min(span / 2 - 8, delta));
      const x = c + clamped * px;
      ctx.fillStyle = '#ffd36a'; ctx.strokeStyle = '#5c3a1d'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(x, 4); ctx.lineTo(x - 8, 18); ctx.lineTo(x + 8, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.font = '700 12px "Segoe UI", sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#fff5d9'; ctx.fillText('OBJECTIVE', x, 35);
    }
    // Center notch and heading readout.
    ctx.beginPath(); ctx.moveTo(c, 44); ctx.lineTo(c - 7, H); ctx.lineTo(c + 7, H); ctx.closePath();
    ctx.fillStyle = '#ffd36a'; ctx.fill();
    const ix = Math.round(headingDeg) % 360, cc = cardinals[Math.round(headingDeg / 45) % 8];
    ctx.font = '700 15px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff1ce';
    ctx.fillText(cc + '  ' + ix + '°', c, H - 13);
    canvas._lastHeading = Math.round(headingDeg);
    canvas._lastTicks = tickCount;
    canvas._lastHasTarget = !!state.target;
    ctx.restore();
  }

  // ---------- Minimap (top-right, local radar around the boat) ----------
  function drawMinimap(canvas, state) {
    const S = 600;
    if (canvas.width !== S) canvas.width = S;
    if (canvas.height !== S) canvas.height = S;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S, S);
    const c = S / 2, R = 270;
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, R, 0, TAU); ctx.clip();
    const g = ctx.createRadialGradient(c - 70, c - 90, 10, c, c, R);
    g.addColorStop(0, '#1d7180'); g.addColorStop(0.6, '#115769'); g.addColorStop(1, '#0a3a4c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, rr = 20 + (i * 37) % 250;
      ctx.strokeStyle = 'rgba(213,236,220,.06)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 18 + (i % 4) * 9, 0, TAU); ctx.stroke();
    }
    const range = 190;
    const sc = (R - 12) / range;
    const tx = (wx, wz) => [c + (wx - state.player.x) * sc, c + (wz - state.player.z) * sc];
    ctx.strokeStyle = 'rgba(245,225,175,.16)'; ctx.lineWidth = 1.5;
    for (const f of [0.35, 0.68]) { ctx.beginPath(); ctx.arc(c, c, R * f, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(c - R, c); ctx.lineTo(c + R, c); ctx.moveTo(c, c - R); ctx.lineTo(c, c + R); ctx.stroke();

    for (const lane of state.world.lanes) {
      ctx.strokeStyle = 'rgba(255,222,150,.32)'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 9]);
      ctx.beginPath();
      lane.points.forEach((p, i) => { const q = tx(p.x, p.z); if (!i) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
      ctx.stroke();
    }
    ctx.setLineDash([]);

    for (const is of state.world.islands) {
      islandPath(ctx, state.world, is, tx);
      ctx.fillStyle = state.discovered.has(is.id) ? ISLAND_MAP_COLORS[is.id][0] : '#3f5d58';
      ctx.fill();
      ctx.strokeStyle = '#e6d19a'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = 'rgba(25,48,50,.55)'; ctx.lineWidth = 1.5; ctx.stroke();
      const q = tx(is.center[0], is.center[1]);
      if (Math.hypot(q[0] - c, q[1] - c) < R - 40) {
        ctx.font = '600 23px Georgia, serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,35,40,.65)'; ctx.strokeText(is.name, q[0], q[1] + 6);
        ctx.fillStyle = '#ffefc9'; ctx.fillText(is.name, q[0], q[1] + 6);
      }
    }
    // Nearby landmark pins (gold when charted, pale outline when not).
    const lms = state.world.landmarks || [];
    for (const lm of lms) {
      const q = tx(lm.x, lm.z);
      if (Math.hypot(q[0] - c, q[1] - c) > R - 12) continue;
      const got = state.landmarks && state.landmarks.has(lm.id);
      ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = got ? '#ffd36a' : 'rgba(255,239,205,.3)'; ctx.strokeStyle = got ? '#3c2c1d' : 'rgba(255,239,205,.65)'; ctx.lineWidth = 2;
      ctx.fillRect(-5, -5, 10, 10); ctx.strokeRect(-5, -5, 10, 10); ctx.restore();
    }
    // Tide pearls as cyan dots.
    for (const pearl of state.world.pearls || []) {
      if (state.pearls && state.pearls.has(pearl.id)) continue;
      const q = tx(pearl.x, pearl.z);
      if (Math.hypot(q[0] - c, q[1] - c) > R - 14) continue;
      ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, TAU); ctx.fillStyle = '#c8fbff'; ctx.fill();
      ctx.strokeStyle = '#1c6675'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const lh of state.world.lighthouses) {
      const q = tx(lh.x, lh.z);
      ctx.fillStyle = state.lit.has(lh.id) ? '#ffd36a' : 'rgba(255,239,205,.5)';
      ctx.beginPath(); ctx.arc(q[0], q[1], 6, 0, TAU); ctx.fill();
    }
    for (let i = 0; i < state.world.rings.length; i++) {
      const r = state.world.rings[i]; const q = tx(r.x, r.z);
      const next = state.regatta.active && i === state.regatta.index;
      ctx.beginPath(); ctx.arc(q[0], q[1], next ? 11 : 5, 0, TAU);
      ctx.fillStyle = next ? '#fff1a8' : 'rgba(255,191,86,.8)'; ctx.fill();
      if (next) { ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(q[0], q[1], 17, 0, TAU); ctx.stroke(); }
    }
    if (state.target) {
      let q = tx(state.target.x, state.target.z);
      let dx = q[0] - c, dy = q[1] - c;
      const d = Math.hypot(dx, dy);
      if (d > R - 28) { q = [c + (dx / d) * (R - 28), c + (dy / d) * (R - 28)]; }
      star(ctx, q[0], q[1], 17, 4, 0.42);
      ctx.fillStyle = '#ffe27b'; ctx.fill();
      ctx.strokeStyle = '#513517'; ctx.lineWidth = 3; ctx.stroke();
      if (d > R - 28) drawBoatArrow(ctx, q[0], q[1], Math.atan2(dy, dx), 16);
    }
    drawBoatIcon(ctx, c, c, state.player.heading, 0.82);
    ctx.restore();

    ctx.lineWidth = 12; ctx.strokeStyle = '#d5aa5f'; ctx.beginPath(); ctx.arc(c, c, R, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(38,47,44,.85)'; ctx.beginPath(); ctx.arc(c, c, R - 7, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(c, c, R + 7, 0, TAU); ctx.strokeStyle = 'rgba(38,47,44,.7)'; ctx.stroke();
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * TAU;
      ctx.strokeStyle = i % 4 === 0 ? '#3d2d1d' : 'rgba(61,45,29,.45)'; ctx.lineWidth = i % 4 === 0 ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * (R - 15), c + Math.sin(a) * (R - 15)); ctx.lineTo(c + Math.cos(a) * (R - 5), c + Math.sin(a) * (R - 5)); ctx.stroke();
    }
    ctx.font = '700 40px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff1d0';
    ctx.strokeStyle = '#0c2e39'; ctx.lineWidth = 7; ctx.strokeText('N', c, 46); ctx.fillText('N', c, 46);
  }

  // ---------- Full chart (1920×1080 logical canvas, scaled to fit) ----------
  function drawFullMap(canvas, state) {
    const W = state.width || 1920, H = state.height || 1080;
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(W / 1920, 0, 0, H / 1080, 0, 0);
    ctx.clearRect(0, 0, 1920, 1080);
    const world = state.world;
    const discovered = state.discovered || new Set();
    const foundLm = state.landmarks || new Set();
    const pearlsGot = state.pearls || new Set();
    const photosGot = state.photos || new Set();
    const metNpcs = state.metNpcs || new Set();
    const bottlesGot = state.bottles || new Set();
    const questsDone = state.questsDone || 0;

    // parchment
    const bg = ctx.createRadialGradient(960, 520, 80, 960, 540, 1400);
    bg.addColorStop(0, '#f8ebc8'); bg.addColorStop(0.62, '#ecd4a4'); bg.addColorStop(1, '#c59d68');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1920, 1080);
    for (let i = 0; i < 5200; i++) {
      const x = TIDE.hash2(i, 3, 11) * 1920, y = TIDE.hash2(i, 7, 19) * 1080;
      ctx.fillStyle = i % 3 ? 'rgba(91,64,34,.05)' : 'rgba(255,248,226,.08)';
      ctx.fillRect(x, y, 1 + (i % 3), 1 + (i % 2));
    }
    const vg = ctx.createRadialGradient(960, 540, 420, 960, 540, 1320);
    vg.addColorStop(0, 'rgba(70,40,15,0)'); vg.addColorStop(1, 'rgba(70,40,15,.34)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, 1920, 1080);

    // frames
    ctx.strokeStyle = '#3c2d20'; ctx.lineWidth = 8; ctx.strokeRect(28, 24, 1864, 1032);
    ctx.strokeStyle = '#a67d45'; ctx.lineWidth = 3; ctx.strokeRect(44, 40, 1832, 1000);
    ctx.strokeStyle = 'rgba(60,45,32,.55)'; ctx.lineWidth = 2; ctx.strokeRect(53, 49, 1814, 982);

    // title block
    ctx.textAlign = 'center';
    ctx.font = '700 58px "Palatino Linotype", Georgia, serif'; ctx.fillStyle = '#2e261c';
    ctx.fillText('CHART  OF  THE  TIDEBOUND  ISLES', 960, 90);
    ctx.font = 'italic 23px Georgia, serif'; ctx.fillStyle = '#5b4832';
    ctx.fillText('Five isles · ' + world.landmarks.length + ' landmarks · twelve voyages · one long golden hour', 960, 122);
    ctx.strokeStyle = '#7d633e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(660, 138); ctx.lineTo(1260, 138); ctx.stroke();
    star(ctx, 960, 138, 9, 4, 0.35); ctx.fillStyle = '#7d633e'; ctx.fill();

    // chart sea panel
    const panel = { x: 64, y: 156, w: 1792, h: 866 };
    ctx.save();
    ctx.beginPath(); ctx.roundRect(panel.x, panel.y, panel.w, panel.h, 22); ctx.clip();
    const sea = ctx.createLinearGradient(0, panel.y, 0, panel.y + panel.h);
    sea.addColorStop(0, 'rgba(100,164,157,.20)'); sea.addColorStop(1, 'rgba(37,111,117,.32)');
    ctx.fillStyle = sea; ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    for (let i = 0; i < 10; i++) {
      ctx.strokeStyle = 'rgba(48,77,73,.12)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(panel.x, 214 + i * 82); ctx.lineTo(panel.x + panel.w, 214 + i * 82); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(148 + i * 182, panel.y); ctx.lineTo(148 + i * 182, panel.y + panel.h); ctx.stroke();
    }
    const soundings = ['12', '18', '7', '24', '9', '31', '16', '5', '22', '14', '28', '11', '19', '8', '33'];
    ctx.font = 'italic 15px Georgia, serif'; ctx.fillStyle = 'rgba(42,74,74,.36)'; ctx.textAlign = 'center';
    for (let i = 0; i < 74; i++) {
      const x = 430 + TIDE.hash2(i, 1, 55) * 1060, y = 190 + TIDE.hash2(i, 2, 66) * 800;
      let near = false;
      for (const is of world.islands) { const q = [960 + (is.center[0] - 5) * 1.35, 590 + (is.center[1] - 20) * 1.35]; if (Math.hypot(x - q[0], y - q[1]) < is.radius * 1.35 * 1.2) near = true; }
      if (!near) ctx.fillText(soundings[i % soundings.length], x, y);
    }
    ctx.strokeStyle = 'rgba(41,99,100,.22)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 46; i++) {
      const x = 440 + TIDE.hash2(i, 21, 7) * 1040, y = 186 + TIDE.hash2(i, 22, 8) * 806;
      ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.quadraticCurveTo(x - 4.5, y - 4.5, x, y); ctx.quadraticCurveTo(x + 4.5, y + 4.5, x + 9, y); ctx.stroke();
    }

    // projection
    const scale = 1.35, cx = 960, cy = 590;
    const tx = (wx, wz) => [cx + (wx - 5) * scale, cy + (wz - 20) * scale];

    // sailing lanes
    ctx.setLineDash([10, 11]); ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(38,84,82,.62)';
    for (const lane of world.lanes) {
      ctx.beginPath();
      lane.points.forEach((p, i) => { const q = tx(p.x, p.z); if (!i) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const lane of world.lanes) {
      for (let i = 10; i < lane.points.length - 8; i += 5) {
        const q = tx(lane.points[i].x, lane.points[i].z);
        ctx.beginPath(); ctx.arc(q[0], q[1], 4.5, 0, TAU); ctx.fillStyle = '#b85c40'; ctx.fill();
        ctx.strokeStyle = '#4c2d20'; ctx.lineWidth = 1.3; ctx.stroke();
      }
    }

    // whale route and glide launches (round 4)
    if (world.whaleRoute && world.whaleRoute.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(44,122,150,.60)'; ctx.lineWidth = 2.4; ctx.setLineDash([4, 8]);
      ctx.beginPath();
      world.whaleRoute.forEach((p, i) => { const q = tx(p.x, p.z); if (!i) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
      ctx.stroke(); ctx.restore();
      const q = tx(world.whaleRoute[1].x, world.whaleRoute[1].z);
      ctx.save(); ctx.translate(q[0], q[1]); ctx.fillStyle = '#2e5870'; ctx.strokeStyle = '#163744'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.ellipse(0, 0, 15, 6.5, 0.1, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-26, -8); ctx.lineTo(-23, 0); ctx.lineTo(-26, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    for (const site of world.glideSites || []) {
      const q = tx(site.x, site.z);
      ctx.beginPath(); ctx.moveTo(q[0], q[1] - 24); ctx.lineTo(q[0] - 9, q[1] - 12); ctx.lineTo(q[0] + 9, q[1] - 12); ctx.closePath();
      ctx.fillStyle = '#58e4d0'; ctx.fill(); ctx.strokeStyle = '#174c58'; ctx.lineWidth = 2; ctx.stroke();
    }

    // islands with contours
    for (const is of world.islands) {
      const colors = ISLAND_MAP_COLORS[is.id];
      const center = tx(is.center[0], is.center[1]);
      islandPath(ctx, world, is, tx);
      ctx.lineWidth = 24; ctx.strokeStyle = 'rgba(72,151,146,.22)'; ctx.stroke();
      ctx.lineWidth = 11; ctx.strokeStyle = 'rgba(223,205,155,.72)'; ctx.stroke();
      const ig = ctx.createRadialGradient(center[0] - 24, center[1] - 28, 8, center[0], center[1], is.radius * scale);
      ig.addColorStop(0, colors[0]); ig.addColorStop(0.7, colors[1]); ig.addColorStop(1, colors[2]);
      ctx.fillStyle = ig; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#3a3a2c'; ctx.stroke();
      ctx.save(); ctx.clip();
      for (const [f, al] of [[0.68, 0.28], [0.42, 0.42], [0.2, 0.32]]) {
        ctx.beginPath();
        for (let i = 0; i <= 42; i++) {
          const a = (i / 42) * TAU, R = world.radiusAt(is, a) * f;
          const p = tx(is.center[0] + Math.cos(a) * R, is.center[1] + Math.sin(a) * R);
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        }
        ctx.closePath(); ctx.strokeStyle = 'rgba(45,42,27,' + al + ')'; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    }

    // island name plates (manually offset to clear the ring course)
    for (const is of world.islands) {
      const center = tx(is.center[0], is.center[1]);
      const off = ISLAND_LABEL_OFFSET[is.id] || [0, 100];
      const lx = center[0] + off[0], ly = center[1] + off[1];
      ctx.textAlign = 'center'; ctx.font = '700 29px "Palatino Linotype", Georgia, serif';
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(250,235,200,.88)'; ctx.strokeText(is.name, lx, ly);
      ctx.fillStyle = '#2f2a1e'; ctx.fillText(is.name, lx, ly);
      ctx.font = 'italic 17px Georgia, serif'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(250,235,200,.8)';
      ctx.strokeText(is.epithet, lx, ly + 22); ctx.fillStyle = '#5b4730'; ctx.fillText(is.epithet, lx, ly + 22);
      if (discovered.has(is.id)) { ctx.font = '700 14px Georgia, serif'; ctx.fillStyle = '#9c5e27'; ctx.fillText('✦  CHARTED', lx, ly + 41); }
    }

    // regatta course
    const seq = [world.regattaStart, ...world.rings, world.regattaStart];
    ctx.strokeStyle = 'rgba(169,92,37,.78)'; ctx.lineWidth = 3.6; ctx.setLineDash([7, 9]);
    ctx.beginPath();
    seq.forEach((p, i) => { const q = tx(p.x, p.z); if (!i) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
    ctx.stroke(); ctx.setLineDash([]);
    for (let i = 0; i < world.rings.length; i++) {
      const r = world.rings[i], q = tx(r.x, r.z);
      const next = state.regatta && state.regatta.active && i === state.regatta.index;
      ctx.beginPath(); ctx.arc(q[0], q[1], next ? 15 : 11, 0, TAU);
      ctx.fillStyle = next ? '#ffe98d' : '#f6d58a'; ctx.fill();
      ctx.strokeStyle = next ? '#9a4c28' : '#7a5c2d'; ctx.lineWidth = next ? 4 : 2.6; ctx.stroke();
      ctx.fillStyle = '#4d351d'; ctx.font = '700 13px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), q[0], q[1] + 0.8);
      if (next) { ctx.strokeStyle = '#a95527'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(q[0], q[1], 21, 0, TAU); ctx.stroke(); }
    }
    ctx.textBaseline = 'alphabetic';
    {
      const q = tx(world.regattaStart.x, world.regattaStart.z);
      ctx.save(); ctx.translate(q[0], q[1]);
      ctx.fillStyle = '#a95527'; ctx.beginPath(); ctx.moveTo(0, -23); ctx.lineTo(19, -15); ctx.lineTo(0, -7); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#3e2e20'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(0, -23); ctx.lineTo(0, 12); ctx.stroke();
      ctx.restore();
    }

    // tide pearls (uncollected) and photo viewpoints
    for (const pearl of world.pearls) {
      if (pearlsGot.has(pearl.id)) continue;
      const q = tx(pearl.x, pearl.z);
      ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, TAU); ctx.fillStyle = '#d6fdff'; ctx.fill();
      ctx.strokeStyle = '#1f6e7c'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.beginPath(); ctx.arc(q[0] - 2, q[1] - 2, 2, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
    }
    for (const ph of world.photoSpots || []) {
      if (photosGot.has(ph.id)) continue;
      const q = tx(ph.x, ph.z);
      ctx.strokeStyle = '#8c4c22'; ctx.lineWidth = 2.4; ctx.strokeRect(q[0] - 7, q[1] - 6, 14, 12);
      ctx.fillStyle = '#ffd15c'; ctx.fillRect(q[0] - 3, q[1] - 3, 6, 6);
    }
    // Message bottles: little sea-glass lozenges.
    for (const bt of world.bottles || []) {
      if (bottlesGot.has(bt.id)) continue;
      const q = tx(bt.x, bt.z);
      ctx.beginPath(); ctx.ellipse(q[0], q[1], 5, 8, 0.35, 0, TAU);
      ctx.fillStyle = '#a8fff0'; ctx.fill(); ctx.strokeStyle = '#1d7476'; ctx.lineWidth = 2; ctx.stroke();
    }

    // every landmark gets a numbered pin (the register on the left carries its name)
    (world.landmarks || []).forEach((lm, i) => {
      const q = tx(lm.x, lm.z);
      drawPin(ctx, q[0], q[1], i + 1, foundLm.has(lm.id), 10.5);
    });

    // tracked objective star and its plotted course
    if (state.target) {
      const q = tx(state.target.x, state.target.z);
      const pq0 = tx(state.player.x, state.player.z);
      ctx.save(); ctx.setLineDash([5, 10]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(155,78,38,.72)';
      ctx.beginPath(); ctx.moveTo(pq0[0], pq0[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.restore();
      star(ctx, q[0], q[1], 19, 5, 0.45);
      ctx.fillStyle = '#ffe27b'; ctx.fill(); ctx.strokeStyle = '#5e361a'; ctx.lineWidth = 3; ctx.stroke();
      ctx.textAlign = 'center'; ctx.font = '700 16px "Segoe UI", sans-serif'; ctx.fillStyle = '#7a4a20';
      ctx.fillText('TRACKED VOYAGE — ' + state.target.label, 960, 181);
    }

    // player boat
    const pq = tx(state.player.x, state.player.z);
    ctx.beginPath(); ctx.arc(pq[0], pq[1], 22, 0, TAU); ctx.fillStyle = 'rgba(255,244,210,.82)'; ctx.fill();
    ctx.strokeStyle = '#37505a'; ctx.lineWidth = 2; ctx.stroke();
    drawBoatIcon(ctx, pq[0], pq[1], state.player.heading, 0.95);
    ctx.restore(); // end sea clip

    // sea panel border
    ctx.strokeStyle = '#6a5231'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(panel.x, panel.y, panel.w, panel.h, 22); ctx.stroke();

    // legend panel (left, inside the chart)
    drawLegend(ctx, 82, 174, 482, 238);

    // landmark register (left, two columns)
    drawLandmarkRegister(ctx, 82, 424, 482, 576, world.landmarks || [], foundLm);

    // compass rose and voyage tally (right)
    drawCompassRose(ctx, 1728, 272, 72);
    drawTallyPanel(ctx, 1548, 404, 288, 270, {
      islands: discovered.size, islandsTotal: world.islands.length,
      landmarks: foundLm.size, landmarksTotal: (world.landmarks || []).length,
      pearls: pearlsGot.size, pearlsTotal: (world.pearls || []).length,
      bottles: bottlesGot.size, bottlesTotal: (world.bottles || []).length,
      photos: photosGot.size, photosTotal: (world.photoSpots || []).length,
      townsfolk: metNpcs.size, townsfolkTotal: (world.npcs || []).length,
      quests: questsDone, questsTotal: 12,
    });

    // footer
    ctx.textAlign = 'center'; ctx.font = '600 20px "Segoe UI", sans-serif'; ctx.fillStyle = '#3c2d20';
    ctx.fillText('M  or  ESC   —   fold the chart and return to the helm', 960, 1050);
    ctx.textAlign = 'right'; ctx.font = 'italic 16px Georgia, serif'; ctx.fillStyle = '#5c4a35';
    ctx.fillText('Tidebound Isles · fixed seed 20261225', 1822, 1050);
  }

  function drawLegend(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(250,238,206,.90)'; ctx.strokeStyle = '#7a5d3a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3d2e1e'; ctx.font = '700 22px "Palatino Linotype", Georgia, serif'; ctx.textAlign = 'left';
    ctx.fillText('LEGEND', x + 20, y + 32);
    const rows = [
      ['boat', 'Your boat'], ['star', 'Tracked objective'], ['ring', 'Regatta ring'], ['lane', 'Sailing lane'],
      ['pin', 'Landmark (numbered)'], ['pearl', 'Tide pearl'], ['bottle', 'Message bottle'],
      ['glide', 'Glide launch'], ['whale', 'Whale route'], ['people', 'Townsfolk / viewpoint'],
    ];
    rows.forEach(([kind, text], i) => {
      const ry = y + 54 + i * 18.6;
      if (kind === 'boat') drawBoatIcon(ctx, x + 32, ry - 4, 0.6, 0.48);
      else if (kind === 'star') { star(ctx, x + 32, ry - 4, 9, 5, 0.45); ctx.fillStyle = '#ffd45a'; ctx.fill(); ctx.strokeStyle = '#5e361a'; ctx.lineWidth = 2; ctx.stroke(); }
      else if (kind === 'ring') { ctx.beginPath(); ctx.arc(x + 32, ry - 4, 7, 0, TAU); ctx.strokeStyle = '#a95527'; ctx.lineWidth = 3.5; ctx.stroke(); }
      else if (kind === 'lane') { ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(x + 20, ry - 4); ctx.lineTo(x + 44, ry - 4); ctx.strokeStyle = '#38635c'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.setLineDash([]); }
      else if (kind === 'pin') drawPin(ctx, x + 32, ry - 4, 8, true, 8.5);
      else if (kind === 'pearl') { ctx.beginPath(); ctx.arc(x + 32, ry - 4, 6, 0, TAU); ctx.fillStyle = '#d6fdff'; ctx.fill(); ctx.strokeStyle = '#1f6e7c'; ctx.lineWidth = 2; ctx.stroke(); }
      else if (kind === 'bottle') { ctx.beginPath(); ctx.ellipse(x + 32, ry - 4, 4.5, 7, 0.35, 0, TAU); ctx.fillStyle = '#a8fff0'; ctx.fill(); ctx.strokeStyle = '#1d7476'; ctx.lineWidth = 2; ctx.stroke(); }
      else if (kind === 'glide') { ctx.beginPath(); ctx.moveTo(x + 32, ry - 12); ctx.lineTo(x + 25, ry - 2); ctx.lineTo(x + 39, ry - 2); ctx.closePath(); ctx.fillStyle = '#58e4d0'; ctx.fill(); ctx.strokeStyle = '#174c58'; ctx.lineWidth = 1.8; ctx.stroke(); }
      else if (kind === 'whale') { ctx.beginPath(); ctx.ellipse(x + 31, ry - 4, 9, 4.2, 0.1, 0, TAU); ctx.fillStyle = '#2e5870'; ctx.fill(); ctx.beginPath(); ctx.moveTo(x + 23, ry - 4); ctx.lineTo(x + 16, ry - 9); ctx.lineTo(x + 18, ry - 4); ctx.lineTo(x + 16, ry + 1); ctx.closePath(); ctx.fill(); }
      else { ctx.fillStyle = '#1f6e7c'; ctx.beginPath(); ctx.arc(x + 32, ry - 4, 5.5, 0, TAU); ctx.fill(); ctx.strokeStyle = '#7a5d3a'; ctx.lineWidth = 2; ctx.strokeRect(x + 24, ry - 10, 16, 12); }
      ctx.font = '14px "Segoe UI", sans-serif'; ctx.fillStyle = '#3d2e1e'; ctx.textAlign = 'left';
      ctx.fillText(text, x + 54, ry + 1);
    });
    ctx.restore();
  }

  function drawLandmarkRegister(ctx, x, y, w, h, landmarks, found) {
    ctx.save();
    ctx.fillStyle = 'rgba(250,238,206,.92)'; ctx.strokeStyle = '#7a5d3a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3d2e1e'; ctx.font = '700 20px "Palatino Linotype", Georgia, serif'; ctx.textAlign = 'left';
    ctx.fillText('LANDMARK REGISTER', x + 18, y + 30);
    ctx.font = 'italic 13px Georgia, serif'; ctx.fillStyle = '#6a5338';
    ctx.fillText(landmarks.length + ' numbered pins on the chart · two columns', x + 18, y + 49);
    const perCol = Math.ceil(landmarks.length / 2), colW = w / 2, rowH = 34;
    landmarks.forEach((lm, i) => {
      const col = i < perCol ? 0 : 1, row = i < perCol ? i : i - perCol;
      const sx = x + 14 + col * colW, ry = y + 68 + row * rowH;
      const got = found.has(lm.id);
      ctx.beginPath(); ctx.arc(sx + 12, ry - 4, 10.5, 0, TAU);
      ctx.fillStyle = got ? '#e7b24a' : '#f1dfb8'; ctx.fill(); ctx.strokeStyle = '#5b432b'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#312416'; ctx.font = '700 12.5px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), sx + 12, ry - 3.2);
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      ctx.fillStyle = got ? '#2f2a1e' : '#4e3e2a'; ctx.font = '700 15.5px "Palatino Linotype", Georgia, serif';
      ctx.fillText(lm.name, sx + 30, ry);
      ctx.font = '10.5px "Segoe UI", sans-serif'; ctx.fillStyle = '#7a6246';
      ctx.fillText(LM_TYPE_LABEL[lm.type] || lm.type, sx + 30, ry + 12);
      ctx.textAlign = 'right'; ctx.font = '700 13px Georgia, serif'; ctx.fillStyle = got ? '#a5672c' : 'rgba(122,98,70,.45)';
      ctx.fillText(got ? '✓' : '·', sx + colW - 6, ry);
    });
    ctx.restore();
  }

  function drawTallyPanel(ctx, x, y, w, h, c) {
    ctx.save();
    ctx.fillStyle = 'rgba(250,238,206,.90)'; ctx.strokeStyle = '#7a5d3a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3d2e1e'; ctx.font = '700 20px "Palatino Linotype", Georgia, serif'; ctx.textAlign = 'left';
    ctx.fillText('VOYAGE TALLY', x + 20, y + 32);
    const rows = [
      ['Islands charted', c.islands, c.islandsTotal], ['Landmarks found', c.landmarks, c.landmarksTotal],
      ['Tide pearls', c.pearls, c.pearlsTotal], ['Message bottles', c.bottles, c.bottlesTotal],
      ['Postcards taken', c.photos, c.photosTotal],
      ['Townsfolk met', c.townsfolk, c.townsfolkTotal], ['Voyages complete', c.quests, c.questsTotal],
    ];
    rows.forEach(([label, n, total], i) => {
      const ry = y + 62 + i * 29;
      ctx.textAlign = 'left'; ctx.font = '15px "Segoe UI", sans-serif'; ctx.fillStyle = '#3d2e1e';
      ctx.fillText(label, x + 20, ry);
      ctx.textAlign = 'right'; ctx.font = '700 16px Georgia, serif'; ctx.fillStyle = n >= total ? '#2b7b5d' : '#8b4e21';
      ctx.fillText(n + ' / ' + total, x + w - 20, ry);
      ctx.strokeStyle = 'rgba(122,93,58,.18)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 20, ry + 8); ctx.lineTo(x + w - 20, ry + 8); ctx.stroke();
    });
    ctx.restore();
  }

  function drawCompassRose(ctx, x, y, r) {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = '#5a432c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r - 12, 0, TAU); ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU - Math.PI / 2;
      const long = i % 4 === 0, mid = i % 2 === 0;
      ctx.fillStyle = long ? '#5a432c' : mid ? 'rgba(90,67,44,.65)' : 'rgba(90,67,44,.35)';
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * (long ? r - 5 : r * 0.5), Math.sin(a) * (long ? r - 5 : r * 0.5));
      ctx.lineTo(Math.cos(a - 0.2) * 9, Math.sin(a - 0.2) * 9); ctx.lineTo(Math.cos(a) * (long ? 0 : 7), Math.sin(a) * (long ? 0 : 7)); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * (long ? r - 5 : r * 0.5), Math.sin(a) * (long ? r - 5 : r * 0.5));
      ctx.lineTo(Math.cos(a + 0.2) * 9, Math.sin(a + 0.2) * 9); ctx.lineTo(Math.cos(a) * (long ? 0 : 7), Math.sin(a) * (long ? 0 : 7)); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#5a432c'; ctx.font = '700 21px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('N', 0, -r - 10); ctx.fillText('S', 0, r + 28); ctx.fillText('W', -r - 18, 7); ctx.fillText('E', r + 18, 7);
    ctx.restore();
  }

  TIDE.Map = { drawMinimap, drawFullMap, drawCompass };
})();
