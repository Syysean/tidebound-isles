// Tidebound Isles — the voyage itself: sailing, the three quests, HUD, camera,
// ambient life, interactions and the main loop. World data lives in world.js.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const { M4, clamp, lerp, damp, wrapAngle, TAU } = TIDE;
  const $ = (id) => document.getElementById(id);

  const RING_TIME = 65;
  const QUEST_ORDER = ['letter', 'lighthouses', 'regatta', 'chart'];
  const QUEST_TITLES = {
    letter: "The Postmaster's Letter",
    lighthouses: 'Kindle the Coast',
    regatta: 'Regatta at Sunset',
    chart: 'Chart the Five Isles',
  };

  let canvas, renderer, world, audio;
  let S;
  const keys = new Set();
  let fxRng = new TIDE.RNG(424242);
  let lastTs = 0;
  let started = false;
  const renderOpts = { bloom: 0.82, exposure: 1.0, shadows: true, water: true };

  function fmtTime(t) {
    if (t === null || t === undefined) return '—';
    const m = Math.floor(t / 60), s = Math.floor(t % 60), d = Math.floor((t % 1) * 10);
    return m + ':' + String(s).padStart(2, '0') + '.' + d;
  }

  function createState() {
    const st = {
      mode: 'start',
      time: 0,
      boat: { x: world.start.x, z: world.start.z, heading: world.start.heading, speed: 0, boost: 1, steer: 0, hitCd: 0 },
      cam: { pos: [0, 18, 100], target: [0, 8, -5], orbit: 0, pitch: 0, zoom: 1.15, aim: 0, init: false },
      lit: new Set(),
      discovered: new Set(),
      letter: 'pickup',
      lhDone: false,
      reg: { status: 'idle', index: 0, timeLeft: RING_TIME, best: null, lastTime: null, done: false },
      chartDone: false,
      tracked: 'letter',
      interaction: null,
      area: null,
      lighthouseAngles: world.lighthouses.map((_, i) => i * 1.7 + 0.6),
      windAngle: 0,
      hudT: 0,
      fx: { wake: [], smoke: [], embers: [], fireflies: [], sparks: [] },
      fxAcc: { wake: 0, smoke: 0, ember: 0, firefly: 0, ring: 0 },
    };
    return st;
  }

  function isDone(id) {
    if (id === 'letter') return S.letter === 'done';
    if (id === 'lighthouses') return S.lhDone;
    if (id === 'regatta') return S.reg.done;
    return S.chartDone;
  }

  // ---------- camera ----------
  function startCamera(t) {
    const a = 0.95 + Math.sin(t * 0.055) * 0.06;
    const r = 162;
    return {
      pos: [Math.cos(a) * r, 52 + Math.sin(t * 0.1) * 1.8, Math.sin(a) * r],
      target: [-4, 5, -12], fov: 48, near: 0.3, far: 1700,
    };
  }
  function groundAt(x, z) {
    let g = -99;
    for (const is of world.islands) {
      const R = world.radiusAt(is, Math.atan2(z - is.center[1], x - is.center[0]));
      if (Math.hypot(x - is.center[0], z - is.center[1]) < R * 1.16) g = Math.max(g, world.heightAt(is, x, z));
    }
    return g;
  }
  function desiredChase() {
    const b = S.boat;
    const h = b.heading, fx = Math.sin(h), fz = Math.cos(h);
    const dist = 24.5 * S.cam.zoom;
    const height = (11.4 + S.cam.pitch * 12) * Math.sqrt(S.cam.zoom);
    let ox = -fx * dist, oz = -fz * dist;
    const c = Math.cos(S.cam.orbit), s = Math.sin(S.cam.orbit);
    const rx = ox * c + oz * s, rz = -ox * s + oz * c;
    const px = b.x + rx, pz = b.z + rz;
    let py = height;
    const gy = groundAt(px, pz);
    if (gy > -50) py = Math.max(py, gy + 3.0);
    return { pos: [px, py, pz], target: [b.x + fx * 4.8, 2.45 + S.cam.pitch * 2.5 + (S.cam.aim || 0), b.z + fz * 4.8], fov: 56, near: 0.25, far: 1700 };
  }
  function snapCamera() {
    const d = desiredChase();
    S.cam.pos = d.pos.slice(); S.cam.target = d.target.slice(); S.cam.init = true;
  }
  function updateCamera(dt) {
    if (!S.cam.init) snapCamera();
    const d = desiredChase();
    const k = 1 - Math.exp(-4.2 * dt);
    for (let i = 0; i < 3; i++) S.cam.pos[i] = lerp(S.cam.pos[i], d.pos[i], k);
    for (let i = 0; i < 3; i++) S.cam.target[i] = lerp(S.cam.target[i], d.target[i], 1 - Math.exp(-5.5 * dt));
  }
  function currentCamera() {
    if (S.mode === 'start') return startCamera(S.time);
    return { pos: S.cam.pos, target: S.cam.target, fov: 56, near: 0.25, far: 1700 };
  }

  // ---------- interaction & quest state ----------
  function distXZ(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function findInteraction() {
    const b = S.boat;
    let best = null;
    const consider = (id, text, x, z, r, action) => {
      const d = distXZ(b.x, b.z, x, z);
      if (d <= r && (!best || d < best.d)) best = { id, text, action, d };
    };
    if (S.letter === 'pickup') consider('pickup', "Collect the Postmaster's letter", world.letterPickup.x, world.letterPickup.z, 12, () => doPickup());
    if (S.letter === 'deliver') consider('deliver', 'Deliver the letter to Windmill Rise', world.delivery.x, world.delivery.z, 13, () => doDeliver());
    for (const lh of world.lighthouses) if (!S.lit.has(lh.id)) consider('light:' + lh.id, 'Light the ' + lh.name, lh.x, lh.z, 22, () => lightLighthouse(lh.id));
    if (S.reg.status !== 'running') consider('regatta', S.reg.done ? 'Race the Sunset Regatta again' : 'Start the Sunset Regatta', world.regattaStart.x, world.regattaStart.z, 12, () => startRegatta());
    return best;
  }
  function doInteract() {
    const it = S.interaction || findInteraction();
    if (!it) return;
    S.interaction = it;
    it.action();
  }
  function doPickup() {
    S.letter = 'deliver';
    showToast("Letter collected — sail it to Windmill Rise", true);
    audio.chime('quest');
    spawnBurst(world.letterPickup.x, 2.3, world.letterPickup.z, 26, [1, 0.8, 0.35]);
    updateQuestUI();
  }
  function doDeliver() {
    S.letter = 'done';
    audio.chime('big');
    showBanner("The Postmaster's Letter", 'Delivered to Windmill Rise — the postmaster owes you a story.');
    spawnBurst(world.delivery.x, 2.4, world.delivery.z, 55, [1, 0.78, 0.35]);
    afterQuestComplete('letter');
    updateQuestUI();
  }
  function lightLighthouse(id) {
    const lh = world.lighthouses.find((l) => l.id === id);
    if (!lh || S.lit.has(id)) return;
    S.lit.add(id);
    audio.chime('quest');
    showToast(lh.name + ' is lit — ' + S.lit.size + ' / 3 shining', true);
    spawnBurst(lh.lamp[0], lh.lamp[1], lh.lamp[2], 44, [1, 0.78, 0.3]);
    if (S.lit.size >= 3 && !S.lhDone) {
      S.lhDone = true;
      audio.chime('big');
      showBanner('Kindle the Coast', 'All three lights burn over the isles.');
      afterQuestComplete('lighthouses');
    }
    updateQuestUI();
  }
  function startRegatta() {
    S.reg.status = 'running'; S.reg.index = 0; S.reg.timeLeft = RING_TIME;
    S.tracked = 'regatta';
    showToast('The Sunset Regatta begins — fly through the rings!', true);
    audio.chime('quest');
    updateQuestUI();
  }
  function passRing() {
    const i = S.reg.index;
    S.reg.index++;
    if (i + 1 < world.rings.length) {
      showToast('Ring ' + (i + 1) + ' / ' + world.rings.length + ' — keep her moving', false);
      audio.chime('soft');
      updateQuestUI();
      return;
    }
    const elapsed = RING_TIME - S.reg.timeLeft;
    S.reg.status = 'done'; S.reg.done = true;
    S.reg.lastTime = elapsed;
    S.reg.best = S.reg.best === null ? elapsed : Math.min(S.reg.best, elapsed);
    audio.chime('big');
    showBanner('Regatta at Sunset', 'Ten rings in ' + fmtTime(elapsed) + ' — a new course record.');
    spawnBurst(S.boat.x, 3.2, S.boat.z, 70, [1, 0.82, 0.3]);
    afterQuestComplete('regatta');
    updateQuestUI();
  }
  function afterQuestComplete(id) {
    if (S.tracked === id) {
      for (const q of QUEST_ORDER) if (!isDone(q)) { S.tracked = q; break; }
    }
    updateQuestUI();
  }
  function cycleTracked() {
    const i = QUEST_ORDER.indexOf(S.tracked);
    for (let k = 1; k <= QUEST_ORDER.length; k++) {
      const q = QUEST_ORDER[(i + k) % QUEST_ORDER.length];
      if (!isDone(q)) { S.tracked = q; updateQuestUI(); return; }
    }
    S.tracked = QUEST_ORDER[(i + 1) % QUEST_ORDER.length]; updateQuestUI();
  }

  function getTarget() {
    const b = S.boat;
    if (S.tracked === 'letter') {
      if (S.letter === 'pickup') return { x: world.letterPickup.x, z: world.letterPickup.z, y: 2.1, pillarY: 0.6, pillarH: 26, label: "Collect the letter · Lantern Cay", kind: 'letter' };
      if (S.letter === 'deliver') return { x: world.delivery.x, z: world.delivery.z, y: 2.1, pillarY: 0.6, pillarH: 30, label: 'Deliver the letter · Windmill Rise', kind: 'letter' };
      return null;
    }
    if (S.tracked === 'lighthouses') {
      let best = null;
      for (const lh of world.lighthouses) if (!S.lit.has(lh.id)) {
        const d = distXZ(b.x, b.z, lh.x, lh.z);
        if (!best || d < best.d) best = { lh, d };
      }
      if (!best) return null;
      return { x: best.lh.x, z: best.lh.z, y: best.lh.y + 1, pillarY: best.lh.y + 0.4, pillarH: 46, label: 'Light the ' + best.lh.name, kind: 'lighthouse' };
    }
    if (S.tracked === 'regatta') {
      if (S.reg.status === 'running' && S.reg.index < world.rings.length) {
        const r = world.rings[S.reg.index];
        return { x: r.x, z: r.z, y: 4.7, pillarY: 0.2, pillarH: 28, label: 'Fly through Ring ' + (S.reg.index + 1), kind: 'ring' };
      }
      return { x: world.regattaStart.x, z: world.regattaStart.z, y: 1.2, pillarY: 0.3, pillarH: 26, label: S.reg.done ? 'Race the Sunset Regatta again' : 'Start the regatta at the golden buoy', kind: 'regatta' };
    }
    if (S.tracked === 'chart') {
      let best = null;
      for (const is of world.islands) if (!S.discovered.has(is.id)) {
        const lm = world.landmarkByIsland[is.id];
        const d = distXZ(b.x, b.z, lm.x, lm.z);
        if (!best || d < best.d) best = { is, lm, d };
      }
      if (!best) return null;
      return { x: best.lm.x, z: best.lm.z, y: best.lm.y + 2, pillarY: best.lm.y + 0.2, pillarH: 40, label: 'Chart the ' + best.is.name, kind: 'chart' };
    }
    return null;
  }

  // ---------- messages ----------
  function showToast(text, gold = false) {
    const host = $('toast-host'); if (!host) return;
    const d = document.createElement('div');
    d.className = 'toast' + (gold ? ' gold' : '');
    d.textContent = text;
    host.appendChild(d);
    setTimeout(() => d.remove(), 3300);
    while (host.children.length > 4) host.removeChild(host.firstElementChild);
  }
  function showBanner(title, sub) {
    const el = $('quest-banner');
    $('qb-title').textContent = title; $('qb-sub').textContent = sub;
    el.classList.remove('hidden', 'show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(showBanner._t);
    showBanner._t = setTimeout(() => el.classList.add('hidden'), 3600);
  }
  function showLocation(is) {
    const el = $('location-banner');
    $('location-name').textContent = is.name.toUpperCase();
    $('location-sub').textContent = is.epithet;
    el.classList.remove('hidden', 'show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(showLocation._t);
    showLocation._t = setTimeout(() => el.classList.add('hidden'), 3700);
  }

  // ---------- particles ----------
  function spawnBurst(x, y, z, n, c) {
    for (let i = 0; i < n; i++) {
      const a = fxRng.range(0, TAU), e = fxRng.range(0.05, 1.25), sp = fxRng.range(2.5, 9.5);
      S.fx.sparks.push({
        x, y, z, vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + 1.2, vz: Math.sin(a) * Math.cos(e) * sp,
        life: fxRng.range(1.0, 2.2), maxLife: 2.2, size0: fxRng.range(0.18, 0.42), size1: 0.02,
        r: c[0], g: c[1], b: c[2], alpha0: 0.95, gravity: 3.2, drag: 0.1,
      });
    }
  }
  function updateList(list, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.gravity) p.vy -= p.gravity * dt;
      if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vz *= f; }
    }
  }
  function renderList(list) {
    const out = [];
    for (const p of list) {
      const f = clamp(p.life / p.maxLife, 0, 1);
      const t = 1 - f;
      out.push({ x: p.x, y: p.y, z: p.z, size: p.size0 + (p.size1 - p.size0) * t, color: [p.r, p.g, p.b, p.alpha0 * Math.pow(f, 0.72)] });
    }
    return out;
  }
  function updateAmbientFx(dt) {
    const is = world.islands;
    S.windAngle += dt * (0.52 + 0.1 * Math.sin(S.time * 0.37));
    // Volcano smoke + embers
    if (world.volcano) {
      const v = world.volcano;
      S.fxAcc.smoke += dt * 5.2;
      while (S.fxAcc.smoke >= 1) {
        S.fxAcc.smoke -= 1;
        S.fx.smoke.push({ x: v.x + fxRng.range(-2.5, 2.5), y: v.y + 2.4, z: v.z + fxRng.range(-2, 2), vx: fxRng.range(-0.8, 0.3), vy: fxRng.range(2.0, 4.4), vz: fxRng.range(-0.9, -0.2), life: fxRng.range(6, 9), maxLife: 9, size0: 2.0, size1: 12, r: fxRng.range(0.09, 0.22), g: fxRng.range(0.06, 0.14), b: 0.07, alpha0: 0.3, gravity: -0.12, drag: 0.04 });
      }
      S.fxAcc.ember += dt * 8;
      while (S.fxAcc.ember >= 1) {
        S.fxAcc.ember -= 1;
        S.fx.sparks.push({ x: v.x + fxRng.range(-4, 4), y: v.y + 2, z: v.z + fxRng.range(-4, 4), vx: fxRng.range(-1.3, 1.3), vy: fxRng.range(2.5, 5.8), vz: fxRng.range(-1, 1), life: fxRng.range(1.0, 2.4), maxLife: 2.4, size0: fxRng.range(0.1, 0.23), size1: 0.01, r: 1, g: 0.42, b: 0.08, alpha0: 0.95, gravity: 1.3, drag: 0.08 });
      }
    }
    // Shrine fireflies
    if (world.shrine && S.fx.fireflies.length < 26) {
      S.fxAcc.firefly += dt * 4.2;
      while (S.fxAcc.firefly >= 1 && S.fx.fireflies.length < 26) {
        S.fxAcc.firefly -= 1;
        const cp = world.shrine.crystalPos;
        const a = fxRng.range(0, TAU), r = fxRng.range(5, 18);
        S.fx.fireflies.push({ x: cp[0] + Math.cos(a) * r, y: cp[1] + fxRng.range(-3, 5), z: cp[2] + Math.sin(a) * r, vx: fxRng.range(-0.3, 0.3), vy: fxRng.range(0.05, 0.4), vz: fxRng.range(-0.3, 0.3), life: fxRng.range(3.5, 7), maxLife: 7, size0: 0.16, size1: 0.08, r: 0.3, g: 1.0, b: 0.82, alpha0: 0.75, gravity: 0, drag: 0.2 });
      }
    }
    // Sparkles around the next ring while the race runs
    if (S.reg.status === 'running' && S.reg.index < world.rings.length) {
      S.fxAcc.ring += dt * 10;
      const r = world.rings[S.reg.index];
      while (S.fxAcc.ring >= 1) {
        S.fxAcc.ring -= 1;
        const a = fxRng.range(0, TAU), R = 6.3 + fxRng.range(-0.12, 0.12);
        const cy = Math.cos(a) * R, sy = Math.sin(a) * R;
        S.fx.sparks.push({ x: r.x + cy * Math.cos(r.yaw), y: r.y + sy, z: r.z - cy * Math.sin(r.yaw), vx: fxRng.range(-0.25, 0.25), vy: fxRng.range(0.15, 0.7), vz: fxRng.range(-0.25, 0.25), life: fxRng.range(0.8, 1.7), maxLife: 1.7, size0: fxRng.range(0.1, 0.26), size1: 0.01, r: 1.0, g: 0.72, b: 0.3, alpha0: 0.9, gravity: 0, drag: 0.3 });
      }
    }
  }
  function updateFx(dt) {
    updateAmbientFx(dt);
    updateList(S.fx.wake, dt); updateList(S.fx.smoke, dt); updateList(S.fx.embers, dt);
    updateList(S.fx.fireflies, dt); updateList(S.fx.sparks, dt);
    while (S.fx.wake.length > 500) S.fx.wake.shift();
    while (S.fx.smoke.length > 220) S.fx.smoke.shift();
    while (S.fx.sparks.length > 500) S.fx.sparks.shift();
  }

  // ---------- sailing ----------
  function updateBoat(dt) {
    const b = S.boat;
    const forward = keys.has('KeyW') || keys.has('ArrowUp');
    const back = keys.has('KeyS') || keys.has('ArrowDown');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const boostKey = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const boosting = boostKey && forward && b.boost > 0.01;
    const throttle = forward ? 1 : (back ? -0.5 : 0);
    if (throttle) b.speed += throttle * (boosting ? 13 : 8.5) * dt;
    else b.speed *= Math.exp(-0.75 * dt);
    b.speed *= Math.exp(-0.10 * dt);
    const maxSpeed = boosting ? 28 : 16.5;
    if (b.speed > maxSpeed) b.speed = damp(b.speed, maxSpeed, 5, dt);
    if (b.speed < -5.5) b.speed = -5.5;
    if (boosting) b.boost = Math.max(0, b.boost - 0.28 * dt);
    else b.boost = Math.min(1, b.boost + 0.105 * dt);
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    b.steer = damp(b.steer, steer, 5, dt);
    const turn = 1.1 * (0.3 + 0.7 * clamp(Math.abs(b.speed) / 7, 0, 1));
    // Heading is counter-clockwise from +Z (forward = sin h, cos h): port/left
    // turns increase it, while starboard/right (steer = +1) must decrease it.
    b.heading = wrapAngle(b.heading - steer * turn * dt);
    b.x += Math.sin(b.heading) * b.speed * dt;
    b.z += Math.cos(b.heading) * b.speed * dt;
    b.hitCd = Math.max(0, b.hitCd - dt);

    // Soft collision against island shorelines: stop on the foam, never beach.
    for (const is of world.islands) {
      const dx = b.x - is.center[0], dz = b.z - is.center[1];
      const d = Math.hypot(dx, dz);
      const R = world.radiusAt(is, Math.atan2(dz, dx));
      const allowed = R * 1.02 + 1.2;
      if (d < allowed && d > 0.01) {
        b.x = is.center[0] + (dx / d) * allowed; b.z = is.center[1] + (dz / d) * allowed;
        if (b.speed > 4 && b.hitCd <= 0) { audio.thud(); showToast('The shallows push you back', false); b.hitCd = 0.8; }
        b.speed *= 0.32;
      }
    }
    if (b.x < -430) { b.x = -430; b.speed *= .3; } if (b.x > 430) { b.x = 430; b.speed *= .3; }
    if (b.z < -430) { b.z = -430; b.speed *= .3; } if (b.z > 430) { b.z = 430; b.speed *= .3; }

    // Foam wake behind the stern
    if (Math.abs(b.speed) > 1.6) {
      S.fxAcc.wake += dt * (2 + Math.abs(b.speed) * 1.35);
      while (S.fxAcc.wake >= 1) {
        S.fxAcc.wake -= 1;
        const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
        const rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
        const side = fxRng.range(-0.65, 0.65);
        S.fx.wake.push({ x: b.x - fx * 3.1 + rx * side, y: 0.14, z: b.z - fz * 3.1 + rz * side, vx: -fx * b.speed * 0.12 + rx * fxRng.range(-0.3, 0.3), vy: 0.05, vz: -fz * b.speed * 0.12 + rz * fxRng.range(-0.3, 0.3), life: fxRng.range(1.0, 2.0), maxLife: 2.0, size0: fxRng.range(0.35, 0.65), size1: fxRng.range(1.6, 2.5), r: 0.92, g: 0.88, b: 0.78, alpha0: 0.42, gravity: 0, drag: 0.1 });
      }
    }
  }

  function updateRegatta(dt) {
    const r = S.reg;
    if (r.status !== 'running') return;
    r.timeLeft -= dt;
    if (r.timeLeft <= 0) {
      r.timeLeft = 0; r.status = 'failed';
      audio.thud();
      showToast('The tide turned! Return to the golden buoy to try again.', true);
      updateQuestUI();
      return;
    }
    const ring = world.rings[r.index];
    if (ring && distXZ(S.boat.x, S.boat.z, ring.x, ring.z) < ring.r) passRing();
  }

  function updateDiscovery() {
    let near = null;
    for (const is of world.islands) {
      const d = Math.hypot(S.boat.x - is.center[0], S.boat.z - is.center[1]);
      const R = world.radiusAt(is, Math.atan2(S.boat.z - is.center[1], S.boat.x - is.center[0]));
      if (d < R * 1.05 + 26) { near = is; break; }
      if (d > R * 1.05 + 40 && S.area === is.id) S.area = null;
    }
    if (near && S.area !== near.id) {
      S.area = near.id;
      showLocation(near);
      if (!S.discovered.has(near.id)) {
        S.discovered.add(near.id);
        const lm = world.landmarkByIsland[near.id];
        showToast('Charted: ' + near.name + ' — ' + lm.name, true);
        audio.chime('quest');
        spawnBurst(lm.x, lm.y + 4, lm.z, 24, [1, 0.8, 0.35]);
        updateQuestUI();
        if (S.discovered.size >= world.islands.length && !S.chartDone) {
          S.chartDone = true;
          audio.chime('big');
          showBanner('Chart the Five Isles', 'Every landmark on the chart is yours.');
          afterQuestComplete('chart');
        }
      }
    }
  }

  // ---------- scene assembly ----------
  const ID = M4.identity();
  function ringModel(r, bob = 0) {
    return M4.multiply(M4.translate(r.x, r.y + bob, r.z), M4.rotateY(r.yaw));
  }
  function buildScene(time) {
    const b = S.boat;
    const bob = Math.sin(time * 1.45 + b.x * 0.04) * 0.08;
    const roll = Math.sin(time * 1.13) * 0.022 + S.boat.steer * Math.min(Math.abs(b.speed) / 20, 1) * 0.12;
    const pitch = Math.sin(time * 0.95 + 0.7) * 0.018;
    const boatModel = M4.model([b.x, bob, b.z], b.heading, pitch, roll, 1);
    const opaque = [
      { mesh: world.meshes.static, model: ID, shadow: true, reflection: true },
      { mesh: world.meshes.backdrop, model: ID, shadow: false, reflection: true },
      { mesh: world.meshes.clouds, model: ID, shadow: false, reflection: true },
      { mesh: world.meshes.boat, model: boatModel, shadow: true, reflection: true },
    ];
    // Windmill blades turn lazily.
    const wm = world.windmill;
    const wmModel = M4.multiply(M4.multiply(M4.translate(wm.hub[0], wm.hub[1], wm.hub[2]), M4.rotateY(wm.yaw)), M4.rotateZ(S.windAngle));
    opaque.push({ mesh: world.meshes.windmillBlades, model: wmModel, shadow: true, reflection: true });
    // Shrine crystal hovers and turns.
    const cp = world.shrine.crystalPos;
    const cModel = M4.multiply(M4.translate(cp[0], cp[1] + Math.sin(time * 1.2) * 0.55, cp[2]), M4.multiply(M4.rotateY(time * 0.55), M4.scale(1.0)));
    opaque.push({ mesh: world.meshes.crystal, model: cModel, shadow: false, reflection: true, emissiveMul: 1.1 });
    // The floating letter at the Lantern Cay dock.
    if (S.letter === 'pickup') {
      const eModel = M4.multiply(M4.translate(world.letterPickup.x, 2.25 + Math.sin(time * 2.1) * 0.18, world.letterPickup.z), M4.rotateY(time * 0.8));
      opaque.push({ mesh: world.meshes.envelope, model: eModel, shadow: false, reflection: true, emissiveMul: 1.1 });
    }
    // Rings: three visual states — next (bright), future, passed.
    for (let i = 0; i < world.rings.length; i++) {
      const r = world.rings[i];
      const passing = S.reg.status === 'running' && i < S.reg.index;
      const next = S.reg.status === 'running' && i === S.reg.index;
      let mul = [0.95, 0.9, 0.8, 1], em = 0.9;
      if (passing) { mul = [0.48, 0.78, 0.78, 1]; em = 0.25; }
      if (next) { mul = [1.25, 1.16, 1.0, 1]; em = 1.6; }
      opaque.push({ mesh: world.meshes.ring, model: ringModel(r, Math.sin(time * 1.4 + i) * 0.18), shadow: false, reflection: true, colorMul: mul, emissiveMul: em });
    }
    const foam = [{ mesh: world.meshes.foam, model: ID, opacity: 1 }];
    const glow = [];
    glow.push({ mesh: world.meshes.boatGlow, model: boatModel, intensity: 1.0, pulse: 0.25 });
    for (let i = 0; i < world.lighthouses.length; i++) {
      const lh = world.lighthouses[i], lit = S.lit.has(lh.id);
      glow.push({ mesh: lh.glowMesh, model: ID, intensity: lit ? 1.55 : 0.23, pulse: lit ? 0.9 : 0 });
      if (lit) {
        const bm = M4.multiply(M4.translate(lh.lamp[0], lh.lamp[1], lh.lamp[2]), M4.rotateY(S.lighthouseAngles[i]));
        glow.push({ mesh: lh.beamMesh, model: bm, intensity: 0.72, pulse: 0.2 });
      }
    }
    glow.push({ mesh: world.shrineGlow, model: ID, intensity: 0.8, pulse: 1 });
    glow.push({ mesh: world.shrine.rune, model: world.shrine.crystalModel, intensity: 0.55, pulse: 1 });
    if (S.reg.status === 'running' && S.reg.index < world.rings.length) {
      const r = world.rings[S.reg.index];
      glow.push({ mesh: world.meshes.ringGlow, model: ringModel(r, Math.sin(time * 1.4 + S.reg.index) * 0.18), intensity: 0.9, pulse: 1.1 });
    }
    const target = getTarget();
    if (target && renderOpts.pillar !== false) {
      const pm = M4.multiply(M4.translate(target.x, target.pillarY === undefined ? target.y : target.pillarY, target.z), M4.scale(1, target.pillarH || 40, 1));
      glow.push({ mesh: world.meshes.pillar, model: pm, intensity: 0.95, pulse: 0.9 });
    }
    // Flock of gulls wheeling around Lantern Cay.
    if (world.meshes.bird) {
      for (let i = 0; i < 8; i++) {
        const a = time * (0.12 + i * 0.007) + i * 1.9;
        const rr = 58 + i * 9;
        const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr * 0.8 - 5;
        const by = 28 + (i % 4) * 5 + Math.sin(time * 0.4 + i) * 2;
        const yaw = -a + Math.PI / 2;
        opaque.push({ mesh: world.meshes.bird, model: M4.model([bx, by, bz], yaw, 0, Math.sin(time * 2 + i) * 0.25, 1.6), shadow: false, reflection: true });
      }
    }
    const alphaList = renderList(S.fx.wake).concat(renderList(S.fx.smoke));
    const addList = renderList(S.fx.embers).concat(renderList(S.fx.fireflies)).concat(renderList(S.fx.sparks));
    let focus;
    if (S.mode === 'start') focus = [0, 8, -4];
    else focus = [b.x + Math.sin(b.heading) * 20, 3, b.z + Math.cos(b.heading) * 20];
    if (!renderOpts.shadows) for (const it of opaque) it.shadow = false;
    return { env: world.env, opaque, foam, glow, water: renderOpts.water !== false, particles: { alpha: alphaList, additive: addList }, shadowFocus: focus, shadowExtent: 155, exposure: renderOpts.exposure, bloomStrength: renderOpts.bloom }; 
  }

  function renderFrame() {
    if (S.mode === 'map') return;
    const cam = currentCamera();
    renderer.render(buildScene(S.time), cam, S.time);
  }

  // ---------- HUD ----------
  function updateQuestUI() {
    const list = $('quest-list'); if (!list) return;
    let html = '';
    for (const id of QUEST_ORDER) {
      const done = isDone(id);
      const tracked = S.tracked === id;
      let desc = '', meta = '';
      if (id === 'letter') {
        if (S.letter === 'pickup') { desc = 'Collect the sealed letter at the Lantern Cay dock.'; meta = 'DOCK'; }
        else if (S.letter === 'deliver') { desc = 'Deliver it to the blue letter post at Windmill Rise.'; meta = 'WINDMILL RISE'; }
        else { desc = 'Delivered safely. The postmaster will remember your name.'; meta = 'DONE'; }
      } else if (id === 'lighthouses') {
        desc = S.lhDone ? 'All three lights burn across the isles.' : 'Light the three lighthouses: Lantern Cay, Windwatch and Cormorant.';
        meta = S.lit.size + '/3';
      } else if (id === 'regatta') {
        if (S.reg.status === 'running') { desc = 'The clock is running — pass every ring in order.'; meta = S.reg.index + '/10'; }
        else if (S.reg.done) { desc = 'A clean run at sunset. The buoy will start another.'; meta = 'BEST ' + fmtTime(S.reg.best); }
        else if (S.reg.status === 'failed') { desc = 'Time expired. Return to the golden buoy and try again.'; meta = 'TRY AGAIN'; }
        else { desc = 'Pass all ten floating rings before the sun goes down.'; meta = '0/10'; }
      } else if (id === 'chart') {
        desc = S.chartDone ? 'Every landmark on the chart is yours.' : 'Discover all five island landmarks.';
        meta = S.discovered.size + '/5';
      }
      html += '<div class="quest' + (tracked ? ' tracked' : '') + (done ? ' done' : '') + '" data-id="' + id + '"><div class="q-mark">' + (done ? '✓' : '') + '</div><div class="q-main"><div class="q-title">' + QUEST_TITLES[id] + '</div><div class="q-desc">' + desc + '</div></div><div class="q-meta">' + meta + '</div></div>';
    }
    list.innerHTML = html;
  }

  function updateHUD(dt) {
    S.hudT += dt;
    if (S.hudT < 0.08) return;
    S.hudT = 0;
    const b = S.boat;
    $('speed').textContent = (Math.abs(b.speed) * 0.55).toFixed(1);
    $('boost-fill').style.width = Math.round(b.boost * 100) + '%';
    const target = getTarget();
    if (target) {
      const dx = target.x - b.x, dz = target.z - b.z;
      // From the chase camera, screen-right is (-cos h, +sin h) in world XZ;
      // project the target onto that axis and the forward axis (sin h, cos h).
      const rightComp = dz * Math.sin(b.heading) - dx * Math.cos(b.heading);
      const fwdComp = dx * Math.sin(b.heading) + dz * Math.cos(b.heading);
      $('obj-arrow').style.transform = 'rotate(' + Math.atan2(rightComp, fwdComp) + 'rad)';
      $('obj-label').textContent = target.label;
      $('obj-dist').textContent = Math.round(Math.hypot(dx, dz)) + ' m';
    } else {
      $('obj-arrow').style.transform = 'rotate(0rad)';
      $('obj-label').textContent = 'All voyages complete'; $('obj-dist').textContent = '✦';
    }
    if (S.reg.status === 'running') {
      $('race-hud').classList.remove('hidden');
      $('race-ring').textContent = 'RING ' + Math.min(S.reg.index + 1, 10) + ' / 10';
      $('race-time').textContent = fmtTime(S.reg.timeLeft);
    } else $('race-hud').classList.add('hidden');
    if (S.interaction) { $('prompt').classList.remove('hidden'); $('prompt-text').textContent = S.interaction.text; }
    else $('prompt').classList.add('hidden');
    updateQuestUI();
    const ms = makeMapState();
    TIDE.Map.drawMinimap($('minimap'), ms);
  }

  function makeMapState() {
    return {
      world,
      player: { x: S.boat.x, z: S.boat.z, heading: S.boat.heading },
      discovered: S.discovered, lit: S.lit,
      regatta: { active: S.reg.status === 'running', index: S.reg.index },
      target: getTarget(),
    };
  }
  function openMap() {
    S.mode = 'map';
    $('hud').classList.add('hidden');
    $('map-screen').classList.remove('hidden');
    const c = $('map-canvas'); c.width = window.innerWidth; c.height = window.innerHeight;
    TIDE.Map.drawFullMap(c, Object.assign(makeMapState(), { width: window.innerWidth, height: window.innerHeight }));
  }
  function closeMap() {
    $('map-screen').classList.add('hidden');
    $('hud').classList.remove('hidden');
    S.mode = 'playing';
    lastTs = performance.now();
  }

  // ---------- states and controls ----------
  function startGame() {
    if (S.mode !== 'start') return;
    const sc = startCamera(S.time);
    S.cam.pos = sc.pos.slice(); S.cam.target = sc.target.slice(); S.cam.init = true;
    S.mode = 'playing';
    $('start-screen').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('hud').classList.add('fade-in');
    audio.start();
    showToast('Follow the golden pillar. The first letter is at the dock.', true);
    updateQuestUI();
  }
  function pauseGame() {
    if (S.mode !== 'playing') return;
    S.mode = 'paused'; keys.clear(); $('pause-screen').classList.remove('hidden');
  }
  function resumeGame() {
    if (S.mode !== 'paused') return;
    S.mode = 'playing'; $('pause-screen').classList.add('hidden'); lastTs = performance.now(); keys.clear();
  }
  function resetGame() {
    S = createState(); fxRng = new TIDE.RNG(424242);
    $('pause-screen').classList.add('hidden'); $('map-screen').classList.add('hidden'); $('start-screen').classList.add('hidden');
    $('hud').classList.remove('hidden'); $('quest-banner').classList.add('hidden'); $('race-hud').classList.add('hidden');
    $('toast-host').innerHTML = '';
    S.mode = 'playing'; audio.start(); snapCamera(); updateQuestUI();
  }

  function onKeyDown(e) {
    if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) { if (S.mode === 'playing') keys.add(e.code); return; }
    if (S.mode === 'start') {
      if (e.code === 'Enter' || e.code === 'Space') startGame();
      return;
    }
    if (S.mode === 'map') {
      if (e.code === 'KeyM' || e.code === 'Escape') closeMap();
      return;
    }
    if (S.mode === 'paused') {
      if (e.code === 'Escape' || e.code === 'Enter') resumeGame();
      if (e.code === 'KeyR') resetGame();
      return;
    }
    if (S.mode === 'playing') {
      if (e.code === 'Escape') { pauseGame(); return; }
      if (e.code === 'KeyM') { openMap(); return; }
      if (e.code === 'Tab') { cycleTracked(); return; }
      if (e.code === 'KeyE') { doInteract(); return; }
      keys.add(e.code);
    }
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function setupInput() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => { keys.clear(); });
    $('start-btn').addEventListener('click', startGame);
    $('resume-btn').addEventListener('click', resumeGame);
    $('restart-btn').addEventListener('click', resetGame);
    canvas.addEventListener('pointerdown', (e) => { if (S.mode !== 'playing') return; canvas.setPointerCapture(e.pointerId); canvas._drag = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointermove', (e) => {
      if (!canvas._drag || S.mode !== 'playing') return;
      const dx = e.clientX - canvas._drag.x, dy = e.clientY - canvas._drag.y;
      canvas._drag = { x: e.clientX, y: e.clientY };
      S.cam.orbit -= dx * 0.0045;
      S.cam.pitch = clamp(S.cam.pitch + dy * 0.0035, -0.25, 0.72);
    });
    canvas.addEventListener('pointerup', (e) => { canvas._drag = null; });
    canvas.addEventListener('pointercancel', () => { canvas._drag = null; });
    canvas.addEventListener('wheel', (e) => { if (S.mode !== 'playing') return; e.preventDefault(); S.cam.zoom = clamp(S.cam.zoom * Math.exp(e.deltaY * 0.0009), 0.62, 2.8); }, { passive: false });
    window.addEventListener('resize', () => {
      if (!renderer) return;
      renderer.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 1.5));
      if (S && S.mode === 'map') { const c = $('map-canvas'); c.width = window.innerWidth; c.height = window.innerHeight; TIDE.Map.drawFullMap(c, Object.assign(makeMapState(), { width: window.innerWidth, height: window.innerHeight })); }
    });
  }

  // ---------- main loop ----------
  function update(dt) {
    S.time += dt;
    updateFx(dt);
    updateBoat(dt);
    updateRegatta(dt);
    updateDiscovery();
    updateCamera(dt);
    S.interaction = findInteraction();
    updateHUD(dt);
  }
  function frame(now) {
    if (!started) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    if (S.mode === 'playing') update(dt);
    else if (S.mode === 'start') { S.time += dt; updateFx(dt); }
    renderFrame();
    requestAnimationFrame(frame);
  }

  function snapshot() {
    const t = getTarget();
    return {
      mode: S.mode,
      cam: { pos: S.cam.pos.map((v) => +v.toFixed(1)), target: S.cam.target.map((v) => +v.toFixed(1)), zoom: S.cam.zoom, orbit: S.cam.orbit, pitch: S.cam.pitch },
      boat: { x: +S.boat.x.toFixed(2), z: +S.boat.z.toFixed(2), heading: +S.boat.heading.toFixed(3), speed: +S.boat.speed.toFixed(2), boost: +S.boat.boost.toFixed(2) },
      tracked: S.tracked,
      target: t ? { x: +t.x.toFixed(1), z: +t.z.toFixed(1), label: t.label } : null,
      letter: S.letter, lit: [...S.lit], lhDone: S.lhDone,
      reg: { status: S.reg.status, index: S.reg.index, timeLeft: +S.reg.timeLeft.toFixed(2), best: S.reg.best, done: S.reg.done },
      discovered: [...S.discovered], chartDone: S.chartDone,
      prompt: S.interaction ? S.interaction.text : null,
      questsDone: QUEST_ORDER.filter(isDone),
    };
  }

  function boot() {
    canvas = $('glcanvas');
    renderer = TIDE.createRenderer(canvas);
    if (!renderer) { $('start-screen').classList.add('hidden'); $('error-box').classList.remove('hidden'); return; }
    window.addEventListener('tide-error', (e) => console.error(e.detail || 'tide error'));
    world = TIDE.buildWorld(renderer.gl);
    S = createState();
    audio = new TIDE.AudioEngine();
    renderer.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 1.5));
    setupInput();
    updateQuestUI();
    started = true; lastTs = performance.now(); requestAnimationFrame(frame);

    // A small documented debug hatch for local play-testing and screenshot capture.
    window.__tide = {
      get snapshot() { return snapshot(); },
      world,
      start: startGame, reset: resetGame, pause: pauseGame, resume: resumeGame,
      openMap, closeMap, interact: doInteract, cycleTracked,
      teleport(x, z, heading) { S.boat.x = x; S.boat.z = z; if (heading !== undefined) S.boat.heading = heading; S.boat.speed = 0; snapCamera(); },
      setCamera(o) { if (o.orbit !== undefined) S.cam.orbit = o.orbit; if (o.pitch !== undefined) S.cam.pitch = o.pitch; if (o.zoom !== undefined) S.cam.zoom = o.zoom; if (o.aim !== undefined) S.cam.aim = o.aim; snapCamera(); },
      setRender(o) { if (o.bloom !== undefined) renderOpts.bloom = o.bloom; if (o.exposure !== undefined) renderOpts.exposure = o.exposure; if (o.shadows !== undefined) renderOpts.shadows = o.shadows; if (o.water !== undefined) renderOpts.water = o.water; if (o.pillar !== undefined) renderOpts.pillar = o.pillar; },
      press(code) { keys.add(code); }, release(code) { keys.delete(code); }, clearKeys() { keys.clear(); },
      win(s) { S.reg.status = 'running'; S.reg.index = s === undefined ? S.reg.index : s; },
      debug() { return { renderer: renderer.info(), calls: { opaque: buildScene(S.time).opaque.length, glow: buildScene(S.time).glow.length } }; },
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
