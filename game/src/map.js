// Tidebound Isles — the brass minimap and the full parchment sea chart.
// Both are drawn with Canvas 2D from the same world data the 3D game uses.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const TAU = Math.PI * 2;
  const clamp = TIDE.clamp;

  const ISLAND_MAP_COLORS = {
    lantern: ['#729b59', '#c8bd7b', '#4f7a50'],
    windmill: ['#9ba958', '#d6c883', '#6e8a4c'],
    ember: ['#6a5654', '#a78e7d', '#4c3d42'],
    shrine: ['#4a8f78', '#b4c49e', '#346a5b'],
    wreck: ['#7d945d', '#d4bd86', '#587749'],
  };

  function islandPath(ctx, world, is, tx) {
    ctx.beginPath();
    const N = 56;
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
    // sea glass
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

    // faint range rings
    ctx.strokeStyle = 'rgba(245,225,175,.16)'; ctx.lineWidth = 1.5;
    for (const f of [0.35, 0.68]) { ctx.beginPath(); ctx.arc(c, c, R * f, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(c - R, c); ctx.lineTo(c + R, c); ctx.moveTo(c, c - R); ctx.lineTo(c, c + R); ctx.stroke();

    // lanes near the boat
    for (const lane of state.world.lanes) {
      ctx.strokeStyle = 'rgba(255,222,150,.34)'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 9]);
      ctx.beginPath();
      lane.points.forEach((p, i) => { const q = tx(p.x, p.z); if (!i) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // islands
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

    // lighthouse pips
    for (const lh of state.world.lighthouses) {
      const q = tx(lh.x, lh.z);
      ctx.fillStyle = state.lit.has(lh.id) ? '#ffd36a' : 'rgba(255,239,205,.58)';
      ctx.beginPath(); ctx.arc(q[0], q[1], 7, 0, TAU); ctx.fill();
    }

    // ring dots
    for (let i = 0; i < state.world.rings.length; i++) {
      const r = state.world.rings[i]; const q = tx(r.x, r.z);
      const next = state.regatta.active && i === state.regatta.index;
      ctx.beginPath(); ctx.arc(q[0], q[1], next ? 12 : 6, 0, TAU);
      ctx.fillStyle = next ? '#fff1a8' : 'rgba(255,191,86,.8)'; ctx.fill();
      if (next) { ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(q[0], q[1], 19, 0, TAU); ctx.stroke(); }
    }

    // tracked objective, clamped to the rim if far
    if (state.target) {
      let q = tx(state.target.x, state.target.z);
      let dx = q[0] - c, dy = q[1] - c;
      const d = Math.hypot(dx, dy);
      if (d > R - 28) { q = [c + (dx / d) * (R - 28), c + (dy / d) * (R - 28)]; }
      star(ctx, q[0], q[1], 18, 4, 0.42);
      ctx.fillStyle = '#ffe27b'; ctx.fill();
      ctx.strokeStyle = '#513517'; ctx.lineWidth = 3; ctx.stroke();
      if (d > R - 28) drawBoatArrow(ctx, q[0], q[1], Math.atan2(dy, dx), 17);
    }

    drawBoatIcon(ctx, c, c, state.player.heading, 0.82);
    ctx.restore();

    // brass rim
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

  function drawBoatArrow(ctx, x, y, ang, s) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = '#ffd36a'; ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.7, s * 0.6); ctx.lineTo(-s * 0.35, 0); ctx.lineTo(-s * 0.7, -s * 0.6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ---------- Full chart ----------
  function drawFullMap(canvas, state) {
    const W = state.width || 1920, H = state.height || 1080;
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // parchment
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.46, 80, W * 0.5, H * 0.5, W * 0.72);
    bg.addColorStop(0, '#f7e8c1'); bg.addColorStop(0.6, '#ecd3a1'); bg.addColorStop(1, '#c9a26d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // paper grain and warm vignette
    for (let i = 0; i < 5200; i++) {
      const x = TIDE.hash2(i, 3, 11) * W, y = TIDE.hash2(i, 7, 19) * H;
      ctx.fillStyle = i % 3 ? 'rgba(91,64,34,.05)' : 'rgba(255,248,226,.08)';
      ctx.fillRect(x, y, 1 + (i % 3), 1 + (i % 2));
    }
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
    vg.addColorStop(0, 'rgba(70,40,15,0)'); vg.addColorStop(1, 'rgba(70,40,15,.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    // frame
    ctx.strokeStyle = '#3c2d20'; ctx.lineWidth = 8; ctx.strokeRect(34, 28, W - 68, H - 56);
    ctx.strokeStyle = '#a67d45'; ctx.lineWidth = 3; ctx.strokeRect(52, 46, W - 104, H - 92);
    ctx.strokeStyle = 'rgba(60,45,32,.6)'; ctx.lineWidth = 2; ctx.strokeRect(62, 56, W - 124, H - 112);

    // title block
    ctx.textAlign = 'center';
    ctx.font = '700 62px "Palatino Linotype", Georgia, serif';
    ctx.fillStyle = '#2e261c'; ctx.fillText('CHART  OF  THE  TIDEBOUND  ISLES', W / 2, 120);
    ctx.font = 'italic 25px Georgia, serif'; ctx.fillStyle = '#5b4832';
    ctx.fillText('A golden-hour archipelago — five isles, three lights, one long way home', W / 2, 158);
    ctx.strokeStyle = '#7d633e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 2 - 290, 176); ctx.lineTo(W / 2 + 290, 176); ctx.stroke();
    star(ctx, W / 2, 176, 12, 4, 0.35); ctx.fillStyle = '#7d633e'; ctx.fill();

    // map projection
    const scale = 1.45, cx = W / 2, cy = H * 0.54;
    const tx = (wx, wz) => [cx + (wx - 5) * scale, cy + (wz - 20) * scale];

    // chart sea: soft teal wash inside a hand-cut border
    ctx.save();
    ctx.beginPath(); ctx.roundRect(86, 198, W - 172, H - 288, 24); ctx.clip();
    const sea = ctx.createLinearGradient(0, 198, 0, H - 90);
    sea.addColorStop(0, 'rgba(94,157,151,.20)'); sea.addColorStop(1, 'rgba(39,113,119,.30)');
    ctx.fillStyle = sea; ctx.fillRect(86, 198, W - 172, H - 288);
    // latitude/longitude grid + tiny soundings
    for (let i = 0; i < 10; i++) {
      ctx.strokeStyle = 'rgba(48,77,73,.14)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(86, 240 + i * 74); ctx.lineTo(W - 86, 240 + i * 74); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(180 + i * 168, 198); ctx.lineTo(180 + i * 168, H - 90); ctx.stroke();
    }
    const words = ['12', '18', '7', '24', '9', '31', '16', '5', '22', '14', '28', '11', '19', '8', '33'];
    ctx.font = 'italic 17px Georgia, serif'; ctx.fillStyle = 'rgba(42,74,74,.42)'; ctx.textAlign = 'center';
    for (let i = 0; i < 90; i++) {
      const x = 110 + TIDE.hash2(i, 1, 55) * (W - 220), y = 220 + TIDE.hash2(i, 2, 66) * (H - 330);
      let nearLand = false;
      for (const is of state.world.islands) if (Math.hypot(x - tx(is.center[0], is.center[1])[0], y - tx(is.center[0], is.center[1])[1]) < is.radius * scale * 1.25) nearLand = true;
      if (!nearLand) ctx.fillText(words[i % words.length], x, y);
    }
    // tiny wave marks
    ctx.strokeStyle = 'rgba(41,99,100,.25)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 60; i++) {
      const x = 100 + TIDE.hash2(i, 21, 7) * (W - 200), y = 210 + TIDE.hash2(i, 22, 8) * (H - 320);
      ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.quadraticCurveTo(x - 5, y - 5, x, y); ctx.quadraticCurveTo(x + 5, y + 5, x + 10, y); ctx.stroke();
    }

    // sailing lanes
    ctx.setLineDash([12, 13]); ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(38,84,82,.62)';
    for (const lane of state.world.lanes) {
      ctx.beginPath();
      lane.points.forEach((p, i) => { const q = tx(p.x, p.z); if (!i) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // buoy rings along lanes
    for (const lane of state.world.lanes) {
      for (let i = 10; i < lane.points.length - 8; i += 5) {
        const q = tx(lane.points[i].x, lane.points[i].z);
        ctx.beginPath(); ctx.arc(q[0], q[1], 5, 0, TAU); ctx.fillStyle = '#b85c40'; ctx.fill();
        ctx.strokeStyle = '#4c2d20'; ctx.lineWidth = 1.4; ctx.stroke();
      }
    }

    // islands
    for (const is of state.world.islands) {
      const colors = ISLAND_MAP_COLORS[is.id];
      const center = tx(is.center[0], is.center[1]);
      // shallow halo
      islandPath(ctx, state.world, is, tx);
      ctx.lineWidth = 26; ctx.strokeStyle = 'rgba(72,151,146,.23)'; ctx.stroke();
      ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(223,205,155,.7)'; ctx.stroke();
      const ig = ctx.createRadialGradient(center[0] - 25, center[1] - 30, 10, center[0], center[1], is.radius * scale);
      ig.addColorStop(0, colors[0]); ig.addColorStop(0.7, colors[1]); ig.addColorStop(1, colors[2]);
      ctx.fillStyle = ig; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#3a3a2c'; ctx.stroke();
      // contours
      ctx.save(); ctx.clip();
      for (const [f, al] of [[0.68, 0.3], [0.42, 0.45], [0.2, 0.35]]) {
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a = (i / 40) * TAU;
          const R = state.world.radiusAt(is, a) * f;
          const p = tx(is.center[0] + Math.cos(a) * R, is.center[1] + Math.sin(a) * R);
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        }
        ctx.closePath(); ctx.strokeStyle = 'rgba(45,42,27,' + al + ')'; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
      // name plate (per-island offsets keep the chart's labels clear of the ring course)
      const nameOffsets = { lantern: 132, windmill: 100, ember: 142, shrine: 102, wreck: 86 };
      const labelY = center[1] + (nameOffsets[is.id] || 100);
      ctx.textAlign = 'center'; ctx.font = '700 30px "Palatino Linotype", Georgia, serif';
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(250,235,200,.8)'; ctx.strokeText(is.name, center[0], labelY);
      ctx.fillStyle = '#2f2a1e'; ctx.fillText(is.name, center[0], labelY);
      ctx.font = 'italic 18px Georgia, serif'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(250,235,200,.75)';
      ctx.strokeText(is.epithet, center[0], labelY + 24); ctx.fillStyle = '#5b4730';
      ctx.fillText(is.epithet, center[0], labelY + 24);
      if (state.discovered.has(is.id)) {
        ctx.fillStyle = '#a5672c'; ctx.font = '700 16px Georgia, serif'; ctx.fillText('✦  CHARTED', center[0], labelY + 44);
      }
      drawLandmarkIcon(ctx, tx, is, state);
    }

    // ring course: dashed amber curve with numbered hoops
    const seq = [state.world.regattaStart, ...state.world.rings, state.world.regattaStart];
    ctx.strokeStyle = 'rgba(169,92,37,.75)'; ctx.lineWidth = 4; ctx.setLineDash([8, 10]);
    ctx.beginPath();
    seq.forEach((p, i) => { const q = tx(p.x, p.z); if (!i) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
    ctx.stroke(); ctx.setLineDash([]);
    for (let i = 0; i < state.world.rings.length; i++) {
      const r = state.world.rings[i], q = tx(r.x, r.z);
      const next = state.regatta.active && i === state.regatta.index;
      ctx.beginPath(); ctx.arc(q[0], q[1], next ? 20 : 14, 0, TAU);
      ctx.fillStyle = next ? '#ffe98d' : '#f6d58a'; ctx.fill();
      ctx.strokeStyle = next ? '#9a4c28' : '#7a5c2d'; ctx.lineWidth = next ? 5 : 3; ctx.stroke();
      ctx.fillStyle = '#4d351d'; ctx.font = '700 17px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), q[0], q[1] + 1);
      if (next) { ctx.strokeStyle = '#a95527'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q[0], q[1], 28, 0, TAU); ctx.stroke(); }
    }
    ctx.textBaseline = 'alphabetic';
    // regatta gate
    {
      const q = tx(state.world.regattaStart.x, state.world.regattaStart.z);
      ctx.save(); ctx.translate(q[0], q[1]); ctx.fillStyle = '#a95527';
      ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(24, -18); ctx.lineTo(0, -8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#3e2e20'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(0, 18); ctx.stroke();
      ctx.font = '700 18px Georgia, serif'; ctx.fillStyle = '#3e2e20'; ctx.textAlign = 'left'; ctx.fillText('REGATTA', 30, -6);
      ctx.restore();
    }

    // letter quest markers
    drawEnvelopeMark(ctx, tx(state.world.letterPickup.x, state.world.letterPickup.z), '#b84830');
    drawEnvelopeMark(ctx, tx(state.world.delivery.x, state.world.delivery.z), '#1f6c7a');

    // tracked objective star
    if (state.target) {
      const q = tx(state.target.x, state.target.z);
      star(ctx, q[0], q[1] - 4, 27, 5, 0.45);
      ctx.fillStyle = '#ffd45a'; ctx.fill(); ctx.strokeStyle = '#5e361a'; ctx.lineWidth = 3.5; ctx.stroke();
    }

    // player boat
    const pq = tx(state.player.x, state.player.z);
    ctx.beginPath(); ctx.arc(pq[0], pq[1], 26, 0, TAU); ctx.fillStyle = 'rgba(255,244,210,.75)'; ctx.fill();
    ctx.strokeStyle = '#37505a'; ctx.lineWidth = 2; ctx.stroke();
    drawBoatIcon(ctx, pq[0], pq[1], state.player.heading, 1.05);

    ctx.restore(); // end sea clip

    // border of the chart sea
    ctx.strokeStyle = '#6a5231'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(86, 198, W - 172, H - 288, 24); ctx.stroke();

    // compass rose (top right)
    drawCompassRose(ctx, W - 190, 340, 88);

    // legend (top left)
    drawLegend(ctx, 104, 214);

    // footer hint
    ctx.textAlign = 'center'; ctx.font = '600 22px "Segoe UI", sans-serif'; ctx.fillStyle = '#3c2d20';
    ctx.fillText('M  or  ESC   —   fold the chart and return to the helm', W / 2, H - 36);
    ctx.textAlign = 'right'; ctx.font = 'italic 17px Georgia, serif'; ctx.fillStyle = '#5c4a35';
    ctx.fillText('Tidebound Isles · fixed seed 20261225', W - 92, H - 36);
  }

  function drawEnvelopeMark(ctx, q, color) {
    ctx.save(); ctx.translate(q[0], q[1] - 28);
    ctx.fillStyle = '#fbf0cf'; ctx.strokeStyle = color; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.rect(-15, -10, 30, 20); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-15, -10); ctx.lineTo(0, 3); ctx.lineTo(15, -10); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 3, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawLandmarkIcon(ctx, tx, is, state) {
    const lm = state.world.landmarkByIsland[is.id];
    const q = tx(lm.x, lm.z);
    ctx.save(); ctx.translate(q[0], q[1]); ctx.lineJoin = 'round';
    if (lm.type === 'lighthouse') {
      ctx.fillStyle = '#f6ecd2'; ctx.strokeStyle = '#2e2c28'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-10, 16); ctx.lineTo(-6, -16); ctx.lineTo(6, -16); ctx.lineTo(10, 16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d95a43'; ctx.fillRect(-8, -8, 16, 6); ctx.fillRect(-9, 2, 18, 6);
      ctx.fillStyle = '#ffd56b'; ctx.beginPath(); ctx.arc(0, -19, 5, 0, TAU); ctx.fill();
    } else if (lm.type === 'windmill') {
      ctx.strokeStyle = '#4b3a26'; ctx.lineWidth = 3;
      ctx.fillStyle = '#eee0bf'; ctx.beginPath(); ctx.moveTo(-8, 18); ctx.lineTo(-5, -8); ctx.lineTo(5, -8); ctx.lineTo(8, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7f4936'; ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(0, -18); ctx.lineTo(9, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      for (let k = 0; k < 4; k++) { ctx.save(); ctx.rotate(k * Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, -37); ctx.strokeStyle = '#4b3a26'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); }
      ctx.fillStyle = '#ffd56b'; ctx.beginPath(); ctx.arc(0, -18, 4, 0, TAU); ctx.fill();
    } else if (lm.type === 'volcano') {
      ctx.fillStyle = '#5b4846'; ctx.strokeStyle = '#2d2629'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(-24, 17); ctx.lineTo(-8, -8); ctx.lineTo(-4, -19); ctx.lineTo(4, -19); ctx.lineTo(8, -8); ctx.lineTo(24, 17); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff8b2c'; ctx.beginPath(); ctx.ellipse(0, -17, 7, 4, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-2, -12); ctx.lineTo(-6, 4); ctx.lineTo(-3, 12); ctx.stroke();
    } else if (lm.type === 'shrine') {
      ctx.strokeStyle = '#b4493f'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-15, 18); ctx.lineTo(-15, -8); ctx.moveTo(15, 18); ctx.lineTo(15, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-23, -8); ctx.quadraticCurveTo(0, -17, 23, -8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-17, 0); ctx.lineTo(17, 0); ctx.stroke();
      ctx.fillStyle = '#6ef5dd'; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(5, 0); ctx.lineTo(0, -9); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
    } else if (lm.type === 'shipwreck') {
      ctx.strokeStyle = '#3f2d22'; ctx.lineWidth = 3; ctx.fillStyle = '#8b6247';
      ctx.beginPath(); ctx.moveTo(-22, 10); ctx.lineTo(-14, 20); ctx.lineTo(15, 20); ctx.lineTo(22, 8); ctx.lineTo(10, 14); ctx.lineTo(-10, 13); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, 14); ctx.lineTo(8, -22); ctx.moveTo(8, -22); ctx.lineTo(24, -10); ctx.moveTo(8, -22); ctx.lineTo(-5, -12); ctx.stroke();
      ctx.fillStyle = '#d2bf9c'; ctx.beginPath(); ctx.moveTo(8, -22); ctx.lineTo(24, -10); ctx.lineTo(12, 3); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // tiny caption
    ctx.textAlign = 'left'; ctx.font = 'italic 15px Georgia, serif'; ctx.fillStyle = '#2e2c28';
    ctx.fillText(lm.name, q[0] + 27, q[1] + 4);
  }

  function drawCompassRose(ctx, x, y, r) {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = '#5a432c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r - 13, 0, TAU); ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU - Math.PI / 2;
      const long = i % 4 === 0, mid = i % 2 === 0;
      ctx.fillStyle = long ? '#5a432c' : mid ? 'rgba(90,67,44,.65)' : 'rgba(90,67,44,.35)';
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * (long ? r - 5 : r * 0.5), Math.sin(a) * (long ? r - 5 : r * 0.5));
      ctx.lineTo(Math.cos(a - 0.2) * 10, Math.sin(a - 0.2) * 10); ctx.lineTo(Math.cos(a) * (long ? 0 : 8), Math.sin(a) * (long ? 0 : 8));
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * (long ? r - 5 : r * 0.5), Math.sin(a) * (long ? r - 5 : r * 0.5));
      ctx.lineTo(Math.cos(a + 0.2) * 10, Math.sin(a + 0.2) * 10); ctx.lineTo(Math.cos(a) * (long ? 0 : 8), Math.sin(a) * (long ? 0 : 8));
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#5a432c'; ctx.font = '700 24px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('N', 0, -r - 10); ctx.fillText('S', 0, r + 30); ctx.fillText('W', -r - 20, 8); ctx.fillText('E', r + 20, 8);
    ctx.restore();
  }

  function drawLegend(ctx, x, y) {
    ctx.save();
    ctx.fillStyle = 'rgba(250,238,206,.82)'; ctx.strokeStyle = '#7a5d3a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, 330, 206, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3d2e1e'; ctx.font = '700 24px "Palatino Linotype", Georgia, serif'; ctx.fillText('LEGEND', x + 20, y + 33);
    const rows = [
      ['boat', 'Your boat'], ['star', 'Tracked objective'], ['ring', 'Regatta ring'], ['lane', 'Sailing lane'], ['light', 'Lighthouse'],
    ];
    rows.forEach(([kind, text], i) => {
      const ry = y + 62 + i * 28;
      if (kind === 'boat') drawBoatIcon(ctx, x + 34, ry - 4, 0.6, 0.55);
      else if (kind === 'star') { star(ctx, x + 34, ry - 4, 11, 5, 0.45); ctx.fillStyle = '#ffd45a'; ctx.fill(); ctx.strokeStyle = '#5e361a'; ctx.lineWidth = 2; ctx.stroke(); }
      else if (kind === 'ring') { ctx.beginPath(); ctx.arc(x + 34, ry - 4, 8, 0, TAU); ctx.strokeStyle = '#a95527'; ctx.lineWidth = 4; ctx.stroke(); }
      else if (kind === 'lane') { ctx.setLineDash([7, 5]); ctx.beginPath(); ctx.moveTo(x + 20, ry - 4); ctx.lineTo(x + 48, ry - 4); ctx.strokeStyle = '#38635c'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]); }
      else { ctx.fillStyle = '#ffd56b'; ctx.beginPath(); ctx.arc(x + 34, ry - 4, 7, 0, TAU); ctx.fill(); }
      ctx.font = '18px "Segoe UI", sans-serif'; ctx.fillStyle = '#3d2e1e'; ctx.textAlign = 'left'; ctx.fillText(text, x + 62, ry + 1);
    });
    ctx.restore();
  }

  TIDE.Map = { drawMinimap, drawFullMap };
})();
