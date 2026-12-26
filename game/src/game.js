// Tidebound Isles — the voyage itself: sailing, nine quests, ten townsfolk,
// tide pearls, the rival boat, photo viewpoints, HUD, camera, ambient life,
// interactions and the main loop. World data lives in world.js.
(function () {
  'use strict';
  const TIDE = window.TIDE;
  const { M4, clamp, lerp, damp, wrapAngle, TAU } = TIDE;
  const $ = (id) => document.getElementById(id);

  const RING_TIME = 65;
  const QUEST_ORDER = ['letter', 'lighthouses', 'regatta', 'chart', 'bell', 'pearls', 'castaway', 'rival', 'photos', 'fires', 'cargo', 'bottles'];
  const QUEST_TITLES = {
    letter: "The Postmaster's Letter",
    lighthouses: 'Kindle the Coast',
    regatta: 'Regatta at Sunset',
    chart: 'Chart the Five Isles',
    bell: 'The Sunken Bell',
    pearls: 'Pearls of the Tide',
    castaway: "The Castaway's Signal",
    rival: "The Rival's Wake",
    photos: 'Postcards from the Archipelago',
    fires: 'Keep the Fires Burning',
    cargo: 'The Cargo Run',
    bottles: 'Messages in the Bottles',
  };

  let canvas, renderer, world, audio;
  let S;
  let hudOn = true;
  let mapReturnMode = 'playing';
  const keys = new Set();
  let fxRng = new TIDE.RNG(424242);
  let lastTs = 0;
  let started = false;
  let npcLabels = [];
  const renderOpts = { bloom: 0.95, exposure: 1.12, shadows: true, water: true };

  function fmtTime(t) {
    if (t === null || t === undefined) return '—';
    const m = Math.floor(t / 60), s = Math.floor(t % 60), d = Math.floor((t % 1) * 10);
    return m + ':' + String(s).padStart(2, '0') + '.' + d;
  }

  function createState() {
    return {
      mode: 'start',
      time: 0,
      boat: { x: world.start.x, z: world.start.z, heading: world.start.heading, speed: 0, boost: 1, steer: 0, hitCd: 0 },
      cam: { pos: [0, 18, 100], target: [0, 8, -5], orbit: 0, pitch: 0, zoom: 1.15, aim: 0, init: false },
      lit: new Set(),
      discovered: new Set(),
      landmarks: new Set(),
      pearls: new Set(),
      photos: new Set(),
      metNpcs: new Set(),
      bottles: new Set(),
      fires: new Set(),
      firesDone: false,
      cargo: { status: 'idle', timeLeft: 0 },
      bottlesDone: false,
      onFoot: false,
      walk: { x: 0, z: 0, y: 0, heading: 0, islandId: null, harborId: null, water: false, landingX: 0, landingZ: 0 },
      glide: { active: false, x: 0, z: 0, y: 0, heading: 0, speed: 0, thermal: false, landed: false, siteId: null, siteName: '' },
      festival: false, whaleSeen: false, whale: { x: 0, z: 0, y: -3, breach: 0 }, waveT: 0,
      npcHidden: new Set(),
      letter: 'pickup',
      lhDone: false,
      reg: { status: 'idle', index: 0, timeLeft: RING_TIME, best: null, lastTime: null, done: false },
      chartDone: false,
      bellDone: false,
      pearlsDone: false,
      castaway: 'stranded',
      rival: { status: 'idle', traveled: 0, x: 0, z: 0, heading: 0, speed: 12.2 },
      rivalDone: false,
      photosDone: false,
      tracked: 'letter',
      interaction: null,
      area: null,
      dialogue: null,
      lighthouseAngles: world.lighthouses.map((_, i) => i * 1.7 + 0.6),
      windAngle: 0,
      hudT: 0,
      dusk: 0,
      fx: { wake: [], smoke: [], embers: [], fireflies: [], sparks: [] },
      fxAcc: { wake: 0, spray: 0, smoke: 0, ember: 0, firefly: 0, ring: 0, whale: 0 },
    };
  }

  function isDone(id) {
    switch (id) {
      case 'letter': return S.letter === 'done';
      case 'lighthouses': return S.lhDone;
      case 'regatta': return S.reg.done;
      case 'chart': return S.chartDone;
      case 'bell': return S.bellDone;
      case 'pearls': return S.pearlsDone;
      case 'castaway': return S.castaway === 'done';
      case 'rival': return S.rivalDone;
      case 'photos': return S.photosDone;
      case 'fires': return S.firesDone;
      case 'cargo': return S.cargo.status === 'done';
      case 'bottles': return S.bottlesDone;
      default: return false;
    }
  }
  function npcById(id) { return world.npcs.find((n) => n.id === id); }
  function activePos() { return S.glide.active ? S.glide : (S.onFoot ? S.walk : S.boat); }
  function updateHints() {
    const h = $('hints'); if (!h) return;
    if (S.glide.active) h.innerHTML = '<kbd>A</kbd><kbd>D</kbd> STEER &nbsp;·&nbsp; <kbd>W</kbd> CLIMB &nbsp;·&nbsp; <kbd>S</kbd> DIVE &nbsp;·&nbsp; <kbd>G</kbd>/<kbd>F</kbd> BOARD WHEN LANDED &nbsp;·&nbsp; <kbd>H</kbd> HUD';
    else if (S.onFoot) h.innerHTML = '<kbd>WASD</kbd> WALK &nbsp;·&nbsp; <kbd>E</kbd> TALK &nbsp;·&nbsp; <kbd>F</kbd> BOARD BOAT &nbsp;·&nbsp; <kbd>M</kbd> CHART &nbsp;·&nbsp; <kbd>H</kbd> HUD';
    else h.innerHTML = '<kbd>WASD</kbd> SAIL &nbsp;·&nbsp; <kbd>SHIFT</kbd> BOOST &nbsp;·&nbsp; <kbd>E</kbd> INTERACT &nbsp;·&nbsp; <kbd>F</kbd> ASHORE &nbsp;·&nbsp; <kbd>G</kbd> GLIDE &nbsp;·&nbsp; <kbd>M</kbd> CHART &nbsp;·&nbsp; <kbd>H</kbd> HUD &nbsp;·&nbsp; <kbd>ESC</kbd> PAUSE';
  }
  function harborNear(x, z, maxD = 20) {
    let best = null;
    for (const is of world.islands) {
      const L = world.layout[is.id], h = L.harbor;
      const d = Math.hypot(x - h.end.x, z - h.end.z);
      if (d <= maxD && (!best || d < best.d)) best = { is, L, h, d };
    }
    return best;
  }
  function walkGroundAt(islandId, x, z, harborId) {
    const is = world.islands.find((i) => i.id === islandId); if (!is) return null;
    const L = world.layout[islandId], h = L.harbor;
    const dshore = Math.hypot(x - h.shore.x, z - h.shore.z);
    if (dshore <= 32) {
      const vx = h.end.x - h.shore.x, vz = h.end.z - h.shore.z;
      const t = clamp(((x - h.shore.x) * vx + (z - h.shore.z) * vz) / (vx * vx + vz * vz || 1), 0, 1);
      const dd = Math.hypot(x - (h.shore.x + vx * t), z - (h.shore.z + vz * t));
      if (dd < 2.2) return 1.22;
    }
    if (harborId && dshore > 32) return null;
    const d = Math.hypot(x - is.center[0], z - is.center[1]);
    const R = world.radiusAt(is, Math.atan2(z - is.center[1], x - is.center[0]));
    if (d < R * 0.965) {
      const y = world.heightAt(is, x, z);
      if (y > -0.2) return Math.max(y, 0.12);
    }
    return null;
  }
  function stepAshore() {
    if (S.onFoot || S.glide.active) return;
    const hb = harborNear(S.boat.x, S.boat.z, 20);
    if (!hb) { showToast('Bring the boat alongside a harbor dock, then press F to step ashore.', true); return; }
    const h = hb.h;
    const along = 2.4;
    const wx = h.end.x - h.dir[0] * along, wz = h.end.z - h.dir[1] * along;
    S.onFoot = true;
    S.glide.landed = false;
    S.walk = { x: wx, z: wz, y: 1.22, heading: h.heading, islandId: hb.is.id, harborId: hb.is.id, water: false, landingX: 0, landingZ: 0 };
    keys.clear(); snapCamera(); updateHints();
    showToast('Ashore at ' + hb.is.name + ' — WASD walk · E talk · F board boat', true);
  }
  function boardBoat() {
    if (!S.onFoot) return;
    const w = S.walk;
    const d = Math.hypot(w.x - S.boat.x, w.z - S.boat.z);
    const limit = w.water ? 240 : (w.harborId ? 26 : 26);
    if (d > limit) { showToast('Too far from the boat — walk back to the dock or shoreline.', true); return; }
    S.onFoot = false; S.walk.water = false; S.glide.active = false; S.glide.landed = false;
    keys.clear(); snapCamera(); updateHints();
    showToast('Aboard — set the sails.', false);
  }
  function updateWalker(dt) {
    const w = S.walk;
    const forward = keys.has('KeyW') || keys.has('ArrowUp');
    const back = keys.has('KeyS') || keys.has('ArrowDown');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    w.heading = wrapAngle(w.heading - steer * 2.5 * dt);
    let speed = forward ? 5.0 : (back ? -2.6 : 0);
    if (speed !== 0) {
      const nx = w.x + Math.sin(w.heading) * speed * dt;
      const nz = w.z + Math.cos(w.heading) * speed * dt;
      if (w.water) {
        if (Math.hypot(nx - w.landingX, nz - w.landingZ) < 14) { w.x = nx; w.z = nz; }
      } else {
        const g = walkGroundAt(w.islandId, nx, nz, w.harborId);
        if (g !== null) { w.x = nx; w.z = nz; }
      }
    }
    if (w.water) w.y = 0.35;
    else {
      const g = walkGroundAt(w.islandId, w.x, w.z, w.harborId);
      if (g !== null) w.y = damp(w.y, g, 12, dt);
    }
  }
  function nearestGlideSite(x, z, maxD = 70) {
    let best = null;
    for (const site of world.glideSites) {
      const d = Math.hypot(x - site.x, z - site.z);
      if (d <= maxD && (!best || d < best.d)) best = { site, d };
    }
    return best ? best.site : null;
  }
  function tryLaunchGlide() {
    if (S.glide.active) return;
    if (S.onFoot) {
      if (S.walk.water) { boardBoat(); return; }
      showToast('Return to the boat to launch the glider.', true); return;
    }
    const site = nearestGlideSite(S.boat.x, S.boat.z, 70);
    if (!site) { showToast('Sail close to Moonwake Watchtower, Emberpeak or the Grand Lighthouse to launch the glider.', true); return; }
    S.glide = { active: true, x: site.x, z: site.z, y: site.y, heading: site.heading, speed: 15, thermal: false, landed: false, siteId: site.id, siteName: site.name };
    S.onFoot = false; keys.clear(); snapCamera(); updateHints();
    showToast('Glider launched from ' + site.name + ' — A/D steer · W climb · S dive', true);
  }
  function glideSurfaceAt(x, z) {
    for (const is of world.islands) {
      const L = world.layout[is.id], h = L.harbor;
      const vx = h.end.x - h.shore.x, vz = h.end.z - h.shore.z;
      const t = clamp(((x - h.shore.x) * vx + (z - h.shore.z) * vz) / (vx * vx + vz * vz || 1), 0, 1);
      const dd = Math.hypot(x - (h.shore.x + vx * t), z - (h.shore.z + vz * t));
      if (dd < 2.2 || Math.hypot(x - h.end.x, z - h.end.z) < 2.8) return { y: 1.22, islandId: is.id, harborId: is.id, water: false };
      const d = Math.hypot(x - is.center[0], z - is.center[1]);
      const R = world.radiusAt(is, Math.atan2(z - is.center[1], x - is.center[0]));
      if (d < R * 0.965) { const y = world.heightAt(is, x, z); if (y > -0.2) return { y, islandId: is.id, harborId: null, water: false }; }
    }
    return { y: 0.8, islandId: null, harborId: null, water: true };
  }
  function landGlide(surf) {
    const g = S.glide, x = g.x, z = g.z, hd = g.heading;
    S.glide.active = false; S.glide.landed = true;
    S.onFoot = true;
    if (surf.water) {
      S.walk = { x, z, y: 0.35, heading: hd, islandId: null, harborId: null, water: true, landingX: x, landingZ: z };
      showToast('Landed in the water — F or G to climb back aboard.', true);
    } else {
      S.walk = { x, z, y: Math.max(surf.y, 0.12), heading: hd, islandId: surf.islandId, harborId: surf.harborId, water: false, landingX: x, landingZ: z };
      showToast(surf.harborId ? 'Touched down on the harbor deck — F to board.' : 'Landed on ' + world.islands.find((i) => i.id === surf.islandId).name + ' — F to board near the boat.', true);
    }
    keys.clear(); snapCamera(); updateHints();
  }
  function updateGlide(dt) {
    const g = S.glide; if (!g.active) return;
    const climb = keys.has('KeyW') || keys.has('ArrowUp');
    const dive = keys.has('KeyS') || keys.has('ArrowDown');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    // Same heading convention as the boat: A (port/left) increases heading, D (starboard/right) decreases it.
    g.heading = wrapAngle(g.heading - steer * 1.15 * dt);
    const targetSpeed = 16 + (dive ? 7 : 0) - (climb ? 3 : 0);
    g.speed = damp(g.speed, targetSpeed, 2.2, dt);
    let vy = -2.2;
    if (climb) vy += 5.8;
    if (dive) vy -= 4.2;
    const thermal = Math.hypot(g.x - 160, g.z + 160) < 36 && g.y < 68;
    if (thermal) vy += 5.6;
    g.thermal = thermal;
    g.y = Math.min(78, g.y + vy * dt);
    g.x = clamp(g.x + Math.sin(g.heading) * g.speed * dt, -420, 420);
    g.z = clamp(g.z + Math.cos(g.heading) * g.speed * dt, -420, 420);
    const surf = glideSurfaceAt(g.x, g.z);
    if (g.y <= Math.max(0.8, surf.y + 0.45)) landGlide(surf);
  }
  function whaleAt(time) {
    const pts = world.whaleRoute; if (!pts || pts.length < 2) return { x: 0, z: 0, y: -9, heading: 0, breach: 0 };
    const f = ((time * 0.011) % 1 + 1) % 1, u = f * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(u)), t = u - i;
    const a = pts[i], b = pts[i + 1];
    const cyc = ((time * 0.085) % 1 + 1) % 1, breach = Math.max(0, Math.sin(cyc * TAU));
    return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), y: -3.2 + Math.pow(breach, 1.8) * 7.2, heading: Math.atan2(b.x - a.x, b.z - a.z), breach };
  }

  // ---------- camera ----------
  function startCamera(t) {
    const a = 0.82 + Math.sin(t * 0.042) * 0.22;
    const r = 158 + Math.sin(t * 0.031 + 0.8) * 9;
    return {
      pos: [Math.cos(a) * r, 51 + Math.sin(t * 0.1) * 2.4, Math.sin(a) * r],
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
    if (S.glide.active) {
      const g = S.glide, h = g.heading, fx = Math.sin(h), fz = Math.cos(h);
      const dist = 17.5 * S.cam.zoom, side = Math.sin(S.cam.orbit) * dist;
      const rx = Math.cos(h), rz = -Math.sin(h);
      const px = g.x - fx * dist * Math.cos(S.cam.orbit) + rx * side;
      const pz = g.z - fz * dist * Math.cos(S.cam.orbit) + rz * side;
      let py = g.y + 4.8 + S.cam.pitch * 8;
      const gy = groundAt(px, pz);
      if (gy > -50) py = Math.max(py, gy + 3);
      return { pos: [px, py, pz], target: [g.x + fx * 4.5, g.y - 1.2 + S.cam.pitch * 2 + (S.cam.aim || 0), g.z + fz * 4.5], fov: 62, near: 0.25, far: 1700 };
    }
    if (S.onFoot) {
      const w = S.walk, h = w.heading, fx = Math.sin(h), fz = Math.cos(h);
      const dist = 11.5 * S.cam.zoom, height = (5.0 + S.cam.pitch * 6) * Math.sqrt(S.cam.zoom);
      const ox = -fx * dist, oz = -fz * dist;
      const c = Math.cos(S.cam.orbit), s = Math.sin(S.cam.orbit);
      const rx = ox * c + oz * s, rz = -ox * s + oz * c;
      const px = w.x + rx, pz = w.z + rz;
      let py = w.y + height;
      const gy = groundAt(px, pz);
      if (gy > -50) py = Math.max(py, gy + 2.2);
      return { pos: [px, py, pz], target: [w.x + fx * 1.8, w.y + 1.35 + (S.cam.aim || 0), w.z + fz * 1.8], fov: 56, near: 0.25, far: 1700 };
    }
    const b = S.boat;
    const h = b.heading, fx = Math.sin(h), fz = Math.cos(h);
    const dist = 24.5 * S.cam.zoom;
    const height = (11.4 + S.cam.pitch * 12) * Math.sqrt(S.cam.zoom);
    const ox = -fx * dist, oz = -fz * dist;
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
  function projectPoint(cam, x, y, z) {
    const view = M4.lookAt(cam.pos, cam.target, [0, 1, 0]);
    const proj = M4.perspective((cam.fov || 56) * Math.PI / 180, window.innerWidth / Math.max(1, window.innerHeight), 0.25, 1700);
    const vp = M4.multiply(proj, view);
    const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (w <= 0.1) return null;
    const cx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w;
    const cy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
    if (cx < -1.15 || cx > 1.15 || cy < -1.15 || cy > 1.15) return null;
    return { x: (cx * 0.5 + 0.5) * window.innerWidth, y: (1 - (cy * 0.5 + 0.5)) * window.innerHeight };
  }

  // ---------- dialogue ----------
  function npcLines(npc) {
    const id = npc.id;
    if (id === 'maren') {
      if (S.letter === 'pickup') return ["The morning post is late and the tide will not wait. That sealed letter on the dock is for Elder Rowan at Windmill Rise.", "Take it with you when you set sail; the blue post on Windmill Rise's dock will find him."];
      if (S.letter === 'deliver') return ["That letter is for Elder Rowan at Windmill Rise. The blue post is at the end of their dock.", "Mind the Saltgate Arch on your way — she's a beauty, but her rocks bite."];
      return ["Rowan's reply came back on the evening gull. He says the mill has never looked better."];
    }
    if (id === 'tomas') return ["Tide pearls wash up along the buoy lanes — eight of them, big as a fist and twice as stubborn.", "Dive for the pink clams with the bright pearl inside. And if you pass the Sunken Bell, give it a ring for old Odo."];
    if (id === 'isolde') {
      if (S.lit.has('lantern')) return ["There she burns. The ships will find their way home tonight.", "Three lights keep the coast honest — the other two are Westwatch and Cormorant."];
      return ["Three lights keep the coast honest: Grand Lighthouse, Westwatch Light and Cormorant Light.", "Sail close and press your hand to the lamp-house door; the old oil catches quickly."];
    }
    if (id === 'rowan') {
      if (S.letter === 'deliver') return ["A letter? For me? Let me have it — I'll read it by the mill wheel.", "The blue post is right beside me; press your hand to it and the post is made."];
      if (S.letter === 'done') return ["Thank you, sailor. The mill turns easier for it. Have you seen the Whalebone Gate by the old wreck?"];
      return ["You've the look of someone bound for Lantern Cay. Maren keeps the post there."];
    }
    if (id === 'vex') {
      if (S.rivalDone) return ["You got the better wind today. The Nightjar will remember it.", "The whole bay is talking about your wake."];
      if (S.rival.status === 'lost') return ["The Nightjar still has the legs for it. Care for another go?", "I'll cast off the moment you close this parley. First to the Lantern Cay dock wins."];
      return ["My skiff Nightjar can beat any tub to Lantern Cay. Care to prove me wrong?", "I'll cast off the moment you close this parley. First to the Lantern Cay dock wins."];
    }
    if (id === 'brann') {
      if (S.lit.has('windwatch')) return ["The west beacon burns clean. You have a keeper's touch.", "Mind the Moonwake Watchtower on the reef to the east."];
      return ["Westwatch Light has gone cold. A keeper's hand on the lamp will wake it.", "The other lights are the Grand Lighthouse and Cormorant Light, down by the wreck."];
    }
    if (id === 'sora') return ["Eight tide pearls are scattered by the buoy lanes and quiet coves. Dive for the bright ones — they count toward the old pearl tally.", "Look for the pink clams with a pearl shining inside. The HUD keeps your count."];
    if (id === 'odo') {
      if (S.bellDone) return ["The bell still hums in the water. You rang it true.", "Every safe return since the chart had a name — that's what it rings for."];
      return ["The Sunken Bell has rung for every safe return since before the chart had a name.", "Put your hand to the bronze and ring it true. I'll keep watch from the rock."];
    }
    if (id === 'finn') {
      if (S.castaway === 'stranded') return ["My skiff stove in on Emberpeak's reef! I've been eating coconuts for three days. Could you tow me back to Lantern Cay?", "I'll cast off and ride behind you — just get me to the Lantern Cay dock."];
      if (S.castaway === 'aboard') return ["Wind's picking up — Lantern Cay dock, if you please!"];
      return ["Dry land, a warm meal, and a story worth telling. Thank you, sailor."];
    }
    if (id === 'meg') return ["That wreck's the Broken Meridian — I pulled the Whalebone Gate out of her hold. The whales were here long before us.", "Mind Cormorant Light on the headland; it's one of the three lights, and it's gone cold."];
    return ["Safe sailing, sailor."];
  }
  function showDialogue() {
    const d = S.dialogue; if (!d) return;
    const npc = npcById(d.npcId);
    $('dialogue-name').textContent = npc.name;
    $('dialogue-role').textContent = npc.role;
    $('dialogue-initial').textContent = npc.name.slice(0, 1);
    $('dialogue-text').textContent = d.lines[d.index];
    $('dialogue-progress').textContent = (d.index + 1) + ' / ' + d.lines.length;
    $('dialogue-box').classList.remove('hidden');
    $('helm').classList.add('hidden'); $('prompt').classList.add('hidden'); $('hints').classList.add('hidden');
  }
  function talkNpc(id) {
    const npc = npcById(id);
    if (!npc || S.npcHidden.has(id) || S.dialogue) return;
    S.metNpcs.add(id);
    S.dialogue = { npcId: id, lines: npcLines(npc), index: 0 };
    keys.clear();
    showDialogue();
    updateQuestUI();
  }
  function closeDialogue() {
    S.dialogue = null;
    $('dialogue-box').classList.add('hidden');
    $('helm').classList.remove('hidden'); $('hints').classList.remove('hidden');
    S.interaction = null;
  }
  function onDialogueFinished(id) {
    if (id === 'finn' && S.castaway === 'stranded') {
      S.castaway = 'aboard';
      S.npcHidden.add('finn');
      const f = npcById('finn');
      audio.chime('quest');
      showToast('Finn casts off behind you — tow him home to Lantern Cay', true);
      spawnBurst(f.x, f.y + 2, f.z, 30, [1, 0.8, 0.4]);
    }
    if (id === 'vex' && !S.rivalDone && S.rival.status !== 'racing') startRivalRace();
    updateQuestUI();
  }
  function advanceDialogue() {
    const d = S.dialogue; if (!d) return;
    if (d.index < d.lines.length - 1) {
      d.index++;
      showDialogue();
      audio.chime('soft');
      return;
    }
    const id = d.npcId;
    closeDialogue();
    onDialogueFinished(id);
  }

  // ---------- interaction & quest actions ----------
  function distXZ(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function findInteraction() {
    if (S.glide.active) return null;
    const b = S.onFoot ? S.walk : S.boat;
    let best = null;
    const consider = (id, text, x, z, r, action, prio = 0) => {
      const d = distXZ(b.x, b.z, x, z);
      if (d <= r) {
        const score = d - prio;
        if (!best || score < best.score) best = { id, text, action, d, score };
      }
    };
    if (S.onFoot) {
      for (const npc of world.npcs) {
        if (S.npcHidden.has(npc.id)) continue;
        consider('talk:' + npc.id, 'Talk to ' + npc.name, npc.x, npc.z, 5.6, () => talkNpc(npc.id));
      }
      return best;
    }
    if (S.letter === 'pickup') consider('pickup', "Collect the Postmaster's letter", world.letterPickup.x, world.letterPickup.z, 12, doPickup);
    if (S.letter === 'deliver') consider('deliver', 'Deliver the letter to Windmill Rise', world.delivery.x, world.delivery.z, 13, doDeliver);
    for (const lh of world.lighthouses) if (!S.lit.has(lh.id)) consider('light:' + lh.id, 'Light the ' + lh.name, lh.x, lh.z, 22, () => lightLighthouse(lh.id), 8);
    if (S.reg.status !== 'running') consider('regatta', S.reg.done ? 'Race the Sunset Regatta again' : 'Start the Sunset Regatta', world.regattaStart.x, world.regattaStart.z, 12, startRegatta);
    if (!S.bellDone) consider('bell', 'Ring the Sunken Bell', world.bell.x, world.bell.z, 17, ringBell);
    for (const p of world.pearls) if (!S.pearls.has(p.id)) consider('pearl:' + p.id, 'Dive for a Tide Pearl', p.x, p.z, p.r, () => collectPearl(p.id));
    for (const ph of world.photoSpots) if (!S.photos.has(ph.id)) consider('photo:' + ph.id, 'Photograph ' + ph.name, ph.x, ph.z, ph.r, () => capturePhoto(ph.id));
    for (const f of world.signalFires) if (!S.fires.has(f.id)) consider('fire:' + f.id, 'Light ' + f.name, f.x, f.z, 18, () => lightSignalFire(f.id));
    if (S.cargo.status === 'idle') consider('cargo', 'Take the cargo for the Shrine', world.cargoPickup.x, world.cargoPickup.z, 12, startCargoRun);
    if (S.cargo.status === 'carrying') consider('cargo-drop', 'Deliver the cargo to Shrine of Tides', world.cargoDrop.x, world.cargoDrop.z, 15, completeCargoRun);
    for (const bt of world.bottles) if (!S.bottles.has(bt.id)) consider('bottle:' + bt.id, 'Pick up a message bottle', bt.x, bt.z, bt.r, () => collectBottle(bt.id));
    for (const npc of world.npcs) {
      if (S.npcHidden.has(npc.id)) continue;
      consider('talk:' + npc.id, 'Talk to ' + npc.name, npc.x, npc.z, npc.talkR || 9, () => talkNpc(npc.id));
    }
    return best;
  }
  function doInteract() {
    if (S.dialogue) { advanceDialogue(); return; }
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
    showBanner("The Postmaster's Letter", 'Delivered to Windmill Rise — Elder Rowan owes you a story.');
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
      S.festival = true;
      audio.chime('big');
      showBanner('Kindle the Coast', 'All three lights burn over the isles.');
      showToast('Lantern Festival — lanterns are rising from every harbor!', true);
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
  function ringBell() {
    if (S.bellDone) return;
    S.bellDone = true;
    audio.bell();
    showToast('The Sunken Bell rings out — the whole bay answers', true);
    showBanner('The Sunken Bell', 'Its note rolls across the water and every lantern seems brighter.');
    spawnBurst(world.bell.x, world.bell.y + 5, world.bell.z, 60, [1, 0.82, 0.34]);
    afterQuestComplete('bell');
    updateQuestUI();
  }
  function collectPearl(id) {
    if (S.pearls.has(id)) return;
    S.pearls.add(id);
    const p = world.pearls.find((q) => q.id === id);
    audio.chime('quest');
    showToast('Tide Pearl recovered — ' + S.pearls.size + ' / ' + world.pearls.length, true);
    spawnBurst(p.x, 1.5, p.z, 28, [0.45, 1.0, 0.9]);
    if (S.pearls.size >= world.pearls.length && !S.pearlsDone) {
      S.pearlsDone = true;
      audio.chime('big');
      showBanner('Pearls of the Tide', 'All eight tide pearls are yours — the deep has been generous.');
      afterQuestComplete('pearls');
    }
    updateQuestUI();
  }
  function capturePhoto(id) {
    if (S.photos.has(id)) return;
    S.photos.add(id);
    const ph = world.photoSpots.find((p) => p.id === id);
    const flash = $('photo-flash');
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
    audio.shutter(); audio.chime('quest');
    showToast('Postcard captured — ' + ph.name + ' (' + S.photos.size + ' / ' + world.photoSpots.length + ')', true);
    spawnBurst(ph.x, 2.6, ph.z, 22, [1, 0.84, 0.42]);
    if (S.photos.size >= world.photoSpots.length && !S.photosDone) {
      S.photosDone = true;
      audio.chime('big');
      showBanner('Postcards from the Archipelago', 'Four golden views, ready for the morning post.');
      afterQuestComplete('photos');
    }
    updateQuestUI();
  }
  function lightSignalFire(id) {
    const f = world.signalFires.find((s) => s.id === id);
    if (!f || S.fires.has(id)) return;
    S.fires.add(id);
    audio.chime('quest');
    showToast('Signal fire lit — ' + f.name + ' (' + S.fires.size + ' / ' + world.signalFires.length + ')', true);
    spawnBurst(f.x, f.y + 2, f.z, 30, [1, 0.56, 0.24]);
    if (S.fires.size >= world.signalFires.length && !S.firesDone) {
      S.firesDone = true;
      audio.chime('big');
      showBanner('Keep the Fires Burning', 'Three watchfires blaze across the coast — every sail can see the way home.');
      afterQuestComplete('fires');
    }
    updateQuestUI();
  }
  function startCargoRun() {
    if (S.cargo.status !== 'idle') return;
    S.cargo.status = 'carrying'; S.cargo.timeLeft = 50;
    S.tracked = 'cargo';
    audio.chime('quest');
    showToast('Cargo aboard — reach Shrine of Tides in 50 seconds!', true);
    updateQuestUI();
  }
  function completeCargoRun() {
    if (S.cargo.status !== 'carrying') return;
    const spare = Math.max(0, S.cargo.timeLeft);
    S.cargo.status = 'done';
    audio.chime('big');
    showBanner('The Cargo Run', 'Delivered to Shrine of Tides with ' + fmtTime(spare) + ' to spare.');
    spawnBurst(world.cargoDrop.x, 2.4, world.cargoDrop.z, 55, [1, 0.78, 0.32]);
    afterQuestComplete('cargo');
    updateQuestUI();
  }
  function updateCargo(dt) {
    if (S.cargo.status !== 'carrying') return;
    S.cargo.timeLeft -= dt;
    if (S.cargo.timeLeft <= 0) {
      S.cargo.timeLeft = 0; S.cargo.status = 'idle';
      audio.thud();
      showToast('The cargo spoiled on the tide — take a fresh crate at Lantern Cay.', true);
      updateQuestUI();
      return;
    }
    if (distXZ(S.boat.x, S.boat.z, world.cargoDrop.x, world.cargoDrop.z) < 15) completeCargoRun();
  }
  function collectBottle(id) {
    if (S.bottles.has(id)) return;
    const b = world.bottles.find((q) => q.id === id);
    S.bottles.add(id);
    audio.chime('quest');
    showToast('Message bottle — ' + b.text + ' (' + S.bottles.size + ' / ' + world.bottles.length + ')', true);
    spawnBurst(b.x, 0.8, b.z, 24, [0.45, 1.0, 0.92]);
    if (S.bottles.size >= world.bottles.length && !S.bottlesDone) {
      S.bottlesDone = true;
      audio.chime('big');
      showBanner('Messages in the Bottles', 'Five voices from the tide — all found and read.');
      afterQuestComplete('bottles');
    }
    updateQuestUI();
  }
  function samplePath(path, dist) {
    const pts = path.points, cum = path.cum;
    if (dist <= 0) return { x: pts[0].x, z: pts[0].z, heading: Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z) };
    for (let i = 1; i < pts.length; i++) {
      if (dist <= cum[i]) {
        const t = (dist - cum[i - 1]) / Math.max(0.0001, cum[i] - cum[i - 1]);
        const a = pts[i - 1], b = pts[i];
        const heading = Math.atan2(b.x - a.x, b.z - a.z);
        return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), heading };
      }
    }
    const last = pts.length - 1;
    return { x: pts[last].x, z: pts[last].z, heading: Math.atan2(pts[last].x - pts[last - 1].x, pts[last].z - pts[last - 1].z) };
  }
  function startRivalRace() {
    if (S.rival.status === 'racing' || S.rivalDone) return;
    const path = world.rivalPath;
    const s = samplePath(path, 0);
    S.rival.status = 'racing'; S.rival.traveled = 0; S.rival.x = s.x; S.rival.z = s.z; S.rival.heading = s.heading;
    S.npcHidden.add('vex');
    S.tracked = 'rival';
    audio.horn();
    showToast('The Nightjar sets sail! Beat Vex to the Lantern Cay dock.', true);
    updateQuestUI();
  }
  function winRival() {
    if (S.rival.status !== 'racing') return;
    S.rival.status = 'won'; S.rivalDone = true;
    S.npcHidden.delete('vex');
    audio.chime('big');
    showBanner("The Rival's Wake", 'You beat the Nightjar to Lantern Cay — Vex will not hear the end of it.');
    spawnBurst(S.boat.x, 3.2, S.boat.z, 65, [1, 0.82, 0.3]);
    afterQuestComplete('rival');
    updateQuestUI();
  }
  function loseRival() {
    S.rival.status = 'lost';
    S.npcHidden.delete('vex');
    audio.thud();
    showToast('The Nightjar won this time — challenge Vex again at Windmill Rise.', true);
    updateQuestUI();
  }
  function updateRival(dt) {
    const rv = S.rival;
    if (rv.status !== 'racing') return;
    rv.traveled += rv.speed * dt;
    const path = world.rivalPath;
    if (rv.traveled >= path.total) { loseRival(); return; }
    const s = samplePath(path, rv.traveled);
    rv.x = s.x; rv.z = s.z; rv.heading = s.heading;
    if (distXZ(S.boat.x, S.boat.z, world.letterPickup.x, world.letterPickup.z) < 15) winRival();
  }
  function updateCastaway() {
    if (S.castaway !== 'aboard') return;
    if (distXZ(S.boat.x, S.boat.z, world.letterPickup.x, world.letterPickup.z) < 15) {
      S.castaway = 'done';
      S.npcHidden.add('finn');
      audio.chime('big');
      showBanner("The Castaway's Signal", 'Finn is home safe at Lantern Cay — the dock erupts in cheers.');
      spawnBurst(world.letterPickup.x, 3, world.letterPickup.z, 55, [1, 0.82, 0.34]);
      afterQuestComplete('castaway');
      updateQuestUI();
    }
  }
  function afterQuestComplete(id) {
    if (S.tracked === id) {
      const start = QUEST_ORDER.indexOf(id);
      for (let k = 1; k <= QUEST_ORDER.length; k++) {
        const q = QUEST_ORDER[(start + k) % QUEST_ORDER.length];
        if (!isDone(q)) { S.tracked = q; break; }
      }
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
    const b = activePos();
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
    if (S.tracked === 'bell') {
      if (S.bellDone) return null;
      const bell = world.bell;
      return { x: bell.x, z: bell.z, y: bell.y + 3, pillarY: bell.y + 0.4, pillarH: 36, label: 'Ring the Sunken Bell', kind: 'bell' };
    }
    if (S.tracked === 'pearls') {
      let best = null;
      for (const p of world.pearls) if (!S.pearls.has(p.id)) {
        const d = distXZ(b.x, b.z, p.x, p.z);
        if (!best || d < best.d) best = { p, d };
      }
      if (!best) return null;
      return { x: best.p.x, z: best.p.z, y: 1.5, pillarY: 0.2, pillarH: 22, label: 'Dive for a tide pearl', kind: 'pearl' };
    }
    if (S.tracked === 'castaway') {
      if (S.castaway === 'done') return null;
      if (S.castaway === 'stranded') {
        const f = npcById('finn');
        return { x: f.x, z: f.z, y: f.y + 2, pillarY: f.y + 0.2, pillarH: 30, label: 'Rescue Finn on Emberpeak', kind: 'castaway' };
      }
      return { x: world.letterPickup.x, z: world.letterPickup.z, y: 2.1, pillarY: 0.5, pillarH: 34, label: 'Tow Finn home to Lantern Cay', kind: 'castaway' };
    }
    if (S.tracked === 'rival') {
      if (S.rivalDone) return null;
      if (S.rival.status === 'racing') return { x: world.letterPickup.x, z: world.letterPickup.z, y: 2.1, pillarY: 0.5, pillarH: 36, label: 'Beat the Nightjar to Lantern Cay', kind: 'rival' };
      const v = npcById('vex');
      return { x: v.x, z: v.z, y: v.y + 2, pillarY: v.y + 0.2, pillarH: 28, label: 'Challenge Vex at Windmill Rise', kind: 'rival' };
    }
    if (S.tracked === 'photos') {
      let best = null;
      for (const ph of world.photoSpots) if (!S.photos.has(ph.id)) {
        const d = distXZ(b.x, b.z, ph.x, ph.z);
        if (!best || d < best.d) best = { ph, d };
      }
      if (!best) return null;
      return { x: best.ph.x, z: best.ph.z, y: 3.0, pillarY: 0.2, pillarH: 24, label: 'Photograph ' + best.ph.name, kind: 'photo' };
    }
    if (S.tracked === 'fires') {
      let best = null;
      for (const f of world.signalFires) if (!S.fires.has(f.id)) {
        const d = distXZ(b.x, b.z, f.x, f.z);
        if (!best || d < best.d) best = { f, d };
      }
      if (!best) return null;
      return { x: best.f.x, z: best.f.z, y: best.f.y + 2, pillarY: best.f.y + 0.4, pillarH: 32, label: 'Light ' + best.f.name, kind: 'fire' };
    }
    if (S.tracked === 'cargo') {
      if (S.cargo.status === 'idle') return { x: world.cargoPickup.x, z: world.cargoPickup.z, y: 1.4, pillarY: 0.3, pillarH: 26, label: 'Take the cargo for the Shrine', kind: 'cargo' };
      if (S.cargo.status === 'carrying') return { x: world.cargoDrop.x, z: world.cargoDrop.z, y: 2.1, pillarY: 0.5, pillarH: 32, label: 'Deliver the cargo · ' + Math.ceil(S.cargo.timeLeft) + 's left', kind: 'cargo' };
      return null;
    }
    if (S.tracked === 'bottles') {
      let best = null;
      for (const bt of world.bottles) if (!S.bottles.has(bt.id)) {
        const d = distXZ(b.x, b.z, bt.x, bt.z);
        if (!best || d < best.d) best = { bt, d };
      }
      if (!best) return null;
      return { x: best.bt.x, z: best.bt.z, y: 1.2, pillarY: 0.2, pillarH: 20, label: 'Recover a message bottle', kind: 'bottle' };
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
    S.windAngle += dt * (0.52 + 0.1 * Math.sin(S.time * 0.37));
    const wh = whaleAt(S.time);
    S.whale = { x: wh.x, z: wh.z, y: wh.y, breach: wh.breach };
    if (wh.breach > 0.55) {
      S.fxAcc.whale += dt * 28;
      while (S.fxAcc.whale >= 1) {
        S.fxAcc.whale -= 1;
        S.fx.sparks.push({ x: wh.x + fxRng.range(-1.2, 1.2), y: wh.y + 1.7, z: wh.z + fxRng.range(-1.2, 1.2), vx: fxRng.range(-2.4, 2.4), vy: fxRng.range(3.5, 7.0), vz: fxRng.range(-2.4, 2.4), life: fxRng.range(0.7, 1.5), maxLife: 1.5, size0: fxRng.range(0.18, 0.38), size1: 0.02, r: 0.78, g: 0.93, b: 0.98, alpha0: 0.9, gravity: 6.0, drag: 0.1 });
      }
    }
    if (S.mode === 'playing' && !S.whaleSeen && wh.breach > 0.45) {
      const ap = activePos();
      if (Math.hypot(ap.x - wh.x, ap.z - wh.z) < 85) {
        S.whaleSeen = true;
        showToast(world.whaleName + ' breaches off the bow!', true);
      }
    }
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
    if (world.shrine && S.fx.fireflies.length < 32) {
      S.fxAcc.firefly += dt * 4.6;
      while (S.fxAcc.firefly >= 1 && S.fx.fireflies.length < 32) {
        S.fxAcc.firefly -= 1;
        const cp = world.shrine.crystalPos;
        const a = fxRng.range(0, TAU), r = fxRng.range(5, 18);
        S.fx.fireflies.push({ x: cp[0] + Math.cos(a) * r, y: cp[1] + fxRng.range(-3, 5), z: cp[2] + Math.sin(a) * r, vx: fxRng.range(-0.3, 0.3), vy: fxRng.range(0.05, 0.4), vz: fxRng.range(-0.3, 0.3), life: fxRng.range(3.5, 7), maxLife: 7, size0: 0.16, size1: 0.08, r: 0.3, g: 1.0, b: 0.82, alpha0: 0.75, gravity: 0, drag: 0.2 });
      }
    }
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
    for (const il of world.islets) {
      const dx = b.x - il.x, dz = b.z - il.z, d = Math.hypot(dx, dz), allowed = il.r * 1.05 + 1.2;
      if (d < allowed && d > 0.01) {
        b.x = il.x + (dx / d) * allowed; b.z = il.z + (dz / d) * allowed;
        if (b.speed > 4 && b.hitCd <= 0) { audio.thud(); showToast('The rocks push you back', false); b.hitCd = 0.8; }
        b.speed *= 0.32;
      }
    }
    if (b.x < -430) { b.x = -430; b.speed *= .3; } if (b.x > 430) { b.x = 430; b.speed *= .3; }
    if (b.z < -430) { b.z = -430; b.speed *= .3; } if (b.z > 430) { b.z = 430; b.speed *= .3; }

    const fx = Math.sin(b.heading), fz = Math.cos(b.heading), rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
    if (Math.abs(b.speed) > 1.6) {
      S.fxAcc.wake += dt * (2 + Math.abs(b.speed) * 1.35);
      while (S.fxAcc.wake >= 1) {
        S.fxAcc.wake -= 1;
        const side = fxRng.range(-0.65, 0.65);
        S.fx.wake.push({ x: b.x - fx * 3.1 + rx * side, y: 0.14, z: b.z - fz * 3.1 + rz * side, vx: -fx * b.speed * 0.12 + rx * fxRng.range(-0.3, 0.3), vy: 0.05, vz: -fz * b.speed * 0.12 + rz * fxRng.range(-0.3, 0.3), life: fxRng.range(1.0, 2.0), maxLife: 2.0, size0: fxRng.range(0.35, 0.65), size1: fxRng.range(1.6, 2.5), r: 0.92, g: 0.88, b: 0.78, alpha0: 0.42, gravity: 0, drag: 0.1 });
      }
    }
    if (Math.abs(b.speed) > 7) {
      S.fxAcc.spray += dt * Math.abs(b.speed) * 0.55;
      while (S.fxAcc.spray >= 1) {
        S.fxAcc.spray -= 1;
        const side = fxRng.sign();
        S.fx.wake.push({ x: b.x + fx * 3.0 + rx * side * 0.7, y: 0.22, z: b.z + fz * 3.0 + rz * side * 0.7, vx: rx * side * fxRng.range(1.0, 2.6) + fx * b.speed * 0.1, vy: fxRng.range(0.5, 1.6), vz: rz * side * fxRng.range(1.0, 2.6) + fz * b.speed * 0.1, life: 0.75, maxLife: 0.75, size0: 0.2, size1: 0.7, r: 0.95, g: 0.93, b: 0.86, alpha0: 0.55, gravity: 1.2, drag: 0.2 });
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
        audio.chime('quest');
        spawnBurst(lm.x, lm.y + 4, lm.z, 24, [1, 0.8, 0.35]);
        updateQuestUI();
        if (S.discovered.size >= world.islands.length && !S.chartDone) {
          S.chartDone = true;
          audio.chime('big');
          showBanner('Chart the Five Isles', 'Every island on the chart is yours.');
          afterQuestComplete('chart');
        }
      }
    }
    for (const lm of world.landmarks) {
      if (S.landmarks.has(lm.id)) continue;
      if (distXZ(S.boat.x, S.boat.z, lm.x, lm.z) < lm.discoverR) {
        S.landmarks.add(lm.id);
        S.waveT = 1.4;
        showToast('Landmark charted — ' + lm.name + ' (' + S.landmarks.size + ' / ' + world.landmarks.length + ')', true);
        audio.chime('quest');
        spawnBurst(lm.x, lm.y + 3, lm.z, 22, [1, 0.82, 0.35]);
        updateQuestUI();
      }
    }
  }

  // ---------- scene assembly ----------
  const ID = M4.identity();
  function ringModel(r, bob = 0) {
    return M4.multiply(M4.translate(r.x, r.y + bob, r.z), M4.rotateY(r.yaw));
  }
  function laneSample(lane, f) {
    const pts = lane.points;
    f = ((f % 1) + 1) % 1;
    const u = f * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(u)), t = u - i;
    const a = pts[i], b = pts[i + 1];
    return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), heading: Math.atan2(b.x - a.x, b.z - a.z) };
  }
  function duskEnv(d) {
    if (d <= 0.001) return world.env;
    const e = world.env, m = (a, b) => [a[0] + (b[0] - a[0]) * d, a[1] + (b[1] - a[1]) * d, a[2] + (b[2] - a[2]) * d];
    return Object.assign({}, e, {
      sunColor: m(e.sunColor, [1.15, 0.44, 0.22]), skyAmbient: m(e.skyAmbient, [0.36, 0.30, 0.34]),
      groundAmbient: m(e.groundAmbient, [0.17, 0.14, 0.16]), zenith: m(e.zenith, [0.015, 0.035, 0.12]),
      mid: m(e.mid, [0.18, 0.06, 0.18]), horizon: m(e.horizon, [0.75, 0.25, 0.16]),
      ground: m(e.ground, [0.32, 0.15, 0.14]), cloudLit: m(e.cloudLit, [0.8, 0.38, 0.32]),
      cloudDark: m(e.cloudDark, [0.24, 0.11, 0.19]), fogColor: m(e.fogColor, [0.34, 0.17, 0.20]),
      fogDensity: e.fogDensity * (1 + d * 0.8), waterDeep: m(e.waterDeep, [0.008, 0.06, 0.13]),
      waterShallow: m(e.waterShallow, [0.02, 0.23, 0.30]),
    });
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
    // Round-4 captain at the helm, with a wind-driven scarf; visible from the chase camera.
    if (!S.onFoot && !S.glide.active) {
      const capMesh = S.waveT > 0 ? world.meshes.captainWave : world.meshes.captain;
      const capModel = M4.multiply(boatModel, M4.model([0.38, 0.84, -1.24], 0, 0, Math.sin(time * 1.2) * 0.03, 1.0));
      opaque.push({ mesh: capMesh, model: capModel, shadow: true, reflection: true });
      const flap = Math.sin(time * 6.0) * (0.14 + Math.min(0.35, Math.abs(b.speed) * 0.025));
      const scarfModel = M4.multiply(boatModel, M4.multiply(M4.translate(0.36, 2.82, -1.24), M4.rotateY(flap - 0.15)));
      opaque.push({ mesh: world.meshes.captainScarf, model: scarfModel, shadow: false, reflection: true });
    }
    // Captain on foot / treading water after a glide landing.
    if (S.onFoot) {
      const w = S.walk;
      const moving = keys.has('KeyW') || keys.has('KeyA') || keys.has('KeyS') || keys.has('KeyD');
      const walkBob = moving ? Math.abs(Math.sin(time * 9.5)) * 0.06 : Math.sin(time * 1.6) * 0.015;
      const capMesh = S.waveT > 0 ? world.meshes.captainWave : world.meshes.captainWalk;
      const wm = M4.model([w.x, w.y + walkBob, w.z], w.heading, 0, Math.sin(time * 9.5) * (moving ? 0.035 : 0.01), 1.0);
      opaque.push({ mesh: capMesh, model: wm, shadow: true, reflection: true });
      const flap = Math.sin(time * 5.6) * (0.16 + (moving ? 0.18 : 0));
      const sm = M4.multiply(M4.model([w.x, w.y + walkBob, w.z], w.heading, 0, 0, 1.0), M4.multiply(M4.translate(0, 1.98, 0), M4.rotateY(flap - 0.1)));
      opaque.push({ mesh: world.meshes.captainScarf, model: sm, shadow: false, reflection: true });
    }
    // The glider: bright delta wing with the captain hanging underneath.
    if (S.glide.active) {
      const g = S.glide;
      const steer = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const climb = keys.has('KeyW') || keys.has('ArrowUp');
      const dive = keys.has('KeyS') || keys.has('ArrowDown');
      const gm = M4.model([g.x, g.y, g.z], g.heading, (climb ? -0.10 : 0) + (dive ? 0.14 : 0) + Math.sin(time * 1.6) * 0.015, -steer * 0.28 + Math.sin(time * 1.2) * 0.02, 1.0);
      opaque.push({ mesh: world.meshes.glider, model: gm, shadow: true, reflection: true, emissiveMul: 0.45 });
    }
    // Moored rowboats and ambient sails — small signs of a living archipelago.
    for (const mb of world.mooredBoats) {
      const mm = M4.model([mb.x, mb.y + Math.sin(time * 1.5 + mb.phase) * 0.05, mb.z], mb.yaw, 0, Math.sin(time * 1.2 + mb.phase) * 0.035, 1);
      opaque.push({ mesh: world.meshes.dinghy, model: mm, shadow: false, reflection: true });
    }
    for (const ab of world.ambientBoats) {
      const lane = world.lanes[ab.lane];
      const p = laneSample(lane, ab.phase + ab.dir * time * ab.speed);
      const hh = p.heading + (ab.dir < 0 ? Math.PI : 0);
      const am = M4.model([p.x, Math.sin(time * 1.7 + ab.phase * 31) * 0.08, p.z], hh, Math.sin(time * 1.1 + ab.phase * 19) * 0.02, Math.sin(time * 0.9 + ab.phase * 13) * 0.035, ab.scale);
      opaque.push({ mesh: world.meshes.boat, model: am, shadow: true, reflection: true, colorMul: ab.tint, emissiveMul: 0.8 });
    }
    if (S.cargo.status === 'idle') {
      opaque.push({ mesh: world.meshes.cargo, model: M4.model([world.cargoPickup.x, 0.08 + Math.sin(time * 1.4) * 0.04, world.cargoPickup.z], 0.5, 0, 0, 1), shadow: false, reflection: true });
    } else if (S.cargo.status === 'carrying') {
      const cm = M4.model([b.x + Math.sin(b.heading) * 3.2, 1.15 + bob, b.z + Math.cos(b.heading) * 3.2], b.heading, 0, 0, 0.68);
      opaque.push({ mesh: world.meshes.cargo, model: cm, shadow: false, reflection: true });
    }
    // Named townsfolk, bobbing gently at their posts.
    world.npcs.forEach((npc, i) => {
      if (S.npcHidden.has(npc.id)) return;
      const npcModel = M4.model([npc.x, npc.y + Math.sin(time * 1.7 + i * 1.3) * 0.015, npc.z], npc.yaw, 0, 0, 1);
      opaque.push({ mesh: npc.mesh, model: npcModel, shadow: true, reflection: true });
    });
    // Lantern-festival crowd gathering at the shore end of every dock.
    if (S.festival) {
      for (let hi = 0; hi < world.islands.length; hi++) {
        const is = world.islands[hi], h = world.layout[is.id].harbor;
        for (let j = 0; j < 3; j++) {
          const a = h.theta + (j - 1) * 0.17;
          const R = world.radiusAt(is, a);
          const x = is.center[0] + Math.cos(a) * R * 0.955;
          const z = is.center[1] + Math.sin(a) * R * 0.955;
          const y = Math.max(0.3, world.heightAt(is, x, z));
          const npc = world.npcs[(hi * 3 + j) % world.npcs.length];
          const cm = M4.model([x, y + Math.sin(time * 1.8 + hi + j) * 0.02, z], Math.PI / 2 - a + (j - 1) * 0.2, 0, 0, 1);
          opaque.push({ mesh: npc.mesh, model: cm, shadow: true, reflection: true });
        }
      }
    }
    // Rival boat Nightjar, tinted cold blue against the player's warm sails.
    if (S.rival.status === 'racing') {
      const rv = S.rival;
      const rModel = M4.model([rv.x, Math.sin(time * 1.5 + rv.x * 0.05) * 0.07, rv.z], rv.heading, Math.sin(time * 1.1) * 0.02, Math.sin(time * 0.9) * 0.035, 0.92);
      opaque.push({ mesh: world.meshes.boat, model: rModel, shadow: true, reflection: true, colorMul: [0.52, 0.72, 1.08, 1], emissiveMul: 0.8 });
    }
    // Finn's towed dinghy while he is aboard.
    if (S.castaway === 'aboard') {
      const dx = b.x - Math.sin(b.heading) * 9.8 + Math.cos(b.heading) * 1.4;
      const dz = b.z - Math.cos(b.heading) * 9.8 - Math.sin(b.heading) * 1.4;
      const dModel = M4.model([dx, Math.sin(time * 1.6 + 1) * 0.06, dz], b.heading + 0.08 * Math.sin(time * 1.3), 0, Math.sin(time * 1.2) * 0.04, 1);
      opaque.push({ mesh: world.meshes.dinghy, model: dModel, shadow: false, reflection: true });
    }
    // Pearl clams waiting in the water.
    world.pearls.forEach((p, i) => {
      if (S.pearls.has(p.id)) return;
      const pm = M4.multiply(M4.translate(p.x, 0.12 + Math.sin(time * 1.6 + i * 1.7) * 0.05, p.z), M4.rotateY(time * 0.2 + i));
      opaque.push({ mesh: world.meshes.pearlBase, model: pm, shadow: false, reflection: true });
    });
    // Floating message bottles with a bright glass glint.
    world.bottles.forEach((bt, i) => {
      if (S.bottles.has(bt.id)) return;
      const bm = M4.multiply(M4.translate(bt.x, 0.18 + Math.sin(time * 1.8 + i * 1.3) * 0.08, bt.z), M4.rotateY(time * 0.35 + i * 1.7));
      opaque.push({ mesh: world.meshes.bottle, model: bm, shadow: false, reflection: true, emissiveMul: 1.2 });
    });
    // Lit signal fires add a bright flame above their brazier.
    for (const f of world.signalFires) {
      if (!S.fires.has(f.id)) continue;
      const fm = M4.translate(f.x, f.y + 1.16 + Math.sin(time * 7.3 + f.x) * 0.08, f.z);
      opaque.push({ mesh: world.meshes.signalFlame, model: fm, shadow: false, reflection: true, emissiveMul: 1.8 });
    }
    // Golden postcard viewpoints.
    for (const ph of world.photoSpots) {
      if (S.photos.has(ph.id)) continue;
      const fm = M4.model([ph.x, 0.12 + Math.sin(time * 1.3 + ph.x * 0.1) * 0.05, ph.z], ph.yaw, 0, 0, 1);
      opaque.push({ mesh: world.meshes.photoFrame, model: fm, shadow: false, reflection: true });
    }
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
    glow.push({ mesh: world.meshes.glowStatic, model: ID, intensity: 0.85, pulse: 0.45 });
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
    world.pearls.forEach((p, i) => {
      if (S.pearls.has(p.id)) return;
      const pm = M4.multiply(M4.translate(p.x, 0.12 + Math.sin(time * 1.6 + i * 1.7) * 0.05, p.z), M4.rotateY(time * 0.2 + i));
      glow.push({ mesh: world.meshes.pearlGlow, model: pm, intensity: 0.95, pulse: 0.75 });
    });
    world.bottles.forEach((bt, i) => {
      if (S.bottles.has(bt.id)) return;
      const gmodel = M4.translate(bt.x, 0.5 + Math.sin(time * 1.8 + i * 1.3) * 0.08, bt.z);
      glow.push({ mesh: world.meshes.pearlGlow, model: gmodel, intensity: 0.55, pulse: 0.9 });
    });
    for (const f of world.signalFires) {
      if (!S.fires.has(f.id)) continue;
      glow.push({ mesh: world.meshes.pearlGlow, model: M4.translate(f.x, f.y + 1.6, f.z), intensity: 1.1, pulse: 1.2 });
    }
    // Emberpeak thermals: rising glowing rings around the volcano.
    for (let i = 0; i < 3; i++) {
      const ty = 13 + ((time * 2.4 + i * 7) % 27);
      const tm = M4.multiply(M4.translate(160, ty, -160), M4.rotateY(time * 0.15 + i * 0.8));
      glow.push({ mesh: world.meshes.ringGlow, model: tm, intensity: 0.45, pulse: 0.6 });
    }
    // Lantern festival: warm lanterns rising from every harbor.
    if (S.festival) {
      for (let hi = 0; hi < world.islands.length; hi++) {
        const h = world.layout[world.islands[hi].id].harbor;
        for (let j = 0; j < 6; j++) {
          const lx = h.end.x + (j - 2.5) * 1.4 + Math.cos(time * 0.3 + j * 1.7 + hi) * 1.8;
          const lz = h.end.z + Math.sin(time * 0.27 + j * 1.3 + hi) * 2.6;
          const ly = 2.4 + ((time * 0.7 + j * 2.5 + hi * 1.3) % 20);
          const lm = M4.multiply(M4.translate(lx, ly, lz), M4.scale(0.65, 0.65, 0.65));
          glow.push({ mesh: world.meshes.festivalLantern, model: lm, intensity: 1.25, pulse: 0.55 });
        }
      }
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
      // Gull flocks over every harbour.
      for (let hi = 0; hi < world.islands.length; hi++) {
        const is = world.islands[hi];
        for (let i = 0; i < 4; i++) {
          const a = time * (0.17 + i * 0.011) + hi * 1.7 + i * 1.4;
          const rr = is.radius * (0.52 + i * 0.04);
          const bx = is.center[0] + Math.cos(a) * rr, bz = is.center[1] + Math.sin(a) * rr;
          const by = 17 + (i % 3) * 4 + Math.sin(time * 0.5 + i) * 1.5;
          opaque.push({ mesh: world.meshes.bird, model: M4.model([bx, by, bz], -a + Math.PI / 2, 0, Math.sin(time * 2.1 + i) * 0.22, 1.25), shadow: false, reflection: true });
        }
      }
    }
    // The Lantern Whale surfacing on its strait route.
    {
      const wh = whaleAt(time);
      if (wh.y > -2.2) {
        const wm = M4.model([wh.x, wh.y, wh.z], wh.heading, Math.sin(time * 1.4) * 0.08, Math.sin(time * 1.1) * 0.06, 1.0);
        opaque.push({ mesh: world.meshes.whale, model: wm, shadow: true, reflection: true });
      }
    }
    const alphaList = renderList(S.fx.wake).concat(renderList(S.fx.smoke));
    const addList = renderList(S.fx.embers).concat(renderList(S.fx.fireflies)).concat(renderList(S.fx.sparks));
    let focus;
    if (S.mode === 'start') focus = [0, 8, -4];
    else focus = [b.x + Math.sin(b.heading) * 20, 3, b.z + Math.cos(b.heading) * 20];
    if (!renderOpts.shadows) for (const it of opaque) it.shadow = false;
    const waterState = { boat: [b.x, b.z, Math.sin(b.heading), Math.cos(b.heading)], speed: Math.min(1.6, Math.abs(b.speed) / 18), islands: world.waterIslands };
    return { env: duskEnv(S.dusk), opaque, foam, glow, water: renderOpts.water !== false, waterState, particles: { alpha: alphaList, additive: addList }, shadowFocus: focus, shadowExtent: 155, exposure: renderOpts.exposure * (1 - 0.20 * S.dusk), bloomStrength: renderOpts.bloom };
  }

  function updateNpcLabels(cam) {
    if (!npcLabels.length) return;
    let nearest = null, nearestD2 = 1e12;
    const ap = activePos();
    for (const item of npcLabels) {
      const npc = item.npc;
      if (S.mode !== 'playing' || S.glide.active || S.npcHidden.has(npc.id)) continue;
      const d2 = (npc.x - ap.x) ** 2 + (npc.z - ap.z) ** 2;
      if (d2 < nearestD2) { nearestD2 = d2; nearest = item; }
    }
    for (const item of npcLabels) {
      const npc = item.npc, el = item.el;
      if (item !== nearest || nearestD2 > 65 * 65) { el.style.display = 'none'; continue; }
      const p = projectPoint(cam, npc.x, npc.y + 2.55, npc.z);
      if (!p) { el.style.display = 'none'; continue; }
      el.style.display = 'block';
      el.style.left = p.x.toFixed(1) + 'px';
      el.style.top = p.y.toFixed(1) + 'px';
    }
  }
  function renderFrame() {
    if (S.mode === 'map') return;
    const cam = currentCamera();
    updateNpcLabels(cam);
    renderer.render(buildScene(S.time), cam, S.time);
  }

  // ---------- HUD ----------
  function questInfo(id) {
    let desc = '', meta = '', pct = 0;
    if (id === 'letter') {
      if (S.letter === 'pickup') { desc = 'Collect the sealed letter at the Lantern Cay dock.'; meta = 'DOCK'; pct = 0; }
      else if (S.letter === 'deliver') { desc = 'Deliver it to the blue letter post at Windmill Rise.'; meta = 'WINDMILL'; pct = 0.5; }
      else { desc = 'Delivered safely. Elder Rowan will remember your name.'; meta = 'DONE'; pct = 1; }
    } else if (id === 'lighthouses') {
      desc = S.lhDone ? 'All three lights burn across the isles.' : 'Light the three lighthouses: Grand, Westwatch and Cormorant.';
      meta = S.lit.size + '/3'; pct = S.lit.size / 3;
    } else if (id === 'regatta') {
      if (S.reg.status === 'running') { desc = 'The clock is running — pass every ring in order.'; meta = S.reg.index + '/10'; pct = S.reg.index / 10; }
      else if (S.reg.done) { desc = 'A clean run at sunset. The buoy will start another.'; meta = 'BEST ' + fmtTime(S.reg.best); pct = 1; }
      else if (S.reg.status === 'failed') { desc = 'Time expired. Return to the golden buoy and try again.'; meta = 'RETRY'; pct = 0; }
      else { desc = 'Pass all ten floating rings before the sun goes down.'; meta = '0/10'; pct = 0; }
    } else if (id === 'chart') {
      desc = S.chartDone ? 'Every island on the chart is yours.' : 'Chart all five islands by sailing close to them.';
      meta = S.discovered.size + '/5'; pct = S.discovered.size / 5;
    } else if (id === 'bell') {
      desc = S.bellDone ? 'The Sunken Bell has rung for you.' : 'Ring the old bronze bell on the eastern shoal.';
      meta = S.bellDone ? 'DONE' : 'BELL SHOAL'; pct = S.bellDone ? 1 : 0;
    } else if (id === 'pearls') {
      desc = S.pearlsDone ? 'All eight tide pearls recovered.' : 'Dive for eight tide pearls hidden along the lanes and coves.';
      meta = S.pearls.size + '/' + world.pearls.length; pct = S.pearls.size / world.pearls.length;
    } else if (id === 'castaway') {
      if (S.castaway === 'stranded') { desc = "Find Finn, the castaway waving on Emberpeak's dock."; meta = 'EMBERPEAK'; pct = 0; }
      else if (S.castaway === 'aboard') { desc = 'Tow Finn home to the Lantern Cay dock.'; meta = 'TOW HOME'; pct = 0.5; }
      else { desc = 'Finn is home safe at Lantern Cay.'; meta = 'DONE'; pct = 1; }
    } else if (id === 'rival') {
      if (S.rival.status === 'racing') { desc = "Beat Vex's Nightjar to the Lantern Cay dock."; meta = 'RACING'; pct = 0.5; }
      else if (S.rivalDone) { desc = 'You beat the Nightjar fair and square.'; meta = 'WON'; pct = 1; }
      else if (S.rival.status === 'lost') { desc = 'The Nightjar won — challenge Vex again at Windmill Rise.'; meta = 'RETRY'; pct = 0; }
      else { desc = 'Challenge Captain Vex to a race to Lantern Cay.'; meta = 'WINDMILL'; pct = 0; }
    } else if (id === 'photos') {
      desc = S.photosDone ? 'Four postcards developed and ready for the post.' : 'Sail into four golden viewpoints and photograph their landmarks.';
      meta = S.photos.size + '/' + world.photoSpots.length; pct = S.photos.size / world.photoSpots.length;
    } else if (id === 'fires') {
      desc = S.firesDone ? 'Three watchfires blaze across the coast.' : 'Light the three watchfires: Northwatch, Harvest and Emberwatch.';
      meta = S.fires.size + '/' + world.signalFires.length; pct = S.fires.size / world.signalFires.length;
    } else if (id === 'cargo') {
      if (S.cargo.status === 'carrying') { desc = 'Row! The tide will not wait — reach Shrine of Tides with the crate.'; meta = Math.ceil(S.cargo.timeLeft) + 's'; pct = clamp(S.cargo.timeLeft / 50, 0, 1); }
      else if (S.cargo.status === 'done') { desc = 'Cargo delivered with time to spare.'; meta = 'DONE'; pct = 1; }
      else { desc = 'Take the sealed cargo crate at Lantern Cay to Shrine of Tides against the clock.'; meta = '50s'; pct = 0; }
    } else if (id === 'bottles') {
      desc = S.bottlesDone ? 'Five voices from the tide — all found and read.' : 'Find five message bottles drifting around the archipelago.';
      meta = S.bottles.size + '/' + world.bottles.length; pct = S.bottles.size / world.bottles.length;
    }
    return { desc, meta, pct: clamp(pct, 0, 1) };
  }

  function updateQuestUI() {
    const list = $('quest-list'); if (!list) return;
    let html = '';
    for (const id of QUEST_ORDER) {
      const done = isDone(id);
      const tracked = S.tracked === id;
      const info = questInfo(id);
      html += '<div class="quest' + (tracked ? ' tracked' : '') + (done ? ' done' : '') + '" data-id="' + id + '"><div class="q-mark">' + (done ? '✓' : '') + '</div><div class="q-main"><div class="q-title">' + QUEST_TITLES[id] + '</div></div><div class="q-meta">' + info.meta + '</div></div>';
    }
    list.innerHTML = html;
    const ti = QUEST_ORDER.indexOf(S.tracked), info = questInfo(S.tracked);
    if ($('tracker-name')) $('tracker-name').textContent = QUEST_TITLES[S.tracked];
    if ($('tracker-index')) $('tracker-index').textContent = 'VOYAGE ' + (ti + 1) + ' / ' + QUEST_ORDER.length;
    if ($('tracker-desc')) $('tracker-desc').textContent = info.desc;
    if ($('tracker-progress')) $('tracker-progress').textContent = info.meta;
    if ($('tracker-bar')) $('tracker-bar').style.width = Math.round(info.pct * 100) + '%';
  }

  function updateHUD(dt) {
    S.hudT += dt;
    if (S.hudT < 0.08) return;
    S.hudT = 0;
    const b = S.boat;
    const p = activePos();
    $('speed').textContent = (S.glide.active ? 0 : (S.onFoot ? 0 : Math.abs(b.speed) * 0.55)).toFixed(1);
    $('boost-fill').style.width = Math.round(b.boost * 100) + '%';
    $('landmark-count').textContent = S.landmarks.size + ' / ' + world.landmarks.length;
    $('pearl-count').textContent = S.pearls.size + ' / ' + world.pearls.length;
    $('bottle-count').textContent = S.bottles.size + ' / ' + world.bottles.length;
    $('quest-count').textContent = QUEST_ORDER.filter(isDone).length + ' / ' + QUEST_ORDER.length;
    $('npc-count').textContent = S.metNpcs.size + ' / ' + world.npcs.length;
    const target = getTarget();
    if (target) {
      const dx = target.x - p.x, dz = target.z - p.z;
      const rightComp = dz * Math.sin(p.heading) - dx * Math.cos(p.heading);
      const fwdComp = dx * Math.sin(p.heading) + dz * Math.cos(p.heading);
      $('obj-arrow').style.transform = 'rotate(' + Math.atan2(rightComp, fwdComp) + 'rad)';
      $('obj-label').textContent = target.label;
      $('obj-dist').textContent = Math.round(Math.hypot(dx, dz)) + ' m';
    } else {
      $('obj-arrow').style.transform = 'rotate(0rad)';
      $('obj-label').textContent = 'All voyages complete'; $('obj-dist').textContent = '✦';
    }
    const rh = $('race-hud'), rt = $('race-title');
    if (S.reg.status === 'running') {
      rh.classList.remove('hidden');
      if (rt) rt.textContent = 'SUNSET REGATTA';
      $('race-ring').textContent = 'RING ' + Math.min(S.reg.index + 1, 10) + ' / 10';
      $('race-time').textContent = fmtTime(S.reg.timeLeft);
    } else if (S.cargo.status === 'carrying') {
      rh.classList.remove('hidden');
      if (rt) rt.textContent = 'CARGO RUN';
      $('race-ring').textContent = 'TO SHRINE OF TIDES';
      $('race-time').textContent = fmtTime(S.cargo.timeLeft);
    } else rh.classList.add('hidden');
    const glideHud = $('glide-hud');
    if (glideHud) {
      glideHud.classList.toggle('hidden', !S.glide.active);
      if (S.glide.active) {
        $('glide-speed').textContent = S.glide.speed.toFixed(1) + ' m/s';
        $('glide-alt').textContent = Math.round(Math.max(0, S.glide.y)) + ' m';
        $('glide-thermal').classList.toggle('on', !!S.glide.thermal);
      }
    }
    $('helm').classList.toggle('hidden', !!S.dialogue || S.onFoot || S.glide.active);
    if (S.dialogue) $('prompt').classList.add('hidden');
    else if (S.interaction) { $('prompt').classList.remove('hidden'); $('prompt-text').textContent = S.interaction.text; }
    else $('prompt').classList.add('hidden');
    updateQuestUI();
    TIDE.Map.drawMinimap($('minimap'), makeMapState());
    if (TIDE.Map.drawCompass) TIDE.Map.drawCompass($('compass-strip'), makeMapState());
  }

  function makeMapState() {
    const p = activePos();
    return {
      world,
      player: { x: p.x, z: p.z, heading: p.heading },
      discovered: S.discovered, lit: S.lit,
      regatta: { active: S.reg.status === 'running', index: S.reg.index },
      target: getTarget(),
      landmarks: S.landmarks, pearls: S.pearls, photos: S.photos, metNpcs: S.metNpcs,
      bottles: S.bottles, fires: S.fires,
      festival: S.festival,
      questsDone: QUEST_ORDER.filter(isDone).length,
    };
  }
  function openMap() {
    if (S.mode === 'map') return;
    mapReturnMode = S.mode;
    S.mode = 'map';
    $('hud').classList.add('hidden');
    $('map-screen').classList.remove('hidden');
    const c = $('map-canvas'); c.width = window.innerWidth; c.height = window.innerHeight;
    TIDE.Map.drawFullMap(c, Object.assign(makeMapState(), { width: window.innerWidth, height: window.innerHeight }));
  }
  function closeMap() {
    $('map-screen').classList.add('hidden');
    if (mapReturnMode === 'start') { S.mode = 'start'; $('start-screen').classList.remove('hidden'); $('hud').classList.add('hidden'); }
    else { $('hud').classList.remove('hidden'); S.mode = 'playing'; }
    lastTs = performance.now();
  }

  function toggleHud() { hudOn = !hudOn; $('hud').classList.toggle('hud-off', !hudOn); }
  function toggleControls() { $('start-screen').classList.toggle('controls-open'); }

  // ---------- states and controls ----------
  function startGame() {
    if (S.mode !== 'start') return;
    const sc = startCamera(S.time);
    S.cam.pos = sc.pos.slice(); S.cam.target = sc.target.slice(); S.cam.init = true;
    S.mode = 'playing';
    $('start-screen').classList.add('hidden');
    $('start-screen').classList.remove('controls-open');
    $('hud').classList.remove('hidden');
    $('hud').classList.add('fade-in');
    audio.start();
    showToast('Twelve voyages await — follow the golden pillar to the Lantern Cay dock.', true);
    updateHints();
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
    S = createState(); fxRng = new TIDE.RNG(424242); hudOn = true; mapReturnMode = 'playing';
    $('pause-screen').classList.add('hidden'); $('map-screen').classList.add('hidden'); $('start-screen').classList.add('hidden');
    $('start-screen').classList.remove('controls-open');
    $('hud').classList.remove('hidden', 'hud-off');
    $('quest-banner').classList.add('hidden'); $('race-hud').classList.add('hidden');
    $('dialogue-box').classList.add('hidden'); $('helm').classList.remove('hidden'); $('hints').classList.remove('hidden');
    $('photo-flash').classList.remove('go');
    $('glide-hud').classList.add('hidden');
    $('toast-host').innerHTML = '';
    S.mode = 'playing'; audio.start(); snapCamera(); updateHints(); updateQuestUI();
  }

  function onKeyDown(e) {
    if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) { if (S.mode === 'playing' && !S.dialogue) keys.add(e.code); return; }
    if (S.dialogue) {
      if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') advanceDialogue();
      else if (e.code === 'Escape') closeDialogue();
      return;
    }
    if (S.mode === 'start') {
      if (e.code === 'Enter' || e.code === 'Space') startGame();
      if (e.code === 'KeyC') toggleControls();
      if (e.code === 'KeyM') openMap();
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
      if (e.code === 'KeyH') { toggleHud(); return; }
      if (e.code === 'KeyTab') { cycleTracked(); return; }
      if (e.code === 'Tab') { cycleTracked(); return; }
      if (e.code === 'KeyE') { doInteract(); return; }
      if (e.code === 'KeyF') {
        if (S.onFoot) boardBoat(); else if (!S.glide.active) stepAshore();
        return;
      }
      if (e.code === 'KeyG') {
        if (S.onFoot) { if (S.walk.water || S.glide.landed) boardBoat(); else tryLaunchGlide(); }
        else if (!S.glide.active) tryLaunchGlide();
        return;
      }
      keys.add(e.code);
    }
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function setupInput() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => { keys.clear(); });
    $('start-btn').addEventListener('click', startGame);
    $('start-chart-btn').addEventListener('click', openMap);
    $('start-controls-btn').addEventListener('click', toggleControls);
    $('resume-btn').addEventListener('click', resumeGame);
    $('restart-btn').addEventListener('click', resetGame);
    canvas.addEventListener('pointerdown', (e) => { if (S.mode !== 'playing' || S.dialogue) return; canvas.setPointerCapture(e.pointerId); canvas._drag = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointermove', (e) => {
      if (!canvas._drag || S.mode !== 'playing') return;
      const dx = e.clientX - canvas._drag.x, dy = e.clientY - canvas._drag.y;
      canvas._drag = { x: e.clientX, y: e.clientY };
      S.cam.orbit -= dx * 0.0045;
      S.cam.pitch = clamp(S.cam.pitch + dy * 0.0035, -0.25, 0.72);
    });
    canvas.addEventListener('pointerup', () => { canvas._drag = null; });
    canvas.addEventListener('pointercancel', () => { canvas._drag = null; });
    canvas.addEventListener('wheel', (e) => { if (S.mode !== 'playing' || S.dialogue) return; e.preventDefault(); S.cam.zoom = clamp(S.cam.zoom * Math.exp(e.deltaY * 0.0009), 0.62, 2.8); }, { passive: false });
    window.addEventListener('resize', () => {
      if (!renderer) return;
      renderer.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 1.5));
      if (S && S.mode === 'map') { const c = $('map-canvas'); c.width = window.innerWidth; c.height = window.innerHeight; TIDE.Map.drawFullMap(c, Object.assign(makeMapState(), { width: window.innerWidth, height: window.innerHeight })); }
    });
  }

  // ---------- main loop ----------
  function update(dt) {
    S.time += dt;
    S.waveT = Math.max(0, S.waveT - dt);
    S.dusk += ((S.lhDone ? 0.7 : 0) - S.dusk) * Math.min(1, dt * 0.7);
    S.festival = S.lhDone;
    for (let i = 0; i < S.lighthouseAngles.length; i++) S.lighthouseAngles[i] += dt * (0.30 + i * 0.04);
    updateFx(dt);
    if (S.dialogue) {
      updateCamera(dt);
      S.interaction = null;
      updateHUD(dt);
      return;
    }
    if (S.glide.active) {
      updateGlide(dt);
      updateCamera(dt);
      S.interaction = null;
      updateHUD(dt);
      return;
    }
    if (S.onFoot) {
      updateWalker(dt);
      updateCamera(dt);
      S.interaction = findInteraction();
      updateHUD(dt);
      return;
    }
    updateBoat(dt);
    for (const npc of world.npcs) {
      if (!S.npcHidden.has(npc.id) && Math.hypot(S.boat.x - npc.x, S.boat.z - npc.z) < 11) { S.waveT = Math.max(S.waveT, 0.55); break; }
    }
    updateRegatta(dt);
    updateRival(dt);
    updateCastaway();
    updateCargo(dt);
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
      time: +S.time.toFixed(1),
      cam: { pos: S.cam.pos.map((v) => +v.toFixed(1)), target: S.cam.target.map((v) => +v.toFixed(1)), zoom: S.cam.zoom, orbit: S.cam.orbit, pitch: S.cam.pitch },
      boat: { x: +S.boat.x.toFixed(2), z: +S.boat.z.toFixed(2), heading: +S.boat.heading.toFixed(3), speed: +S.boat.speed.toFixed(2), boost: +S.boat.boost.toFixed(2) },
      tracked: S.tracked,
      target: t ? { x: +t.x.toFixed(1), z: +t.z.toFixed(1), label: t.label } : null,
      letter: S.letter, lit: [...S.lit], lhDone: S.lhDone,
      reg: { status: S.reg.status, index: S.reg.index, timeLeft: +S.reg.timeLeft.toFixed(2), best: S.reg.best, done: S.reg.done },
      discovered: [...S.discovered], chartDone: S.chartDone,
      landmarks: [...S.landmarks], pearls: [...S.pearls], photos: [...S.photos], metNpcs: [...S.metNpcs],
      bottles: [...S.bottles], fires: [...S.fires], firesDone: S.firesDone,
      cargo: { status: S.cargo.status, timeLeft: +S.cargo.timeLeft.toFixed(1) }, bottlesDone: S.bottlesDone,
      bellDone: S.bellDone, pearlsDone: S.pearlsDone, castaway: S.castaway,
      rival: { status: S.rival.status, traveled: +S.rival.traveled.toFixed(1), done: S.rivalDone },
      rivalDone: S.rivalDone, photosDone: S.photosDone,
      hudOn, dusk: +S.dusk.toFixed(2),
      onFoot: S.onFoot,
      walk: { x: +S.walk.x.toFixed(1), z: +S.walk.z.toFixed(1), y: +S.walk.y.toFixed(2), heading: +S.walk.heading.toFixed(3), islandId: S.walk.islandId, harborId: S.walk.harborId, water: S.walk.water },
      glide: { active: S.glide.active, x: +S.glide.x.toFixed(1), z: +S.glide.z.toFixed(1), y: +S.glide.y.toFixed(1), heading: +S.glide.heading.toFixed(3), speed: +S.glide.speed.toFixed(1), thermal: S.glide.thermal, landed: S.glide.landed, siteId: S.glide.siteId },
      festival: S.festival, whaleSeen: S.whaleSeen, whale: { x: +S.whale.x.toFixed(1), z: +S.whale.z.toFixed(1), y: +S.whale.y.toFixed(1), breach: +S.whale.breach.toFixed(2) },
      dialogue: S.dialogue ? { npcId: S.dialogue.npcId, index: S.dialogue.index, lines: S.dialogue.lines.length } : null,
      prompt: S.interaction ? S.interaction.text : null,
      questsDone: QUEST_ORDER.filter(isDone),
    };
  }

  function setupNpcLabels() {
    const host = $('world-labels'); if (!host) return;
    host.innerHTML = '';
    npcLabels = world.npcs.map((npc) => {
      const el = document.createElement('div');
      el.className = 'world-label';
      const b = document.createElement('b'); b.textContent = npc.name;
      const s = document.createElement('small'); s.textContent = npc.role;
      el.appendChild(b); el.appendChild(s);
      host.appendChild(el);
      return { npc, el };
    });
  }

  function boot() {
    canvas = $('glcanvas');
    renderer = TIDE.createRenderer(canvas);
    if (!renderer) { $('start-screen').classList.add('hidden'); $('error-box').classList.remove('hidden'); return; }
    window.addEventListener('tide-error', (e) => console.error(e.detail || 'tide error'));
    world = TIDE.buildWorld(renderer.gl);
    S = createState();
    audio = new TIDE.AudioEngine();
    setupNpcLabels();
    renderer.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 1.5));
    setupInput();
    updateQuestUI();
    started = true; lastTs = performance.now(); requestAnimationFrame(frame);

    // A small documented debug hatch for local play-testing and screenshot capture.
    window.__tide = {
      get snapshot() { return snapshot(); },
      world,
      start: startGame, reset: resetGame, pause: pauseGame, resume: resumeGame,
      openMap, closeMap, interact: doInteract, cycleTracked, toggleHud, toggleControls,
      stepAshore, boardBoat, launchGlide: tryLaunchGlide, whaleAt,
      teleport(x, z, heading) { S.boat.x = x; S.boat.z = z; if (heading !== undefined) S.boat.heading = heading; S.boat.speed = 0; snapCamera(); S.interaction = findInteraction(); },
      setCamera(o) { if (o.orbit !== undefined) S.cam.orbit = o.orbit; if (o.pitch !== undefined) S.cam.pitch = o.pitch; if (o.zoom !== undefined) S.cam.zoom = o.zoom; if (o.aim !== undefined) S.cam.aim = o.aim; snapCamera(); },
      setRender(o) { if (o.bloom !== undefined) renderOpts.bloom = o.bloom; if (o.exposure !== undefined) renderOpts.exposure = o.exposure; if (o.shadows !== undefined) renderOpts.shadows = o.shadows; if (o.water !== undefined) renderOpts.water = o.water; if (o.pillar !== undefined) renderOpts.pillar = o.pillar; },
      setDusk(v) { S.dusk = v; }, setTime(v) { S.time = v; },
      press(code) { keys.add(code); }, release(code) { keys.delete(code); }, clearKeys() { keys.clear(); },
      ambientPositions() { return world.ambientBoats.map((ab, i) => { const p = laneSample(world.lanes[ab.lane], ab.phase + ab.dir * S.time * ab.speed); return { i, x: +p.x.toFixed(1), z: +p.z.toFixed(1) }; }); },
      win(s) { S.reg.status = 'running'; S.reg.index = s === undefined ? S.reg.index : s; },
      debug() { return { renderer: renderer.info(), calls: { opaque: buildScene(S.time).opaque.length, glow: buildScene(S.time).glow.length } }; },
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
