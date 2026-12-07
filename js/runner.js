/* Rooftop Run — a night run across Paris-inspired rooftops.
   Canvas scene + an original heroine (hooded jacket, rose scarf, paintbrush).
   World coordinates are "units": the view is always VIEW_H units tall, so the
   game scales with the stage and stays crisp via devicePixelRatio. */
(function () {
  'use strict';

  var root = document.querySelector('[data-runner]');
  if (!root) return;

  var stage = root.querySelector('[data-runner-stage]');
  var canvas = stage.querySelector('canvas');
  var ctx = canvas.getContext('2d');
  var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Config ---------------------------------------------------------------- */
  var VIEW_H = 360;
  var CONFIG = {
    speed: 230,            // units per second
    heroScreenX: 0.3,      // hero sits at 30% of the view width
    calmFactor: 0.7        // reduced motion: everything runs at 70% speed
  };
  var CHECKPOINTS = [3, 7, 11, 15, 19, 23]; // building indices with a rose window
  var LAST = 27;                            // final rooftop, in front of the tower
  var PARALLAX = { stars: 0.02, tower: 0.12, far: 0.25, mid: 0.5 };

  /* Palette: read from css/runner.css tokens ------------------------------- */
  var palette = {};
  function readPalette() {
    var styles = getComputedStyle(root);
    ['sky-top', 'sky-bottom', 'haze', 'far', 'mid', 'facade', 'roof', 'window-off',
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

  function buildingAt(x) {
    for (var i = 0; i < city.length; i++) {
      var b = city[i];
      if (x >= b.x + b.inset && x <= b.x + b.w - b.inset) return b;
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
    render();
  }

  /* State ----------------------------------------------------------------- */
  var hero = { x: 120, y: city[0].roof, vy: 0, phase: 0, scarf: [] };
  var camX = 0;
  var clock = 0;

  for (var s = 0; s < 9; s++) hero.scarf.push({ x: -s * 5, y: 0 });

  function calm() { return motionQuery.matches; }
  function speedFactor() { return calm() ? CONFIG.calmFactor : 1; }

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
    ctx.strokeStyle = palette.far;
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
  function updateScarf(dt) {
    var amp = calm() ? 0.4 : 1;
    var smooth = 1 - Math.pow(0.001, dt);
    for (var i = 1; i < hero.scarf.length; i++) {
      var target = {
        x: -i * 5.4,
        y: Math.sin(clock * 10 - i * 0.9) * i * 0.45 * amp - hero.vy * 0.01 * i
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
    var airborne = Math.abs(hero.vy) > 1;
    var swing = airborne ? 0.5 : Math.sin(hero.phase);
    var lift = airborne ? 0 : Math.abs(Math.cos(hero.phase)) * 1.6;

    ctx.save();
    ctx.translate(x, y - lift);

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
    ctx.rotate(0.12);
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
    var handX = 9 + swing * 6;
    var handY = -22 - Math.abs(swing) * 2;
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

  /* Frame ----------------------------------------------------------------- */
  function render() {
    if (!palette.ink) readPalette();
    ctx.setTransform(view.dpr * view.unit, 0, 0, view.dpr * view.unit, 0, 0);
    drawSky();
    drawTower();
    drawLayer(farLayer, PARALLAX.far, 250, palette.far, null);
    drawLayer(midLayer, PARALLAX.mid, 290, palette.mid, palette['window-on']);
    city.forEach(drawBuilding);
    drawHero();
  }

  function update(dt) {
    var speed = CONFIG.speed * speedFactor();
    clock += dt;
    hero.x += speed * dt;
    hero.phase += speed * dt * 0.085;

    var under = buildingAt(hero.x);
    if (under) hero.y += (under.roof - hero.y) * Math.min(1, dt * 12);
    if (hero.x > city[LAST].x + city[LAST].w * 0.45) hero.x = 120;   // preview loop

    updateScarf(dt);
    var targetCam = hero.x - view.w * CONFIG.heroScreenX;
    camX += (targetCam - camX) * Math.min(1, dt * 6);
    if (hero.x === 120) camX = targetCam;
  }

  var last = null;
  function frame(now) {
    if (last === null) last = now;
    var dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    update(dt);
    render();
    window.requestAnimationFrame(frame);
  }

  readPalette();
  resize();
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize', resize);
  window.requestAnimationFrame(frame);
})();
