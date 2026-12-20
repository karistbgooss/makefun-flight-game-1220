'use strict';
/*
 * DAWN CANYON RUN — an original flight game.
 * Chase-view prop plane through a dawn canyon: fly 8 glowing rings,
 * then land on the valley runway before the timer runs out.
 * Pure static files, zero network requests, all art drawn in code.
 * Deterministic seeded terrain so screenshots are reproducible.
 * Screenshot modes: ?shot=title | ring | low | approach
 */
(function () {
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var overlay = document.getElementById('overlay');
  var W = 1280, H = 720;
  var HORIZON = Math.round(H * 0.42);
  var FOCAL = H * 0.9;
  var TAU = Math.PI * 2;

  // ---------- deterministic RNG ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rng = mulberry32(1337);
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function shade(hex1, hex2, t) {
    var a = parseInt(hex1.slice(1), 16), b = parseInt(hex2.slice(1), 16);
    var r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
    var g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
    var bl = Math.round(lerp(a & 255, b & 255, t));
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  // ---------- world ----------
  function curve(z) {
    return 120 * Math.sin(z * 0.0009) + 60 * Math.sin(z * 0.0021 + 1.7) + 25 * Math.sin(z * 0.004 + 0.5);
  }
  function groundY(z) { return 20 + 14 * Math.sin(z * 0.0013 + 2.0) + 8 * Math.sin(z * 0.0031); }
  function halfW(z) { return 150 + 50 * Math.sin(z * 0.0011 + 0.8) + 30 * Math.sin(z * 0.0027 + 3.1); }
  function wallH(z, side) { return 180 + 90 * Math.sin(z * 0.0015 + side * 2.2) + 40 * Math.sin(z * 0.0037 + side); }
  function riverOff(z) {
    // river winds; it swings clear of the runway valley so the strip stays visible
    return 40 * Math.sin(z * 0.0016 + 1.2) + 62 * Math.exp(-Math.pow((z - 5500) / 260, 2));
  }

  var TREES = [], HOUSES = [], CLOUDS = [], RINGS = [];
  (function genWorld() {
    var i, z, x;
    for (i = 0; i < 220; i++) {
      z = 120 + i * 27 + rng() * 20;
      x = curve(z) + (rng() * 2 - 1) * (halfW(z) - 28);
      if (Math.abs(x - curve(z)) < 50) x = curve(z) + (x >= curve(z) ? 1 : -1) * (52 + rng() * 26); // keep the flight corridor clear
      if (Math.abs(x - (curve(z) + riverOff(z))) < 22) x += 30; // keep trees out of the river
      if (Math.abs(x - curve(z)) < 50) x = curve(z) - (x >= curve(z) ? 1 : -1) * (52 + rng() * 26); // re-check corridor after the river nudge
      TREES.push({ z: z, x: x, s: 10 + rng() * 15 });
    }
    TREES.sort(function (a, b) { return a.z - b.z; });
    for (i = 0; i < 14; i++) {
      z = 2600 + i * 34 + rng() * 22;
      HOUSES.push({ z: z, x: curve(z) + 62 + rng() * 72, w: 18 + rng() * 9, h: 12 + rng() * 7 });
    }
    for (i = 0; i < 12; i++) {
      CLOUDS.push({ x: -700 + rng() * 1400, y: 250 + rng() * 130, z: 900 + rng() * 2200, s: 46 + rng() * 80, v: 2 + rng() * 4 });
    }
    for (i = 0; i < 8; i++) {
      z = 700 + i * 550;
      RINGS.push({ z: z, x: curve(z), y: groundY(z) + 92 + 24 * Math.sin(i * 1.3), r: 26, passed: false });
    }
  })();
  var RUNWAY = { z0: 5200, z1: 5800, w: 44 };

  // ---------- state ----------
  var S;
  function reset(shot) {
    S = {
      mode: 'title', time: 0, score: 0,
      planeZ: 5180, planeX: curve(5180), alt: 0, speed: 0, throttle: 0,
      pitch: 0, bank: 0, heading: 0,
      ringsPassed: 0, timer: 120, shake: 0,
      msg: '', msgT: 0, msgColor: '#ffe9a8',
      camX: curve(5180), camY: 30, camZ: 5135,
      landed: false, landBonus: 0, softBonus: 0,
      muted: false, mouseX: 0, mouseT: -99
    };
    for (var i = 0; i < RINGS.length; i++) RINGS[i].passed = false;
    if (shot === 'ring') {
      S.mode = 'playing'; S.planeZ = RINGS[2].z - 130; S.planeX = curve(S.planeZ);
      S.alt = 100; S.speed = 95; S.throttle = 62; S.ringsPassed = 2; S.timer = 95; S.score = 200;
      RINGS[0].passed = true; RINGS[1].passed = true;
    } else if (shot === 'low') {
      S.mode = 'playing'; S.planeZ = 2700; S.planeX = curve(2700);
      S.alt = 28; S.speed = 110; S.throttle = 78; S.ringsPassed = 4; S.timer = 70; S.score = 400;
      for (var j = 0; j < 4; j++) RINGS[j].passed = true;
    } else if (shot === 'approach') {
      S.mode = 'playing'; S.planeZ = 5000; S.planeX = curve(5000);
      S.alt = 45; S.speed = 85; S.throttle = 48; S.ringsPassed = 8; S.timer = 45; S.score = 800;
      for (var k = 0; k < 8; k++) RINGS[k].passed = true;
    } else {
      S.mode = 'title'; S.planeZ = 5300; S.planeX = curve(5300); S.alt = 0; S.speed = 0; S.throttle = 0;
    }
    S.camZ = S.planeZ - 45; S.camX = S.planeX; S.camY = groundY(S.planeZ) + S.alt + 14;
    if (shot === 'title') { S.camZ = S.planeZ - 90; S.camY = groundY(S.planeZ) + 42; }
    if (shot) S.time = 1.5; // frozen deterministic frame for screenshots
    showScreen();
  }
  function say(text, color, dur) {
    S.msg = text; S.msgColor = color || '#ffe9a8'; S.msgT = dur || 2.2;
  }

  // ---------- audio (synth only, guarded; starts on first gesture) ----------
  var AU = { ctx: null, master: null, eng: null, engGain: null, wind: null, windGain: null };
  function audioInit() {
    if (AU.ctx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      AU.ctx = new AC();
      AU.master = AU.ctx.createGain(); AU.master.gain.value = 0.5; AU.master.connect(AU.ctx.destination);
      AU.eng = AU.ctx.createOscillator(); AU.eng.type = 'sawtooth'; AU.eng.frequency.value = 70;
      var lp = AU.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
      AU.engGain = AU.ctx.createGain(); AU.engGain.gain.value = 0;
      AU.eng.connect(lp); lp.connect(AU.engGain); AU.engGain.connect(AU.master); AU.eng.start();
      var len = AU.ctx.sampleRate * 2, buf = AU.ctx.createBuffer(1, len, AU.ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      AU.wind = AU.ctx.createBufferSource(); AU.wind.buffer = buf; AU.wind.loop = true;
      var bp = AU.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
      AU.windGain = AU.ctx.createGain(); AU.windGain.gain.value = 0;
      AU.wind.connect(bp); bp.connect(AU.windGain); AU.windGain.connect(AU.master); AU.wind.start();
    } catch (e) { AU.ctx = null; }
  }
  function audioUpdate() {
    if (!AU.ctx || S.muted) return;
    var t = AU.ctx.currentTime;
    AU.eng.frequency.setTargetAtTime(55 + S.throttle * 0.9, t, 0.1);
    AU.engGain.gain.setTargetAtTime(S.mode === 'playing' ? 0.045 : 0.0, t, 0.2);
    AU.windGain.gain.setTargetAtTime(S.mode === 'playing' ? clamp(S.speed / 150, 0, 1) * 0.11 : 0, t, 0.2);
  }
  function tone(freq, dur, vol, when) {
    if (!AU.ctx || S.muted) return;
    try {
      var o = AU.ctx.createOscillator(), g = AU.ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      var t0 = AU.ctx.currentTime + (when || 0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol || 0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(AU.master); o.start(t0); o.stop(t0 + dur + 0.05);
    } catch (e) {}
  }
  function chime() { tone(880, 0.35, 0.2); tone(1318, 0.5, 0.16, 0.09); }
  function fanfare() { var n = [523, 659, 784, 1046]; for (var i = 0; i < 4; i++) tone(n[i], 0.4, 0.18, i * 0.12); }

  // ---------- input ----------
  var keys = {};
  window.addEventListener('keydown', function (e) {
    audioInit();
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    keys[k] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) e.preventDefault();
    if (k === 'enter') {
      if (S.mode === 'title' || S.mode === 'complete' || S.mode === 'crashed' || S.mode === 'timeup') startFlying();
    } else if (k === 'p' || k === 'P') {
      if (S.mode === 'playing') { S.mode = 'paused'; showScreen(); }
      else if (S.mode === 'paused') { S.mode = 'playing'; showScreen(); }
    } else if (k === 'r' || k === 'R') {
      if (S.mode !== 'title') startFlying();
    } else if (k === 'm' || k === 'M') {
      S.muted = !S.muted;
      if (AU.ctx) { if (S.muted) AU.ctx.suspend(); else AU.ctx.resume(); }
      say(S.muted ? 'SOUND OFF' : 'SOUND ON', '#fff', 1.2);
    }
  });
  window.addEventListener('keyup', function (e) {
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    keys[k] = false;
  });
  window.addEventListener('mousemove', function (e) {
    var r = canvas.getBoundingClientRect();
    S.mouseX = (e.clientX - r.left) / r.width - 0.5;
    S.mouseT = S.time;
  });
  overlay.addEventListener('click', function (e) {
    audioInit();
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.action === 'fly') startFlying();
  });
  function startFlying() {
    var keepScore = S.mode === 'complete' || S.mode === 'crashed' || S.mode === 'timeup';
    var shot = SHOT;
    reset(shot);
    S.mode = 'playing';
    S.planeZ = 60; S.planeX = curve(60); S.alt = 110; S.speed = 70; S.throttle = 60;
    S.timer = 120; S.score = 0; S.ringsPassed = 0;
    if (keepScore) { S.score = 0; }
    S.camZ = S.planeZ - 45; S.camX = S.planeX; S.camY = groundY(S.planeZ) + S.alt + 14;
    showScreen();
    say('FLY THROUGH THE RINGS — THEN LAND!', '#8affc1', 2.5);
  }

  // ---------- screens ----------
  function showScreen() {
    var html = '';
    if (S.mode === 'title') {
      html = '<div class="panel"><h1>DAWN CANYON RUN</h1>' +
        '<p class="sub">Fly the canyon at dawn. Thread 8 glowing rings, then land on the valley runway before the timer runs out.</p>' +
        '<div class="keys"><b>Arrow keys / WASD</b> — pitch &amp; bank &nbsp;·&nbsp; <b>Shift / Ctrl</b> — throttle<br>' +
        '<b>Space</b> — airbrake &nbsp;·&nbsp; <b>Mouse</b> — nudge &nbsp;·&nbsp; <b>P</b> — pause &nbsp;·&nbsp; <b>R</b> — restart &nbsp;·&nbsp; <b>M</b> — sound</div>' +
        '<br><button data-action="fly">FLY &nbsp;▶</button>' +
        '<p class="small">or press Enter · an original game · no downloads, no network</p></div>';
    } else if (S.mode === 'paused') {
      html = '<div class="panel"><h2>PAUSED</h2><p>Take a breath, pilot. The canyon waits.</p>' +
        '<button data-action="fly">RESUME</button><p class="small">P to resume · R to restart</p></div>';
    } else if (S.mode === 'complete') {
      var tb = Math.round(S.timer) * 5;
      html = '<div class="panel"><h2>MISSION COMPLETE</h2>' +
        '<p class="score-line">Rings: <b>' + S.ringsPassed + '/8 × 100 = ' + (S.ringsPassed * 100) + '</b></p>' +
        '<p class="score-line">Time bonus: <b>+' + tb + '</b> &nbsp;·&nbsp; Landing: <b>+' + (S.landBonus + S.softBonus) + '</b></p>' +
        '<p class="score-line">FINAL SCORE: <b>' + S.score + '</b></p>' +
        '<button data-action="fly">FLY AGAIN</button><p class="small">or press Enter</p></div>';
    } else if (S.mode === 'crashed') {
      html = '<div class="panel"><h2>TOO LOW!</h2><p>You clipped the terrain. The plane is fine — dawn pilots always get another run.</p>' +
        '<p class="score-line">Score: <b>' + S.score + '</b></p>' +
        '<button data-action="fly">TRY AGAIN</button><p class="small">or press Enter</p></div>';
    } else if (S.mode === 'timeup') {
      html = '<div class="panel"><h2>TIME UP</h2><p>The sun is fully up and the runway is still ahead. Fly faster next time!</p>' +
        '<p class="score-line">Rings: <b>' + S.ringsPassed + '/8</b> &nbsp;·&nbsp; Score: <b>' + S.score + '</b></p>' +
        '<button data-action="fly">TRY AGAIN</button><p class="small">or press Enter</p></div>';
    }
    overlay.innerHTML = html;
    overlay.classList.toggle('on', !!html);
  }

  // ---------- projection ----------
  function project(x, y, z) {
    var dz = z - S.camZ;
    if (dz < 8) return null;
    var s = FOCAL / dz;
    return { x: W / 2 + (x - S.camX) * s, y: HORIZON + (S.camY - y) * s, s: s };
  }

  // ---------- physics ----------
  function step(dt) {
    if (S.mode !== 'playing') return;
    var prevZ = S.planeZ;
    // throttle
    if (keys['Shift']) S.throttle = clamp(S.throttle + 34 * dt, 0, 100);
    if (keys['Control']) S.throttle = clamp(S.throttle - 34 * dt, 0, 100);
    var targetSpeed = 40 + S.throttle * 1.1;
    if (keys[' ']) targetSpeed = 35;
    S.speed += clamp(targetSpeed - S.speed, -26 * dt, 10 * dt);
    // pitch
    var pitchIn = 0;
    if (keys['ArrowUp'] || keys['w']) pitchIn = 1;
    if (keys['ArrowDown'] || keys['s']) pitchIn = -1;
    S.pitch = lerp(S.pitch, pitchIn * 12, clamp(3 * dt, 0, 1));
    // bank
    var bankIn = 0;
    if (keys['ArrowLeft'] || keys['a']) bankIn = -1;
    if (keys['ArrowRight'] || keys['d']) bankIn = 1;
    if (!bankIn && S.time - S.mouseT < 1.2) bankIn = clamp(S.mouseX * 1.6, -1, 1) * 0.45;
    var targetBank = bankIn * 34;
    S.bank = lerp(S.bank, targetBank, clamp(4 * dt, 0, 1));
    if (!bankIn) S.bank = lerp(S.bank, 0, clamp(2.2 * dt, 0, 1));
    // heading + motion
    S.heading += S.bank * 0.34 * dt * (S.speed / 100);
    if (S.heading > 180) S.heading -= 360;
    if (S.heading < -180) S.heading += 360;
    var hRad = S.heading * Math.PI / 180;
    var fwd = S.speed * 1.5;
    S.planeZ += Math.cos(hRad) * fwd * dt;
    S.planeX += Math.sin(hRad) * fwd * dt;
    var vs = Math.sin(S.pitch * Math.PI / 180) * fwd;
    S.alt += vs * dt;
    // canyon walls push back gently
    var cx = curve(S.planeZ), hw = halfW(S.planeZ);
    if (Math.abs(S.planeX - cx) > hw - 10) {
      S.planeX = cx + Math.sign(S.planeX - cx) * (hw - 10);
      S.heading *= 0.5; S.speed = Math.max(45, S.speed - 12 * dt * 60 * 0.016);
      S.shake = Math.max(S.shake, 5);
      if (S.msgT <= 0) say('CANYON WALL — EASE OFF!', '#ffb347', 1.4);
    }
    S.alt = clamp(S.alt, 0, 380);
    // timer
    S.timer -= dt;
    if (S.timer <= 0) {
      S.timer = 0; S.mode = 'timeup'; showScreen(); return;
    }
    // rings
    for (var i = 0; i < RINGS.length; i++) {
      var rg = RINGS[i];
      if (!rg.passed && prevZ < rg.z && S.planeZ >= rg.z) {
        var dx = Math.abs(S.planeX - rg.x);
        var dy = Math.abs((groundY(rg.z) + S.alt) - rg.y);
        if (dx < 34 && dy < 42) {
          rg.passed = true; S.ringsPassed++; S.score += 100;
          chime(); say('RING ' + S.ringsPassed + '/8  +100', '#8affc1', 1.6);
        } else {
          S.timer = Math.max(0, S.timer - 10);
          S.shake = Math.max(S.shake, 7);
          say('MISSED RING — 10 SECONDS', '#ff8a7a', 1.8);
        }
      }
    }
    // ground / landing
    var onRunway = S.planeZ >= RUNWAY.z0 && S.planeZ <= RUNWAY.z1;
    if (S.alt <= 3) {
      if (onRunway && Math.abs(S.planeX - curve(S.planeZ)) < 22 && S.speed < 105) {
        // landed!
        var centre = Math.abs(S.planeX - curve(S.planeZ));
        S.landBonus = centre <= 12 ? 100 : centre <= 25 ? 50 : 0;
        S.softBonus = Math.abs(vs) < 4 ? 50 : 0;
        var timeBonus = Math.round(S.timer) * 5;
        S.score += timeBonus + S.landBonus + S.softBonus;
        S.mode = 'complete'; S.landed = true; S.speed = 0;
        fanfare(); showScreen();
      } else if (S.planeZ > RUNWAY.z1 + 60) {
        // overshot the runway into the fields
        S.mode = 'crashed'; showScreen();
      } else {
        S.mode = 'crashed'; showScreen();
      }
    }
    // camera follows
    S.camZ = S.planeZ - 45;
    S.camX = lerp(S.camX, S.planeX * 0.85 + cx * 0.15, clamp(5 * dt, 0, 1));
    S.camY = lerp(S.camY, groundY(S.planeZ) + S.alt + 14, clamp(5 * dt, 0, 1));
    if (S.shake > 0) S.shake = Math.max(0, S.shake - 22 * dt);
    if (S.msgT > 0) S.msgT -= dt;
    audioUpdate();
  }

  // ---------- drawing ----------
  function ridgePath(layer, heading) {
    var baseY = HORIZON - (4 + layer * 16);
    var amp = 26 + layer * 22;
    var off = -heading * (8 + layer * 18);
    ctx.beginPath();
    ctx.moveTo(-60, HORIZON + 40);
    for (var x = -60; x <= W + 60; x += 36) {
      var y = baseY - amp * (0.55 + 0.45 * Math.sin(x * 0.011 + layer * 7.3) * Math.sin(x * 0.004 + layer * 2.1 + 1.2));
      ctx.lineTo(x + off, y);
    }
    ctx.lineTo(W + 60, HORIZON + 40);
    ctx.closePath();
  }
  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, HORIZON + 60);
    g.addColorStop(0, '#1c2a5e'); g.addColorStop(0.35, '#6a4a8a');
    g.addColorStop(0.62, '#e07a5f'); g.addColorStop(0.8, '#ffb347');
    g.addColorStop(1, '#ffd9a0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, HORIZON + 60);
    // sun
    var sx = W * 0.70 - S.heading * 1.5, sy = HORIZON - 108;
    var sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, 130);
    sg.addColorStop(0, 'rgba(255,244,196,0.95)');
    sg.addColorStop(0.25, 'rgba(255,190,90,0.75)');
    sg.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 130, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, TAU); ctx.fill();
    // clouds
    for (var i = 0; i < CLOUDS.length; i++) {
      var c = CLOUDS[i];
      var cxp = ((c.x - S.heading * 6 + S.time * c.v) % 1600 + 1600) % 1600 - 160;
      var cyp = c.y * 0.55 + 40;
      ctx.fillStyle = 'rgba(255,235,225,0.75)';
      ctx.beginPath();
      ctx.ellipse(cxp, cyp, c.s, c.s * 0.32, 0, 0, TAU); ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cxp + c.s * 0.5, cyp + 6, c.s * 0.6, c.s * 0.26, 0, 0, TAU); ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cxp - c.s * 0.5, cyp + 8, c.s * 0.55, c.s * 0.24, 0, 0, TAU); ctx.fill();
    }
    // ridges, far to near
    var cols = ['#463a6b', '#5a4066', '#6d4a58'];
    for (var L = 0; L < 3; L++) { ctx.fillStyle = cols[L]; ridgePath(L, S.heading); ctx.fill(); }
  }
  function quad(p1, p2, p3, p4, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
    ctx.closePath(); ctx.fill();
  }
  function drawTerrain() {
    // Continuous strips (no per-segment seams): sample the canyon far to near,
    // build one path per surface, fill with a screen-space dawn gradient.
    var zFar = S.camZ + 1500, zNear = S.camZ + 25, step = 40;
    var gl = [], gr = [], wl = [], wr = [], rl = [], rr = [];
    var z;
    for (z = zFar; z >= zNear; z -= step) {
      var c = curve(z), g = groundY(z), w = halfW(z);
      var pl = project(c - w, g, z), pr = project(c + w, g, z);
      if (pl) gl.push(pl); if (pr) gr.push(pr);
      var tl = project(c - w, g + wallH(z, 0), z), tr = project(c + w, g + wallH(z, 1), z);
      if (tl) wl.push(tl); if (tr) wr.push(tr);
      var rc = c + riverOff(z);
      var rlp = project(rc - 13, g + 0.5, z), rrp = project(rc + 13, g + 0.5, z);
      if (rlp) rl.push(rlp); if (rrp) rr.push(rrp);
    }
    function strip(ptsA, ptsB, fill) {
      if (ptsA.length < 2 || ptsB.length < 2) return;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(ptsA[0].x, ptsA[0].y);
      for (var i = 1; i < ptsA.length; i++) ctx.lineTo(ptsA[i].x, ptsA[i].y);
      for (var j = ptsB.length - 1; j >= 0; j--) ctx.lineTo(ptsB[j].x, ptsB[j].y);
      ctx.closePath(); ctx.fill();
    }
    // ground
    var gg = ctx.createLinearGradient(0, HORIZON, 0, H);
    gg.addColorStop(0, '#4a3a5e'); gg.addColorStop(1, '#7d8a55');
    strip(gl, gr, gg);
    // river
    var rg2 = ctx.createLinearGradient(0, HORIZON, 0, H);
    rg2.addColorStop(0, '#5a7a9a'); rg2.addColorStop(1, '#8fc3e8');
    strip(rl, rr, rg2);
    // canyon walls (dawn-lit tops, shadowed bases)
    var lg = ctx.createLinearGradient(0, HORIZON - 160, 0, H);
    lg.addColorStop(0, '#9a7a5e'); lg.addColorStop(1, '#3a2c42');
    strip(wl, gl, lg);
    var rg3 = ctx.createLinearGradient(0, HORIZON - 160, 0, H);
    rg3.addColorStop(0, '#7a5a48'); rg3.addColorStop(1, '#2e2438');
    strip(gr, wr, rg3);
    // rock strata: faint horizontal bands across both walls
    ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 2;
    for (var f = 0.3; f < 0.95; f += 0.28) {
      for (var side = 0; side < 2; side++) {
        ctx.beginPath();
        var started = false;
        for (var sz = zFar; sz >= zNear; sz -= step) {
          var sc2 = curve(sz), sg = groundY(sz), sw = halfW(sz);
          var sp = project(sc2 + (side === 0 ? -sw : sw), sg + wallH(sz, side) * f, sz);
          if (!sp) continue;
          if (!started) { ctx.moveTo(sp.x, sp.y); started = true; }
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.stroke();
      }
    }
    // runway (on the ground, drawn after terrain)
    if (S.camZ < RUNWAY.z1 + 200 && S.camZ + 1500 > RUNWAY.z0) {
      for (var rz = RUNWAY.z1; rz > RUNWAY.z0; rz -= 40) {
        var rz2 = rz - 40;
        var cc1 = curve(rz), cc2 = curve(rz2), gg2 = groundY(rz);
        var p1 = project(cc1 - RUNWAY.w / 2, gg2 + 0.8, rz), p2 = project(cc1 + RUNWAY.w / 2, gg2 + 0.8, rz);
        var p3 = project(cc2 + RUNWAY.w / 2, groundY(rz2) + 0.8, rz2), p4 = project(cc2 - RUNWAY.w / 2, groundY(rz2) + 0.8, rz2);
        if (!p1 || !p2 || !p3 || !p4) continue;
        quad(p1, p2, p3, p4, '#2e2e38');
        var m1 = project(cc1 - 1.5, gg2 + 1, rz), m2 = project(cc1 + 1.5, gg2 + 1, rz);
        var m3 = project(cc2 + 1.5, groundY(rz2) + 1, rz2), m4 = project(cc2 - 1.5, groundY(rz2) + 1, rz2);
        if (m1 && m2 && m3 && m4 && Math.floor(rz / 80) % 2 === 0) quad(m1, m2, m3, m4, '#f5f5f5');
      }
      // threshold + edge lights
      for (var lz = RUNWAY.z0; lz <= RUNWAY.z1; lz += 100) {
        var lp = project(curve(lz) - RUNWAY.w / 2 - 4, groundY(lz) + 2, lz);
        var rp = project(curve(lz) + RUNWAY.w / 2 + 4, groundY(lz) + 2, lz);
        if (lp) dot(lp.x, lp.y, Math.max(2, lp.s * 1.6), '#7dff9a');
        if (rp) dot(rp.x, rp.y, Math.max(2, rp.s * 1.6), '#7dff9a');
      }
    }
  }
  function dot(x, y, r, color) {
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawFeatures() {
    var i, p;
    // trees, far to near
    for (i = TREES.length - 1; i >= 0; i--) {
      var tr = TREES[i];
      var dz = tr.z - S.camZ;
      if (dz < 15 || dz > 900) continue;
      p = project(tr.x, groundY(tr.z), tr.z);
      if (!p) continue;
      var h = tr.s * p.s * 2.2;
      if (h < 2) continue;
      ctx.fillStyle = '#1e3a24';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - h);
      ctx.lineTo(p.x - h * 0.42, p.y);
      ctx.lineTo(p.x + h * 0.42, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2f5a33';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - h * 0.92);
      ctx.lineTo(p.x - h * 0.3, p.y - h * 0.25);
      ctx.lineTo(p.x + h * 0.3, p.y - h * 0.25);
      ctx.closePath(); ctx.fill();
    }
    // village houses
    for (i = HOUSES.length - 1; i >= 0; i--) {
      var hs = HOUSES[i];
      var dzh = hs.z - S.camZ;
      if (dzh < 15 || dzh > 900) continue;
      p = project(hs.x, groundY(hs.z), hs.z);
      if (!p) continue;
      var wpx = hs.w * p.s, hpx = hs.h * p.s;
      if (wpx < 2) continue;
      ctx.fillStyle = '#3a2f3a';
      ctx.fillRect(p.x - wpx / 2, p.y - hpx, wpx, hpx);
      ctx.fillStyle = '#7a3b2e';
      ctx.beginPath();
      ctx.moveTo(p.x - wpx / 2 - 2, p.y - hpx);
      ctx.lineTo(p.x, p.y - hpx * 1.7);
      ctx.lineTo(p.x + wpx / 2 + 2, p.y - hpx);
      ctx.closePath(); ctx.fill();
      dot(p.x, p.y - hpx * 0.55, Math.max(1.5, wpx * 0.12), '#ffd76a');
    }
    // rings, far to near
    for (i = RINGS.length - 1; i >= 0; i--) {
      var rg = RINGS[i];
      var dzr = rg.z - S.camZ;
      if (dzr < 10 || dzr > 1600) continue;
      p = project(rg.x, rg.y, rg.z);
      if (!p) continue;
      var rad = rg.r * p.s;
      if (rad < 2) continue;
      var isNext = !rg.passed && i === S.ringsPassed;
      var col = rg.passed ? '#58d68d' : isNext ? '#ffd24a' : '#6ae8ff';
      var pulse = isNext ? 1 + 0.05 * Math.sin(S.time * 4) : 1;
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = 26;
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, rad * 0.14);
      ctx.beginPath(); ctx.arc(p.x, p.y, rad * pulse, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, rad * 0.04);
      ctx.beginPath(); ctx.arc(p.x, p.y, rad * pulse * 0.82, 0, TAU); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold ' + Math.max(11, Math.round(rad * 0.5)) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.save(); ctx.shadowColor = '#000'; ctx.shadowBlur = 6;
      ctx.fillText(String(i + 1), p.x, p.y - rad - 12);
      ctx.restore();
    }
  }
  function drawPlane() {
    var px = W / 2, py = Math.round(H * 0.60);
    var sc = S.mode === 'title' ? 1.12 : 1.0;
    if (S.mode === 'title') {
      // parked: sit the wheels on the runway surface under the plane
      var gp = project(S.planeX, groundY(S.planeZ) + 1, S.planeZ);
      if (gp) py = Math.round(gp.y - 46 * sc);
    }
    // contrail
    if (S.mode === 'playing' && S.speed > 80) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px - 52 * sc, py + 8); ctx.lineTo(px - 52 * sc - 90, py + 26); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px + 52 * sc, py + 8); ctx.lineTo(px + 52 * sc + 90, py + 26); ctx.stroke();
    }
    ctx.save();
    ctx.translate(px, py + Math.sin(S.time * 2) * 1.5);
    ctx.rotate(S.bank * Math.PI / 180 * 0.9);
    ctx.scale(sc, sc);
    // prop disc
    ctx.save();
    ctx.translate(0, -58);
    ctx.fillStyle = 'rgba(210,210,210,0.28)';
    ctx.beginPath(); ctx.ellipse(0, 0, 26, 30, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(60,60,70,0.55)'; ctx.lineWidth = 3;
    var pa = S.time * 22;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(pa) * 24, Math.sin(pa) * 28); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(pa + Math.PI) * 24, Math.sin(pa + Math.PI) * 28); ctx.stroke();
    ctx.restore();
    // fuselage
    ctx.fillStyle = '#f2e3c2';
    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.quadraticCurveTo(13, -30, 15, 6);
    ctx.quadraticCurveTo(14, 26, 8, 34);
    ctx.lineTo(-8, 34);
    ctx.quadraticCurveTo(-14, 26, -15, 6);
    ctx.quadraticCurveTo(-13, -30, 0, -58);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(-13, -6, 26, 5);
    // cockpit
    ctx.fillStyle = '#223344';
    ctx.beginPath(); ctx.ellipse(0, -32, 8, 13, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,0.7)';
    ctx.beginPath(); ctx.ellipse(-2, -36, 3, 6, -0.3, 0, TAU); ctx.fill();
    // main wing
    ctx.fillStyle = '#f2e3c2';
    ctx.beginPath();
    ctx.moveTo(-58, -4); ctx.quadraticCurveTo(0, -14, 58, -4);
    ctx.quadraticCurveTo(58, 6, 0, 10); ctx.quadraticCurveTo(-58, 6, -58, -4);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(-58, -3, 8, 8); ctx.fillRect(50, -3, 8, 8);
    // tailplane + fin
    ctx.fillStyle = '#e8d5ae';
    ctx.beginPath();
    ctx.moveTo(-26, 26); ctx.lineTo(26, 26); ctx.lineTo(20, 34); ctx.lineTo(-20, 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath(); ctx.moveTo(0, 22); ctx.lineTo(7, 36); ctx.lineTo(-7, 36); ctx.closePath(); ctx.fill();
    // nav lights
    var blink = (Math.sin(S.time * 5) > 0) ? 1 : 0.35;
    ctx.globalAlpha = blink; ctx.fillStyle = '#ff4d4d';
    ctx.beginPath(); ctx.arc(-58, 1, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4dff88';
    ctx.beginPath(); ctx.arc(58, 1, 3, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    // landing gear on the title screen
    if (S.mode === 'title') {
      ctx.strokeStyle = '#333'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-10, 34); ctx.lineTo(-12, 46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(10, 34); ctx.lineTo(12, 46); ctx.stroke();
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(-12, 48, 4, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(12, 48, 4, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function drawSpeedLines() {
    if (S.mode !== 'playing' || S.speed < 108) return;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    for (var i = 0; i < 8; i++) {
      var y = 60 + ((i * 97 + Math.floor(S.time * 240)) % 560);
      var len = 40 + (i % 3) * 26;
      ctx.beginPath(); ctx.moveTo(20 + (i % 2) * 8, y); ctx.lineTo(20 + (i % 2) * 8 + len, y + 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(W - 20 - (i % 2) * 8, y + 30); ctx.lineTo(W - 20 - (i % 2) * 8 - len, y + 36); ctx.stroke();
    }
  }

  // ---------- HUD ----------
  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(10,16,32,0.55)';
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill(); ctx.stroke();
  }
  function hudText(txt, x, y, size, color, align) {
    ctx.font = '700 ' + size + 'px system-ui, sans-serif';
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 4;
    ctx.fillStyle = color || '#fff';
    ctx.fillText(txt, x, y);
    ctx.restore();
  }
  function dial(cx, cy, r, value01, label, ticks) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(10,16,32,0.66)';
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1;
    for (var i = 0; i <= 10; i++) {
      var a = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
      ctx.lineTo(Math.cos(a) * (r - 10), Math.sin(a) * (r - 10));
      ctx.stroke();
    }
    var na = -Math.PI * 0.75 + clamp(value01, 0, 1) * Math.PI * 1.5;
    ctx.save();
    ctx.shadowColor = '#ffd24a'; ctx.shadowBlur = 10;
    ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(na) * (r - 12), Math.sin(na) * (r - 12)); ctx.stroke();
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, 0, r + 16);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(ticks, 0, -r + 20);
    ctx.restore();
  }
  function drawHUD() {
    var dim = S.mode === 'title' ? 0.55 : 1;
    ctx.save(); ctx.globalAlpha = dim;
    // top-left: ALT + SPD
    panel(14, 12, 240, 66);
    hudText('ALT', 28, 34, 12, '#9fb4ff');
    hudText(Math.round(S.alt * 3) + ' ft', 28, 62, 24, '#fff');
    hudText('SPD', 140, 34, 12, '#9fb4ff');
    hudText(Math.round(S.speed) + ' kt', 140, 62, 24, '#fff');
    // top-center: compass strip (ticks every 15 deg, letters every 45 deg)
    // hidden on the title screen: the banner covers it
    if (S.mode !== 'title') {
    panel(W / 2 - 150, 12, 300, 66);
    var dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    ctx.fillStyle = '#9fb4ff'; ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('HDG ' + Math.round(((S.heading % 360) + 360) % 360) + '°', W / 2, 34);
    ctx.save();
    ctx.beginPath(); ctx.rect(W / 2 - 140, 40, 280, 30); ctx.clip();
    for (var d = -180; d <= 540; d += 15) {
      var rel = ((d - S.heading + 540) % 360) - 180;
      var x = W / 2 + rel * 1.4;
      if (x < W / 2 - 140 || x > W / 2 + 140) continue;
      if (d % 45 === 0) {
        ctx.fillStyle = '#ffe9a8';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(dirs[((d / 45) % 8 + 8) % 8], x, 62);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(x - 0.5, 52, 1, 8);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.moveTo(W / 2, 40); ctx.lineTo(W / 2 - 5, 48); ctx.lineTo(W / 2 + 5, 48); ctx.closePath(); ctx.fill();
    }
    // top-right: timer, score, rings
    panel(W - 254, 12, 240, 66);
    var mm = Math.floor(S.timer / 60), ss = Math.floor(S.timer % 60);
    hudText('TIME', W - 240, 34, 12, '#9fb4ff');
    hudText((mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss, W - 240, 62, 24, S.timer < 30 ? '#ff8a7a' : '#fff');
    hudText('SCORE ' + S.score, W - 128, 34, 12, '#9fb4ff');
    hudText('RING ' + S.ringsPassed + '/8', W - 128, 62, 20, '#ffe9a8');
    // throttle bar (left)
    panel(14, 100, 34, 150);
    var th = S.throttle / 100;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(22, 112, 18, 116);
    ctx.fillStyle = th > 0.75 ? '#ff9a3c' : '#58d68d';
    var thH = 116 * th;
    ctx.fillRect(22, 112 + 116 - thH, 18, thH);
    ctx.fillStyle = '#9fb4ff'; ctx.font = '600 10px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('THR', 31, 244);
    // artificial horizon (bottom-left)
    var hx = 92, hy = 618, hr = 52;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(-S.bank * Math.PI / 180);
    ctx.translate(0, clamp(S.pitch, -12, 12) * 2.2);
    ctx.fillStyle = '#7ab8e8'; ctx.fillRect(-hr - 4, -hr - 4, hr * 2 + 8, hr + 4);
    ctx.fillStyle = '#8a6a42'; ctx.fillRect(-hr - 4, 0, hr * 2 + 8, hr + 4);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-hr, 0); ctx.lineTo(hr, 0); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.moveTo(hx - 18, hy); ctx.lineTo(hx - 4, hy); ctx.lineTo(hx, hy - 5);
    ctx.lineTo(hx + 4, hy); ctx.lineTo(hx + 18, hy); ctx.lineTo(hx + 4, hy + 4);
    ctx.lineTo(hx - 4, hy + 4); ctx.closePath(); ctx.fill();
    // instrument cluster (bottom-center): altimeter, airspeed, compass — on a dark shelf
    panel(480, 580, 320, 118);
    dial(540, 636, 44, S.alt / 380, 'ALTIMETER', Math.round(S.alt * 3) + '');
    dial(640, 636, 44, S.speed / 160, 'AIRSPEED', Math.round(S.speed) + '');
    dial(740, 636, 44, ((S.heading % 360) + 360) % 360 / 360, 'COMPASS', Math.round(((S.heading % 360) + 360) % 360) + '°');
    // controls hint
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '500 12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('Arrows / WASD fly · Shift throttle · Space brake · P pause · R restart · M sound', W - 16, H - 12);
    // centre message
    if (S.msgT > 0) {
      ctx.globalAlpha = dim * clamp(S.msgT, 0, 1);
      hudText(S.msg, W / 2, 300, 34, S.msgColor, 'center');
      ctx.globalAlpha = dim;
    }
    ctx.restore();
  }

  // ---------- render ----------
  function render() {
    ctx.save();
    if (S.shake > 0) {
      var m = S.shake;
      ctx.translate(Math.sin(S.time * 47) * m * 0.5, Math.cos(S.time * 39) * m * 0.5);
    }
    drawSky();
    drawTerrain();
    drawFeatures();
    drawSpeedLines();
    drawPlane();
    ctx.restore();
    drawHUD();
    // vignette
    var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(10,8,30,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  // ---------- main loop ----------
  var lastT = 0, acc = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (SHOT) { render(); return; } // frozen deterministic frame for screenshots
    if (!lastT) lastT = ts;
    var dt = Math.min(0.1, (ts - lastT) / 1000);
    lastT = ts;
    if (S.mode === 'playing') {
      acc += dt;
      var n = 0;
      while (acc >= 1 / 60 && n < 5) { S.time += 1 / 60; step(1 / 60); acc -= 1 / 60; n++; }
      if (n === 5) acc = 0;
    } else {
      S.time += dt;
    }
    render();
  }

  // ---------- boot ----------
  var params = new URLSearchParams(window.location.search);
  var SHOT = params.get('shot') || '';
  if (SHOT) document.body.classList.add('shot'); // compact title panel for screenshots
  reset(SHOT);
  requestAnimationFrame(frame);
})();
