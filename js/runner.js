/* Rooftop Run — a night run across Paris-inspired rooftops.
   Canvas scene + an original heroine (hooded jacket, rose scarf, paintbrush).
   World coordinates are "units": the view is always VIEW_H units tall, so the
   game scales with the stage and stays crisp via devicePixelRatio. */
(function () {
  'use strict';

  var root = document.querySelector('[data-runner]');
  if (!root) return;

  var stage = root.querySelector('[data-runner-stage]');
  var hud = root.querySelector('[data-runner-hud]');
  var pauseButton = root.querySelector('[data-runner-pause]');
  var startOverlay = root.querySelector('[data-runner-start]');
  var pausedOverlay = root.querySelector('[data-runner-paused]');
  var live = root.querySelector('[data-runner-live]');
  var dots = Array.prototype.slice.call(root.querySelectorAll('[data-runner-dots] span'));
  var count = root.querySelector('[data-runner-count]');
  var cardOverlay = root.querySelector('[data-runner-card]');
  var cardTitle = root.querySelector('[data-card-title]');
  var cardStep = root.querySelector('[data-card-step]');
  var cardBody = root.querySelector('[data-card-body]');
  var skipLink = root.querySelector('[data-runner-skip]');
  var allSection = root.querySelector('[data-runner-all]');
  var entries = Array.prototype.slice.call(root.querySelectorAll('[data-entry]'));
  var skyStroke = root.querySelector('[data-runner-stroke]');
  var finishOverlay = root.querySelector('[data-runner-finish]');
  var finishStats = root.querySelector('[data-finish-stats]');
  var finishList = root.querySelector('[data-finish-list]');
  var autoRunButton = root.querySelector('[data-runner-autorun]');
  var touchButtons = Array.prototype.slice.call(root.querySelectorAll('[data-touch]'));
  var canvas = stage.querySelector('canvas');
  var ctx = canvas.getContext('2d');
  var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Config ---------------------------------------------------------------- */
  var VIEW_H = 360;
  var CONFIG = {
    speed: 230,            // top running speed, units per second
    accel: 1800,           // speeding up: full speed in ~0.13 s
    decel: 1300,           // letting go: a short natural slowdown (~0.18 s)
    airControl: 0.75,      // steering strength while in the air
    gravity: 2500,         // units per second²
    jump: 800,             // first jump velocity
    doubleJump: 720,       // second jump velocity (in the air)
    coyote: 0.1,           // seconds you can still jump after leaving a roof
    buffer: 0.12,          // seconds a too-early press is remembered
    respawnPause: 0.7,     // seconds of stillness after a fall
    heroScreenX: 0.32,     // camera anchor when facing right (share of view width)
    heroScreenXLeft: 0.62, // camera anchor when facing left: look back the way she runs
    minCamera: -20,        // the camera never shows much left of the start
    calmFactor: 0.7        // reduced motion: same arcs, 70% speed
  };
  var FOOT = 5;            // half the hero's footprint, in units
  var START_X = 140;       // spawn point; she can't run further left than LEFT_LIMIT
  var LEFT_LIMIT = 16;
  var CHECKPOINTS = [3, 7, 11, 15, 19, 23]; // building indices with a rose window
  var LAST = 27;                            // final rooftop, in front of the tower
  var PARALLAX = { stars: 0.02, tower: 0.12, far: 0.25, mid: 0.5 };

  /* Palette: read from css/runner.css tokens ------------------------------- */
  var palette = {};
  function readPalette() {
    var styles = getComputedStyle(root);
    ['sky-top', 'sky-bottom', 'haze', 'tower-line', 'far', 'mid', 'facade', 'roof', 'window-off',
      'window-on', 'glow', 'ink', 'ink-back', 'rim', 'scarf', 'brush', 'star', 'tower'].forEach(function (name) {
      palette[name] = styles.getPropertyValue('--runner-' + name).trim();
    });
  }

  /* Seeded randomness: the city is the same on every visit ---------------- */
  function seeded(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* World ----------------------------------------------------------------- */
  function buildCity() {
    var rand = seeded(7);
    var list = [];
    var x = 0;
    var roof = 250;

    for (var i = 0; i <= LAST; i++) {
      var checkpoint = CHECKPOINTS.indexOf(i);
      var isEnd = i === 0 || i === LAST;
      if (i > 0) x += Math.round(52 + i * 3.6 + rand() * 16);   // gaps widen as you go

      var w = i === 0 ? 460 : i === LAST ? 600 : checkpoint > -1 ? 300 : Math.round(170 + rand() * 150);
      if (!isEnd) roof = Math.max(200, Math.min(290, roof + Math.round(rand() * 90 - 45)));
      if (i === LAST) roof = 250;

      var mansard = !isEnd && checkpoint === -1 && rand() < 0.55;
      var b = {
        index: i, x: x, w: w, roof: roof, checkpoint: checkpoint,
        mansard: mansard, inset: mansard ? 16 : 0,
        chimneys: [], windows: [], dormers: []
      };

      var chimneyCount = mansard ? 0 : Math.floor(rand() * 3);
      for (var c = 0; c < chimneyCount; c++) {
        b.chimneys.push({ x: Math.round(24 + rand() * (w - 70)), w: Math.round(10 + rand() * 8), h: Math.round(14 + rand() * 16) });
      }

      var facadeTop = roof + (mansard ? 34 : 18);
      for (var wy = facadeTop; wy < VIEW_H + 40; wy += 34) {
        for (var wx = 18; wx < w - 24; wx += 30) {
          var r = rand();
          b.windows.push({ x: wx, y: wy, state: r < 0.2 ? 'on' : r < 0.24 ? 'rose' : 'off' });
        }
      }
      if (mansard) {
        for (var dx = 30; dx < w - 40; dx += 46) b.dormers.push({ x: dx, lit: rand() < 0.3 });
      }

      list.push(b);
      x += w;
    }
    return list;
  }

  function buildLayer(seed, tile, minH, maxH, domes) {
    var rand = seeded(seed);
    var shapes = [];
    for (var x = 0; x < tile; ) {
      var w = 40 + rand() * 90;
      shapes.push({ x: x, w: w, h: minH + rand() * (maxH - minH), dome: domes && rand() < 0.18, lit: rand() });
      x += w + rand() * 14;
    }
    return { tile: tile, shapes: shapes };
  }

  var city = buildCity();
  var farLayer = buildLayer(11, 1400, 40, 110, true);
  var midLayer = buildLayer(23, 1100, 70, 150, false);
  var stars = (function () {
    var rand = seeded(5);
    var list = [];
    for (var i = 0; i < 46; i++) list.push({ x: rand(), y: rand() * 0.55, r: 0.6 + rand() * 0.9 });
    return list;
  })();

  /* The roof under the hero's feet (any part of her footprint counts). */
  function supportAt(x) {
    for (var i = 0; i < city.length; i++) {
      var b = city[i];
      if (x + FOOT >= b.x + b.inset && x - FOOT <= b.x + b.w - b.inset) return b;
    }
    return null;
  }

  /* Where she stops if she runs into a wall this frame (feet below its roof),
     in either direction; null when the way is clear. */
  function wallStop(fromX, toX, feetY) {
    for (var i = 0; i < city.length; i++) {
      var b = city[i];
      if (feetY <= b.roof + 2) continue;
      var leftEdge = b.x + b.inset;
      var rightEdge = b.x + b.w - b.inset;
      if (toX > fromX && fromX + FOOT <= leftEdge && toX + FOOT > leftEdge) return leftEdge - FOOT - 0.01;
      if (toX < fromX && fromX - FOOT >= rightEdge && toX - FOOT < rightEdge) return rightEdge + FOOT + 0.01;
    }
    return null;
  }

  /* View ------------------------------------------------------------------ */
  var view = { w: 640, unit: 1, dpr: 1 };

  function resize() {
    var rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * view.dpr);
    canvas.height = Math.round(rect.height * view.dpr);
    view.unit = rect.height / VIEW_H;
    view.w = rect.width / view.unit;
    if (mode !== 'running') camX = cameraTarget();
    render(0);
  }

  /* State ----------------------------------------------------------------- */
  var mode = 'ready';      // ready | running | paused | card | finishing | finished
  var collected = 0;
  var runTime = 0;
  var hero = {};
  var camX = 0;
  var clock = 0;
  var lastSafe = null;
  var falls = 0;
  var effects = [];
  var camAnchor = CONFIG.heroScreenX;

  function cameraTarget() {
    return Math.max(CONFIG.minCamera, hero.x - view.w * camAnchor);
  }

  function resetHero() {
    lastSafe = city[0];
    hero = {
      x: START_X, y: city[0].roof, vx: 0, vy: 0, facing: 1, phase: 0,
      onGround: true, jumps: 0, coyote: 0, buffer: 0, respawn: 0,
      scarf: []
    };
    for (var i = 0; i < 9; i++) hero.scarf.push({ x: -i * 3, y: i });
    camAnchor = CONFIG.heroScreenX;
    camX = cameraTarget();
    falls = 0;
    effects = [];
    collected = 0;
    runTime = 0;
    city.forEach(function (b) { b.collected = false; });
    skyStroke.classList.remove('brush-stroke--painted', 'brush-stroke--animate');
    updateProgress();
  }

  function updateProgress() {
    dots.forEach(function (dot, i) { dot.classList.toggle('is-collected', i < collected); });
    count.textContent = collected + '/6';
  }

  function calm() { return motionQuery.matches; }
  function speedFactor() { return calm() ? CONFIG.calmFactor : 1; }

  function announce(message) {
    live.textContent = '';
    window.setTimeout(function () { live.textContent = message; }, 60);
  }

  /* Drawing helpers ------------------------------------------------------- */
  function wrap(value, size) {
    return ((value % size) + size) % size;
  }

  function drawSky() {
    var sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sky.addColorStop(0, palette['sky-top']);
    sky.addColorStop(1, palette['sky-bottom']);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, view.w, VIEW_H);

    var shift = calm() ? 0 : camX * PARALLAX.stars;
    ctx.fillStyle = palette.star;
    stars.forEach(function (star) {
      var x = wrap(star.x * view.w * 1.5 - shift, view.w * 1.5);
      ctx.beginPath();
      ctx.arc(x, star.y * VIEW_H, star.r, 0, Math.PI * 2);
      ctx.fill();
    });

    var haze = ctx.createLinearGradient(0, VIEW_H * 0.45, 0, VIEW_H);
    haze.addColorStop(0, 'rgba(0,0,0,0)');
    haze.addColorStop(1, palette.haze);
    ctx.fillStyle = haze;
    ctx.fillRect(0, VIEW_H * 0.45, view.w, VIEW_H * 0.55);
  }

  function finishCamera() {
    var end = city[LAST];
    return end.x + end.w * 0.45 - view.w * CONFIG.heroScreenX;
  }

  function drawTower() {
    var offset = calm() ? 0 : (camX - finishCamera()) * PARALLAX.tower;
    var cx = view.w * 0.72 - offset;
    if (cx < -120 || cx > view.w + 120) return;
    var base = 300;

    ctx.save();
    ctx.translate(cx, base);
    ctx.fillStyle = palette.tower;
    ctx.beginPath();
    ctx.moveTo(-60, 0);
    ctx.lineTo(-31, -72);
    ctx.lineTo(-17, -124);
    ctx.lineTo(-7, -192);
    ctx.lineTo(-2.5, -226);
    ctx.lineTo(2.5, -226);
    ctx.lineTo(7, -192);
    ctx.lineTo(17, -124);
    ctx.lineTo(31, -72);
    ctx.lineTo(60, 0);
    ctx.lineTo(36, 0);
    ctx.quadraticCurveTo(0, -56, -36, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-36, -76, 72, 6);   // first platform
    ctx.fillRect(-21, -128, 42, 5);  // second platform
    ctx.fillRect(-1, -244, 2, 20);   // antenna

    // lattice hints
    ctx.strokeStyle = palette['tower-line'];
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-26, -70); ctx.lineTo(13, -124);
    ctx.moveTo(26, -70); ctx.lineTo(-13, -124);
    ctx.moveTo(-14, -128); ctx.lineTo(5, -190);
    ctx.moveTo(14, -128); ctx.lineTo(-5, -190);
    ctx.stroke();

    // beacon
    var pulse = calm() ? 0.8 : 0.6 + Math.sin(clock * 2.4) * 0.3;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = palette.glow;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(0, -246, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLayer(layer, parallax, baseY, color, windowColor) {
    var shift = calm() ? 0 : camX * parallax;
    var start = Math.floor(shift / layer.tile) - 1;
    ctx.fillStyle = color;
    for (var t = start; t <= start + Math.ceil(view.w / layer.tile) + 1; t++) {
      layer.shapes.forEach(function (shape) {
        var x = t * layer.tile + shape.x - shift;
        if (x > view.w || x + shape.w < 0) return;
        var top = baseY - shape.h;
        ctx.fillStyle = color;
        ctx.fillRect(x, top, shape.w, VIEW_H - top);
        if (shape.dome) {
          ctx.beginPath();
          ctx.ellipse(x + shape.w / 2, top, shape.w * 0.32, shape.w * 0.26, 0, Math.PI, 0);
          ctx.fill();
        }
        if (windowColor && shape.lit > 0.55) {
          ctx.fillStyle = windowColor;
          ctx.globalAlpha = 0.45;
          for (var wy = top + 12; wy < VIEW_H; wy += 22) {
            for (var wx = x + 8; wx < x + shape.w - 10; wx += 18) {
              if (((wx * 7 + wy * 13) | 0) % 5 === 0) ctx.fillRect(wx, wy, 5, 8);
            }
          }
          ctx.globalAlpha = 1;
        }
      });
    }
  }

  function drawCheckpointWindow(b, sx) {
    var wx = sx + b.w / 2 - 18;
    var wy = b.roof + 26;
    ctx.save();
    var lit = !b.collected;
    var pulse = calm() || !lit ? 1 : 0.75 + Math.sin(clock * 3) * 0.25;
    ctx.fillStyle = lit ? palette.glow : palette['window-on'];
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = lit ? 26 * pulse : 8;
    ctx.globalAlpha = lit ? pulse : 0.9;
    ctx.beginPath();
    ctx.moveTo(wx, wy + 46);
    ctx.lineTo(wx, wy + 16);
    ctx.arc(wx + 18, wy + 16, 18, Math.PI, 0);
    ctx.lineTo(wx + 36, wy + 46);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // mullions
    ctx.fillStyle = palette.facade;
    ctx.fillRect(wx + 17, wy + 2, 2, 44);
    ctx.fillRect(wx, wy + 24, 36, 2);
  }

  function drawBuilding(b) {
    var sx = b.x - camX;
    if (sx > view.w + 40 || sx + b.w < -40) return;
    var facadeTop = b.roof + (b.mansard ? 30 : 0);

    // chimneys stand on the roof, behind the runner
    b.chimneys.forEach(function (c) {
      ctx.fillStyle = palette.facade;
      ctx.fillRect(sx + c.x, b.roof - c.h, c.w, c.h);
      ctx.fillStyle = palette.roof;
      ctx.fillRect(sx + c.x - 2, b.roof - c.h - 3, c.w + 4, 4);
    });

    ctx.fillStyle = palette.facade;
    ctx.fillRect(sx, facadeTop, b.w, VIEW_H - facadeTop);

    ctx.fillStyle = palette.roof;
    if (b.mansard) {
      ctx.beginPath();
      ctx.moveTo(sx - 4, facadeTop);
      ctx.lineTo(sx + b.inset, b.roof);
      ctx.lineTo(sx + b.w - b.inset, b.roof);
      ctx.lineTo(sx + b.w + 4, facadeTop);
      ctx.closePath();
      ctx.fill();
      b.dormers.forEach(function (d) {
        ctx.fillStyle = d.lit ? palette['window-on'] : palette['window-off'];
        ctx.fillRect(sx + d.x, b.roof + 10, 10, 14);
      });
    } else {
      ctx.fillRect(sx - 3, b.roof, b.w + 6, 6);   // cornice
    }

    b.windows.forEach(function (w) {
      if (b.checkpoint > -1 && w.y < b.roof + 80 && Math.abs(w.x + 6 - b.w / 2) < 34) return;
      ctx.fillStyle = w.state === 'on' ? palette['window-on'] : w.state === 'rose' ? palette.glow : palette['window-off'];
      ctx.globalAlpha = w.state === 'off' ? 1 : 0.85;
      ctx.fillRect(sx + w.x, w.y, 12, 18);
    });
    ctx.globalAlpha = 1;

    if (b.checkpoint > -1) drawCheckpointWindow(b, sx);
  }

  /* The heroine: original silhouette, drawn from simple shapes ------------ */
  /* 0 when standing still, 1 at full running speed */
  function runAmount() {
    return Math.min(1, Math.abs(hero.vx || 0) / (CONFIG.speed * speedFactor()));
  }

  function updateScarf(dt) {
    var amp = calm() ? 0.4 : 1;
    var run = Math.max(runAmount(), hero.onGround ? 0 : 0.6);
    var smooth = 1 - Math.pow(0.001, dt);
    for (var i = 1; i < hero.scarf.length; i++) {
      // running: streams out behind her; standing: hangs and sways gently
      var target = {
        x: -i * (2.2 + 3.2 * run),
        y: Math.sin(clock * (3 + 7 * run) - i * 0.9) * i * (0.15 + 0.3 * run) * amp +
          i * (1 - run) * 1.1 - hero.vy * 0.01 * i
      };
      hero.scarf[i].x += (target.x - hero.scarf[i].x) * smooth;
      hero.scarf[i].y += (target.y - hero.scarf[i].y) * smooth;
    }
  }

  function limb(x1, y1, x2, y2, x3, y3, width, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  }

  function drawHero() {
    var x = hero.x - camX;
    var y = hero.y;
    var airborne = !hero.onGround;
    var run = runAmount();
    var swing = airborne ? 0.5 : Math.sin(hero.phase) * run;
    var breathe = calm() ? 0 : Math.sin(clock * 2.2) * 0.45 * (1 - run);
    var lift = airborne ? 0 : Math.abs(Math.cos(hero.phase)) * 1.6 * run + breathe;

    ctx.save();
    if (hero.respawn > 0) ctx.globalAlpha = calm() ? 0.55 : 0.35 + Math.abs(Math.sin(clock * 18)) * 0.6;
    ctx.translate(x, y - lift);
    ctx.scale(hero.facing, 1);   // she turns around to face where she runs

    // scarf ribbon (behind the body), anchored at the neck
    var neckX = -2, neckY = -33;
    ctx.fillStyle = palette.scarf;
    ctx.beginPath();
    var top = [], bottom = [];
    hero.scarf.forEach(function (p, i) {
      var half = 2.4 - i * 0.2;
      top.push([neckX + p.x, neckY + p.y - half]);
      bottom.push([neckX + p.x, neckY + p.y + half]);
    });
    ctx.moveTo(top[0][0], top[0][1]);
    top.forEach(function (pt) { ctx.lineTo(pt[0], pt[1]); });
    for (var b = bottom.length - 1; b >= 0; b--) ctx.lineTo(bottom[b][0], bottom[b][1]);
    ctx.closePath();
    ctx.fill();

    // back limbs (slightly lighter so the silhouette reads)
    var back = palette['ink-back'];
    var legA = swing * 0.8;
    if (airborne) {
      limb(-2, -16, -9, -9, -4, -1, 4.6, back);
    } else {
      limb(-1, -16, -1 - Math.sin(legA) * 8, -8, -1 - Math.sin(legA) * 13, Math.cos(legA) * -1, 4.6, back);
    }
    limb(0, -31, 6 - swing * 5, -24, 9 - swing * 7, -19, 3.6, back);

    // body: hooded jacket, leaning into the run
    ctx.save();
    ctx.rotate(0.02 + 0.1 * run);   // leans into the run, upright when idle
    ctx.fillStyle = palette.ink;
    ctx.beginPath();
    ctx.moveTo(-6, -33);
    ctx.quadraticCurveTo(-9, -24, -8.5, -14);
    ctx.lineTo(7.5, -14);
    ctx.quadraticCurveTo(8.5, -25, 6, -33);
    ctx.closePath();
    ctx.fill();
    // hood: one rounded shape with a soft point at the back
    ctx.beginPath();
    ctx.moveTo(-6, -33);
    ctx.quadraticCurveTo(-11.5, -43, -4, -48.5);
    ctx.quadraticCurveTo(7, -51, 8.8, -41);
    ctx.quadraticCurveTo(9.2, -35, 5, -33);
    ctx.closePath();
    ctx.fill();
    // face opening, just a hint
    ctx.fillStyle = palette.facade;
    ctx.beginPath();
    ctx.ellipse(5, -40.5, 2.6, 4.2, 0.15, 0, Math.PI * 2);
    ctx.fill();
    // rim light along the back edge only
    ctx.strokeStyle = palette.rim;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-8.5, -15);
    ctx.quadraticCurveTo(-9, -24, -6.5, -32);
    ctx.quadraticCurveTo(-11.5, -43, -4, -48.5);
    ctx.quadraticCurveTo(4, -50.5, 7.5, -45);
    ctx.stroke();
    // scarf knot at the neck
    ctx.fillStyle = palette.scarf;
    ctx.beginPath();
    ctx.ellipse(0, -33, 6.4, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // front leg
    if (airborne) {
      limb(1, -16, 9, -11, 5, -3, 4.8, palette.ink);
    } else {
      limb(1, -16, 1 + Math.sin(legA) * 8, -8, 1 + Math.sin(legA) * 13, Math.cos(legA) * -1, 4.8, palette.ink);
    }

    // front arm holding the paintbrush
    var cheering = mode === 'finishing' || mode === 'finished';
    var handX = cheering ? 8 : 9 + swing * 6;
    var handY = cheering ? -46 : -22 - Math.abs(swing) * 2;
    limb(1, -31, 5 + swing * 4, -25, handX, handY, 3.8, palette.ink);
    ctx.strokeStyle = palette.brush;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(handX - 2, handY + 2);
    ctx.lineTo(handX + 9, handY - 8);
    ctx.stroke();
    ctx.fillStyle = palette.scarf;
    ctx.beginPath();
    ctx.ellipse(handX + 10.5, handY - 9.5, 2.6, 1.5, -0.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /* Double-jump flourish: a short rose brush swipe that fades -------------- */
  function drawEffects(dt) {
    effects = effects.filter(function (fx) { return (fx.age += dt) < 0.35; });
    effects.forEach(function (fx) {
      ctx.save();
      ctx.globalAlpha = 1 - fx.age / 0.35;
      ctx.strokeStyle = palette.scarf;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(fx.x - camX, fx.y, 14 + fx.age * 30, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.restore();
    });
  }

  /* Frame ----------------------------------------------------------------- */
  function render(dt) {
    if (!palette.ink) readPalette();
    ctx.setTransform(view.dpr * view.unit, 0, 0, view.dpr * view.unit, 0, 0);
    drawSky();
    drawTower();
    drawLayer(farLayer, PARALLAX.far, 250, palette.far, null);
    drawLayer(midLayer, PARALLAX.mid, 290, palette.mid, palette['window-on']);
    city.forEach(drawBuilding);
    drawEffects(dt || 0);
    drawHero();
  }

  /* Physics --------------------------------------------------------------- */
  function jump(velocity) {
    var k = speedFactor();
    hero.vy = -velocity * k;
    hero.onGround = false;
    hero.coyote = 0;
    hero.buffer = 0;
  }

  function requestJump() {
    if (mode !== 'running' || hero.respawn > 0) return;
    if (hero.onGround || hero.coyote > 0) {
      jump(CONFIG.jump);
      hero.jumps = 1;
    } else if (hero.jumps < 2) {
      jump(CONFIG.doubleJump);
      hero.jumps = 2;
      if (!calm()) effects.push({ x: hero.x, y: hero.y - 10, age: 0 });
    } else {
      hero.buffer = CONFIG.buffer;   // remembered until she lands
    }
  }

  function land(building) {
    hero.y = building.roof;
    hero.vy = 0;
    hero.onGround = true;
    hero.jumps = 0;
    lastSafe = building;
    if (hero.buffer > 0) {
      jump(CONFIG.jump);
      hero.jumps = 1;
    }
  }

  function respawn() {
    falls += 1;
    hero.x = lastSafe.x + lastSafe.inset + 30;
    hero.y = lastSafe.roof;
    hero.vx = 0;
    hero.vy = 0;
    hero.facing = 1;
    hero.onGround = true;
    hero.jumps = 0;
    hero.buffer = 0;
    hero.respawn = CONFIG.respawnPause;
    announce('Oops. Back on the last rooftop.');
  }

  function step(dt) {
    var k = speedFactor();
    clock += dt;
    updateScarf(dt);

    if (mode === 'running') {
      runTime += dt;
      if (hero.respawn > 0) {
        hero.respawn -= dt;
      } else {
        hero.coyote = Math.max(0, hero.coyote - dt);
        hero.buffer = Math.max(0, hero.buffer - dt);

        // horizontal: accelerate toward the input, ease to a stop without it
        var dir = inputDirection();
        var top = CONFIG.speed * k;
        var control = hero.onGround ? 1 : CONFIG.airControl;
        var target = dir * top;
        var rate = (dir !== 0 ? CONFIG.accel : CONFIG.decel) * k * k * control;
        if (hero.vx < target) hero.vx = Math.min(target, hero.vx + rate * dt);
        else if (hero.vx > target) hero.vx = Math.max(target, hero.vx - rate * dt);
        if (dir !== 0) hero.facing = dir;

        var nextX = hero.x + hero.vx * dt;
        var stop = wallStop(hero.x, nextX, hero.y);
        if (stop !== null) { nextX = stop; hero.vx = 0; }
        if (nextX < LEFT_LIMIT) { nextX = LEFT_LIMIT; hero.vx = 0; }
        hero.x = nextX;
        hero.phase += Math.abs(hero.vx) * dt * 0.085;

        var support = supportAt(hero.x);
        if (hero.onGround) {
          if (support && Math.abs(support.roof - hero.y) < 1) {
            hero.y = support.roof;
          } else {
            hero.onGround = false;           // ran off the edge
            hero.coyote = CONFIG.coyote;
            hero.jumps = 1;                  // one air jump left
          }
        }

        if (!hero.onGround) {
          var previous = hero.y;
          hero.vy += CONFIG.gravity * k * k * dt;
          hero.y += hero.vy * dt;
          if (support && hero.vy >= 0 && previous <= support.roof + 1 && hero.y >= support.roof) land(support);
        }

        if (hero.y > VIEW_H + 80) respawn();

        // a glowing window opens once she's landed and taken a few steps
        if (hero.onGround && lastSafe.checkpoint > -1 && !lastSafe.collected && hero.x >= lastSafe.x + 70) {
          openCard(lastSafe);
        }

        // the last rooftop, in front of the tower
        var end = city[LAST];
        if (hero.onGround && lastSafe === end && hero.x >= end.x + end.w * 0.45) finish();
      }
    }

    // the camera leads in the direction she faces
    var wantAnchor = hero.facing > 0 ? CONFIG.heroScreenX : CONFIG.heroScreenXLeft;
    camAnchor += (wantAnchor - camAnchor) * Math.min(1, dt * 2.5);
    camX += (cameraTarget() - camX) * Math.min(1, dt * 6);
  }

  /* Loop: only runs while something moves -------------------------------- */
  var rafId = null;
  var last = null;

  function visible() {
    return !document.hidden && !root.hidden;
  }

  function frame(now) {
    rafId = null;
    if (last === null) last = now;
    var dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    step(dt);
    render(dt);
    if (visible() && (mode === 'running' || mode === 'ready' || mode === 'finishing')) ensureLoop();
    else last = null;
  }

  function ensureLoop() {
    if (rafId === null) rafId = window.requestAnimationFrame(frame);
  }

  /* Modes ----------------------------------------------------------------- */
  function setMode(next) {
    mode = next;
    root.classList.toggle('runner--running', next === 'running');
    startOverlay.hidden = next !== 'ready';
    pausedOverlay.hidden = next !== 'paused';
    cardOverlay.hidden = next !== 'card';
    finishOverlay.hidden = next !== 'finished';
    pauseButton.disabled = next !== 'running' && next !== 'paused';
    pauseButton.textContent = next === 'paused' ? 'Resume' : 'Pause';
    ensureLoop();
  }

  function begin() {
    setMode('running');
    stage.focus({ preventScroll: true });
    announce(autoRun
      ? 'Running by herself. Jump with Space or the Up arrow.'
      : 'Go. Hold the Right arrow to run, Space to jump.');
  }

  function pause() {
    if (mode !== 'running') return;
    releaseAll();
    setMode('paused');
    pausedOverlay.querySelector('[tabindex="-1"]').focus({ preventScroll: true });
    announce('Paused.');
  }

  function resume() {
    if (mode !== 'paused') return;
    setMode('running');
    stage.focus({ preventScroll: true });
  }

  /* Checkpoint cards: real HTML, copied from the "read everything" list ---- */
  function openCard(building) {
    var index = building.checkpoint;
    var entry = entries[index];
    building.collected = true;
    collected += 1;
    updateProgress();

    var name = entry.querySelector('.runner-entry__title').textContent;
    cardTitle.textContent = name;
    cardStep.textContent = 'Rooftop ' + (index + 1) + ' of 6';
    cardBody.replaceChildren();
    Array.prototype.forEach.call(entry.querySelector('.runner-entry__body').children, function (child) {
      cardBody.appendChild(child.cloneNode(true));
    });

    setMode('card');
    cardTitle.focus({ preventScroll: true });
    announce('Rooftop ' + (index + 1) + ' of 6 found: ' + name + '.');
  }

  function continueRun() {
    if (mode !== 'card') return;
    setMode('running');
    stage.focus({ preventScroll: true });
  }

  function showEverything(event) {
    event.preventDefault();
    if (mode === 'running') pause();
    allSection.hidden = false;
    allSection.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
    allSection.focus({ preventScroll: true });
  }

  /* Finish: the brushstroke paints across the sky, then the summary ------- */
  function formatTime(seconds) {
    var total = Math.round(seconds);
    var m = Math.floor(total / 60);
    var sec = total % 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec;
  }

  function finish() {
    setMode('finishing');
    hero.vx = 0;
    hero.vy = 0;
    skyStroke.classList.remove('brush-stroke--animate');
    void skyStroke.getBoundingClientRect();
    skyStroke.classList.add('brush-stroke--painted', 'brush-stroke--animate');
    announce('You made it to the tower.');
    window.setTimeout(showSummary, calm() ? 500 : 1100);
  }

  function showSummary() {
    var fallsText = falls === 0 ? 'without a single fall' : falls === 1 ? 'with one fall along the way' : 'with ' + falls + ' falls along the way';
    finishStats.textContent = 'All six rooftop secrets collected in ' + formatTime(runTime) + ', ' + fallsText + '.';
    finishList.replaceChildren();
    entries.forEach(function (entry) {
      var item = document.createElement('li');
      item.className = 'tag';
      item.textContent = entry.querySelector('.runner-entry__title').textContent;
      finishList.appendChild(item);
    });
    setMode('finished');
    finishOverlay.querySelector('[tabindex="-1"]').focus({ preventScroll: true });
  }

  function playAgain() {
    resetHero();
    setMode('running');
    stage.focus({ preventScroll: true });
    announce('New run. Six rooftops are glowing again.');
  }

  /* Input ----------------------------------------------------------------- */
  var JUMP_KEYS = [' ', 'Spacebar', 'ArrowUp', 'w', 'W'];
  var RIGHT_KEYS = ['ArrowRight', 'Right', 'd', 'D'];
  var LEFT_KEYS = ['ArrowLeft', 'Left', 'a', 'A'];
  var AUTORUN_KEY = 'zr-runner-autorun';
  var autoRun = false;

  /* Each held key or touch is its own source, so multi-touch and
     overlapping keys never cancel each other out. */
  var held = { left: {}, right: {} };

  function setHeld(direction, source, on) {
    if (on) held[direction][source] = true;
    else delete held[direction][source];
  }

  function holding(direction) {
    return Object.keys(held[direction]).length > 0;
  }

  function releaseAll() {
    held.left = {};
    held.right = {};
    touchButtons.forEach(function (button) { button.classList.remove('is-pressed'); });
  }

  function inputDirection() {
    var left = holding('left');
    var right = holding('right');
    if (left && !right) return -1;
    if (right || autoRun) return left ? 0 : 1;
    return 0;
  }

  function setAutoRun(on, speak) {
    autoRun = on;
    autoRunButton.setAttribute('aria-pressed', String(on));
    try { window.sessionStorage.setItem(AUTORUN_KEY, on ? '1' : '0'); } catch (error) { /* not remembered */ }
    if (speak) announce(on ? 'Auto-run on. She runs right by herself; you only jump.' : 'Auto-run off. Hold Right or Left to move.');
  }

  function typingTarget(el) {
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }

  document.addEventListener('keydown', function (event) {
    if (root.hidden || typingTarget(event.target)) return;
    var onStage = event.target === stage || event.target === document.body;
    var direction = RIGHT_KEYS.indexOf(event.key) > -1 ? 'right' : LEFT_KEYS.indexOf(event.key) > -1 ? 'left' : null;

    if (direction && onStage) {
      event.preventDefault();
      if (mode === 'ready') begin();
      setHeld(direction, 'key:' + event.key.toLowerCase(), true);
      return;
    }
    if (event.repeat) return;

    if (event.key === 'Escape' && mode === 'card') {
      continueRun();
      return;
    }
    if (event.key === 'p' || event.key === 'P') {
      if (mode === 'running') pause();
      else if (mode === 'paused') resume();
      return;
    }
    if (JUMP_KEYS.indexOf(event.key) > -1 && onStage) {
      event.preventDefault();               // no page scroll while playing
      if (mode === 'ready') begin();
      else requestJump();
    }
  });

  document.addEventListener('keyup', function (event) {
    var direction = RIGHT_KEYS.indexOf(event.key) > -1 ? 'right' : LEFT_KEYS.indexOf(event.key) > -1 ? 'left' : null;
    if (direction) setHeld(direction, 'key:' + event.key.toLowerCase(), false);
  });
  window.addEventListener('blur', releaseAll);

  /* On-screen touch controls: hold ◀ / ▶, tap Jump; each finger is tracked */
  touchButtons.forEach(function (button) {
    var action = button.getAttribute('data-touch');

    button.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (mode !== 'running') return;
      try { button.setPointerCapture(event.pointerId); } catch (error) { /* older browsers */ }
      button.classList.add('is-pressed');
      if (action === 'jump') requestJump();
      else setHeld(action, 'pointer:' + event.pointerId, true);
    });

    function release(event) {
      button.classList.remove('is-pressed');
      if (action !== 'jump') setHeld(action, 'pointer:' + event.pointerId, false);
    }
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('contextmenu', function (event) { event.preventDefault(); });

    /* Keyboard activation of a touch button (Enter/Space): a short step or a jump */
    button.addEventListener('click', function (event) {
      if (event.detail !== 0 || mode !== 'running') return;
      if (action === 'jump') { requestJump(); return; }
      setHeld(action, 'click', true);
      window.setTimeout(function () { setHeld(action, 'click', false); }, 350);
    });
  });

  autoRunButton.addEventListener('click', function () {
    setAutoRun(!autoRun, true);
  });

  stage.addEventListener('pointerdown', function (event) {
    if (event.target.closest('.runner__overlay') || event.target.closest('.runner__touch')) return;
    if (mode === 'running') {
      event.preventDefault();
      requestJump();
    }
  });

  pauseButton.addEventListener('click', function () {
    if (mode === 'running') pause();
    else if (mode === 'paused') resume();
  });
  root.querySelector('[data-runner-begin]').addEventListener('click', begin);
  root.querySelector('[data-runner-resume]').addEventListener('click', resume);
  root.querySelector('[data-card-continue]').addEventListener('click', continueRun);
  skipLink.addEventListener('click', showEverything);
  root.querySelector('[data-runner-read]').addEventListener('click', showEverything);
  root.querySelector('[data-runner-again]').addEventListener('click', playAgain);

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { releaseAll(); pause(); }
    else ensureLoop();
  });

  /* Other game modes on the page tell us when we're hidden */
  document.addEventListener('game:modechange', function (event) {
    if (event.detail && event.detail.mode !== 'runner') pause();
    else { resize(); ensureLoop(); }
  });

  /* Init ------------------------------------------------------------------ */
  stage.hidden = false;
  hud.hidden = false;
  allSection.hidden = true;     // without JS the list simply stays visible
  try { setAutoRun(window.sessionStorage.getItem(AUTORUN_KEY) === '1', false); } catch (error) { setAutoRun(false, false); }
  readPalette();
  resetHero();
  resize();
  setMode('ready');
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize', resize);
})();
