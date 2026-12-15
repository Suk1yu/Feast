/* Loading screen RM Megafest: hologram putih. Logo 3D terbentuk bertahap mengikuti progres render:
   logo digembungkan jadi 3D lalu digambar sebagai irisan garis horizontal (seperti pindaian hologram);
   bidang pindai naik dari bawah ke atas sesuai progres, di baliknya logo menjadi utuh.
   API: RMLoader.start() | setProgress(0..1) | finish(callback) | hideNow() | state()
   Kontrol seperti denah: seret = putar, scroll / cubit = zoom, klik kanan atau dua jari = geser, klik 2x = reset. */
(function () {
  'use strict';
  var root = document.getElementById('load'), cv = document.getElementById('lc'), hint = document.getElementById('lh');
  if (!root || !cv || !cv.getContext) {
    window.RMLoader = {
      start: function () { if (root) root.hidden = false; },
      setProgress: function () {},
      finish: function (cb) { if (root) root.hidden = true; if (cb) cb(); },
      hideNow: function () { if (root) root.hidden = true; },
      state: function () { return null; }
    };
    return;
  }
  var ctx = cv.getContext('2d');
  var LOGO_SRC = 'logo_loading.webp', ZMIN = 0.5, ZMAX = 4, PITCH_MAX = 1.4;
  var BW = 0.2;                       /* lebar pita pembentukan (bagian dari tinggi logo) */
  var LVA = [0.34, 0.6, 0.95];        /* terang garis menurut kecerahan logo asli (gelap / sedang / terang) */
  var GHOST = 0.08;                   /* bayangan samar bentuk logo yang belum terbentuk */
  var FORM_EXP = 1.94;                /* pembentukan lebih cepat dari progres: 30% progres = separuh logo */
  var lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  var W = 0, H = 0, dpr = 1, lod = 0, dts = [], G = null, px = null, pz = null, segs = [], segRv = null, bk = [], i0;
  var lay = {cx: 0, cy: 0, D: 1000, T: 30, w: 0, h: 0, ry: 3};
  var progress = 0, shown = 0, finished = false, active = false, fading = false, holdSet = false, lastF = 0;
  var raf = 0, last = 0, tStart = 0, finAt = 0, nFrames = 0, timers = [], onDone = null, rt = 0, sumX = 0, cntX = 0, PX = 0, PY = 0;
  var mouse = {x: -9999, y: -9999, touch: false};
  var view = {yaw: 0, pitch: 0, zoom: 1, px: 0, py: 0}, goal = {yaw: 0, pitch: 0, zoom: 1, px: 0, py: 0};
  var coast = {yaw: 0, pitch: 0}, lastAct = 0, autoK = 0, dragging = false, ptrs = {}, nPtr = 0, pinch = null, tap = null;
  var gl = {on: false, next: 2500, y0: 0, y1: 0, dx: 0, end: 0}, beams = null;
  var img = new Image(), imgOk = false;
  for (i0 = 0; i0 <= 20; i0++) bk.push([]);
  img.onload = function () { imgOk = true; if (active) resize(); };
  img.src = LOGO_SRC;
  if (hint) hint.textContent = coarse ? 'Geser putar · cubit zoom · ketuk 2x reset' : 'Seret untuk memutar · scroll untuk zoom · klik 2x untuk reset';
  cv.style.cursor = 'grab';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function clearTimers() { for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]); timers = []; }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.5 : 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
  }

  /* jarak tiap piksel opak ke tepi (chamfer 3-4), dipakai untuk menggembungkan logo jadi 3D */
  function edgeDist(mask, w, h) {
    var INF = 30000, d = new Float32Array(w * h), i, x, y, v;
    for (i = 0; i < d.length; i++) d[i] = mask[i] ? INF : 0;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      i = y * w + x; if (!d[i]) continue; v = d[i];
      v = Math.min(v, x > 0 ? d[i - 1] + 3 : 3);
      v = Math.min(v, y > 0 ? d[i - w] + 3 : 3);
      v = Math.min(v, x > 0 && y > 0 ? d[i - w - 1] + 4 : 4);
      v = Math.min(v, x < w - 1 && y > 0 ? d[i - w + 1] + 4 : 4);
      d[i] = v;
    }
    for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) {
      i = y * w + x; if (!d[i]) continue; v = d[i];
      v = Math.min(v, x < w - 1 ? d[i + 1] + 3 : 3);
      v = Math.min(v, y < h - 1 ? d[i + w] + 3 : 3);
      v = Math.min(v, x < w - 1 && y < h - 1 ? d[i + w + 1] + 4 : 4);
      v = Math.min(v, x > 0 && y < h - 1 ? d[i + w - 1] + 4 : 4);
      d[i] = v;
    }
    return d;
  }

  /* tata letak + olah logo: topeng, jarak ke tepi, kecerahan; lalu bentuk irisan garisnya */
  function build() {
    var w = 0, h = 0, s;
    if (imgOk) {
      s = Math.min(Math.min(W * 0.8, 640) / img.naturalWidth, (H * 0.5) / img.naturalHeight);
      w = Math.round(img.naturalWidth * s); h = Math.round(img.naturalHeight * s);
    }
    lay.cx = W / 2; lay.cy = H * 0.47; lay.w = w; lay.h = h;
    G = null; segs = []; px = pz = segRv = null; beams = null;
    if (!imgOk || w < 4 || h < 4) return;
    var R = Math.max(w, h) * 0.075, base = 2;       /* R = kedalaman gembung maksimum (px) */
    lay.T = base + R; lay.D = Math.max(w, h) * 2.8;
    var off = document.createElement('canvas'); off.width = w; off.height = h;
    var c = off.getContext('2d', {willReadFrequently: true});
    c.drawImage(img, 0, 0, w, h);
    var d = c.getImageData(0, 0, w, h).data, mask = new Uint8Array(w * h), lum = new Uint8Array(w * h), i;
    for (i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 60) { mask[i >> 2] = 1; lum[i >> 2] = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) | 0; }
    }
    G = {w: w, h: h, R: R, base: base, mask: mask, dist: edgeDist(mask, w, h), lum: lum};
    geo();
  }

  /* irisan garis: tiap baris logo jadi beberapa ruas, masing-masing di permukaan depan dan belakang logo 3D */
  function geo() {
    segs = []; px = pz = segRv = null;
    if (!G) return;
    var w = G.w, h = G.h, R = G.R, base = G.base, mask = G.mask, dist = G.dist, lum = G.lum;
    var nr = [(W < 600 || lowEnd) ? 96 : 128, 56, 36][lod], sx = [6, 8, 11][lod], ry = h / nr;
    var X = [], Z = [], r, y, py, x, xa, xb, np, j, xx, q, dd, l, pls, sm, a, b, c2, s0, e, lv, n0;
    lay.ry = ry;
    for (r = 0; r < nr; r++) {
      y = (r + 0.5) * ry; py = Math.min(h - 1, y | 0); x = 0;
      while (x < w) {
        while (x < w && !mask[py * w + x]) x++;
        if (x >= w) break;
        xa = x; while (x < w && mask[py * w + x]) x++;
        xb = x - 1;
        np = Math.max(2, Math.ceil((xb - xa) / sx) + 1);
        pls = []; var xs = [], zs = [];
        for (j = 0; j < np; j++) {
          xx = xa + (xb - xa) * j / (np - 1); q = py * w + Math.round(xx);
          dd = Math.max(0, dist[q] / 3 - 0.5);
          xs.push(xx - w / 2); zs.push(base + (dd < R ? Math.sqrt(dd * (2 * R - dd)) : R));
          l = lum[q]; pls.push(l < 82 ? 0 : l < 158 ? 1 : 2);
        }
        sm = pls.slice();
        for (j = 1; j < np - 1; j++) { a = pls[j - 1]; b = pls[j]; c2 = pls[j + 1]; sm[j] = a + b + c2 - Math.min(a, b, c2) - Math.max(a, b, c2); }
        s0 = 0;
        for (j = 1; j <= np; j++) {
          if (j === np || sm[j] !== sm[s0]) {
            e = j === np ? np - 1 : j;
            if (e - s0 < 1) s0 = Math.max(0, e - 1);
            lv = sm[s0]; n0 = X.length;
            for (q = s0; q <= e; q++) { X.push(xs[q]); Z.push(zs[q]); }
            segs.push({s: n0, n: e - s0 + 1, lv: lv, hy: y - h / 2, hb: 1 - y / h, r: r});
            s0 = j;
          }
        }
      }
    }
    px = new Float32Array(X); pz = new Float32Array(Z); segRv = new Float32Array(segs.length);
  }

  /* glitch singkat: satu pita horizontal bergeser sedikit */
  function holoGlitch(now) {
    if (reduce) return;
    if (!gl.on && now > gl.next) {
      gl.on = true; gl.end = now + 90 + Math.random() * 110; gl.y0 = (Math.random() - 0.5) * lay.h; gl.y1 = gl.y0 + lay.h * (0.05 + Math.random() * 0.1);
      gl.dx = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 6);
    } else if (gl.on && now > gl.end) { gl.on = false; gl.next = now + 1800 + Math.random() * 3200; }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = last ? Math.min(now - last, 100) : 16; last = now;
    var f16 = dt / 16.7;
    nFrames++;
    /* ukur kelancaran (median, kebal terhadap kedutan sesaat): lambat -> irisan garis dikurangi */
    if ((nFrames > 30 && nFrames <= 110) || (nFrames > 140 && nFrames <= 220)) dts.push(dt);
    if (nFrames === 110 || nFrames === 220) {
      dts.sort(function (a, b) { return a - b; }); var md = dts[dts.length >> 1] || 0; dts = [];
      if (nFrames === 110 && lod === 0 && md > 30) { lod = 1; geo(); }
      else if (nFrames === 220 && lod === 1 && md > 45) { lod = 2; geo(); }
    }

    /* progres: ikut nilai asli; kalau belum ada kabar, merayap pelan sampai 30% supaya tidak diam */
    var soft = finished ? 1 : Math.min(0.3, (1 - Math.exp(-(now - tStart) / 7000)) * 0.3);
    var tgt = Math.max(progress, soft);
    shown += (tgt - shown) * (1 - Math.pow(0.93, f16));
    if (finished && !fading && !holdSet && (shown > 0.985 || now - finAt > 1600)) {
      holdSet = true; timers.push(setTimeout(fade, 350));
    }
    var f = 1 - Math.pow(1 - clamp(shown, 0, 1), FORM_EXP); lastF = f;

    /* kamera orbit: lepas jari tetap meluncur sebentar (inersia), diam lama = ayunan pelan */
    if (!dragging && (coast.yaw || coast.pitch)) {
      goal.yaw += coast.yaw * f16; goal.pitch = clamp(goal.pitch + coast.pitch * f16, -PITCH_MAX, PITCH_MAX);
      var dc = Math.pow(0.88, f16); coast.yaw *= dc; coast.pitch *= dc;
      if (Math.abs(coast.yaw) < 0.00005) coast.yaw = 0;
      if (Math.abs(coast.pitch) < 0.00005) coast.pitch = 0;
    }
    var kk = 1 - Math.pow(0.84, f16);
    view.yaw += (goal.yaw - view.yaw) * kk; view.pitch += (goal.pitch - view.pitch) * kk;
    view.zoom += (goal.zoom - view.zoom) * kk; view.px += (goal.px - view.px) * kk; view.py += (goal.py - view.py) * kk;
    autoK += (((now - lastAct > 2500 && !dragging && !reduce) ? 1 : 0) - autoK) * (1 - Math.pow(0.96, f16));
    var yaw = view.yaw + Math.sin(now / 1800) * 0.3 * autoK, pitch = view.pitch + Math.sin(now / 2600 + 1) * 0.07 * autoK;
    var cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    var zm = view.zoom, D = lay.D, T = lay.T, ox = lay.cx + view.px, oy = lay.cy + view.py, big = D / 2.8;
    var fl = reduce ? 1 : 1 + (Math.random() - 0.5) * 0.08, lite = W < 600 || lowEnd;
    holoGlitch(now);

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = lite ? 'source-over' : 'lighter';   /* HP / perangkat lemah: tanpa pencampuran aditif, lebih ringan */
    /* cahaya putih lembut di belakang logo, makin kuat seiring logo terbentuk */
    var gR = big * 0.85, gg = ctx.createRadialGradient(ox, oy, 0, ox, oy, gR);
    gg.addColorStop(0, 'rgba(255,255,255,' + (0.02 + 0.07 * f).toFixed(3) + ')'); gg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 1; ctx.fillStyle = gg; ctx.fillRect(ox - gR, oy - gR, 2 * gR, 2 * gR);

    var n = segs.length, i, j, b, sg, rv, q, a, m, xm, zm0, z1, z2, sh, al, bi, shell, L, e, ei, yy, be, spr, gx, xw, zw, x1, y2, k, X, Y, h2 = lay.h / 2;
    if (n) {
      /* lewat 1: seberapa terbentuk tiap ruas (dari bawah ke atas), lalu kelompokkan menurut terang akhirnya */
      for (b = 0; b <= 20; b++) bk[b].length = 0;
      for (i = 0; i < n; i++) {
        sg = segs[i];
        rv = (f * (1 + BW) - sg.hb) / BW; rv = rv < 0 ? 0 : rv > 1 ? 1 : rv; segRv[i] = rv;
        q = rv * rv * (3 - 2 * rv);
        a = LVA[sg.lv] * (GHOST + (1 - GHOST) * q); if (rv > 0 && rv < 1) a *= 1 + (1 - rv) * 1.3;
        m = sg.s + (sg.n >> 1); xm = px[m]; zm0 = pz[m];
        for (shell = 0; shell < 2; shell++) {
          if (shell && (sg.r & 1)) continue;   /* permukaan belakang hanya di baris genap */
          z1 = xm * sn + (shell ? zm0 : -zm0) * cs; z2 = sg.hy * sp + z1 * cp;
          sh = 0.68 - 0.32 * z2 / T; sh = sh < 0.35 ? 0.35 : sh > 1 ? 1 : sh;
          al = a * sh * fl * (lite ? 1.3 : 1); bi = (al * 20 + 0.5) | 0; if (bi > 20) bi = 20;
          if (bi > 0) bk[bi].push(i * 2 + shell);
        }
      }
      /* lewat 2: proyeksi 3D dan gambar per kelompok terang (satu goresan per kelompok) */
      var lw = (lite ? 1.35 : 1.15) * Math.pow(zm, 0.6);
      sumX = 0; cntX = 0;
      ctx.lineJoin = 'miter'; ctx.lineCap = 'square'; ctx.strokeStyle = '#fff';
      for (b = 1; b <= 20; b++) {
        L = bk[b]; if (!L.length) continue;
        ctx.beginPath();
        for (e = 0; e < L.length; e++) {
          ei = L[e]; sg = segs[ei >> 1]; shell = ei & 1; rv = segRv[ei >> 1];
          /* gerak 'menyusun' hanya di dalam bidang logo dan hanya pada pita pembentukan; tidak ada geser ke kedalaman,
             supaya dilihat dari samping / belakang logo tetap tegak lurus */
          be = Math.sin(rv * 3.1416);
          yy = sg.hy + (shell ? lay.ry * 0.5 : 0) + be * lay.h * 0.012; spr = 1 + be * 0.04;
          gx = (gl.on && sg.hy > gl.y0 && sg.hy < gl.y1) ? gl.dx : 0;
          for (j = 0; j < sg.n; j++) {
            xw = px[sg.s + j] * spr; zw = shell ? pz[sg.s + j] : -pz[sg.s + j];
            x1 = xw * cs - zw * sn; z1 = xw * sn + zw * cs; y2 = yy * cp - z1 * sp; z2 = yy * sp + z1 * cp;
            k = D / Math.max(D * 0.25, D + z2); X = ox + zm * k * x1 + gx; Y = oy + zm * k * y2;
            if (j === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
            if (!shell) { sumX += X; cntX++; }
          }
        }
        ctx.lineWidth = lw; ctx.globalAlpha = b / 20; ctx.stroke();
      }
    }

    /* bidang pindai: garis terang yang naik dari dasar logo, dan garis-garis cahaya dari tiga titik jauh yang menuju ke sana */
    var hbF = f * (1 + BW), pfade = clamp((1 + BW + 0.02 - hbF) / 0.24, 0, 1);
    if (lay.h && pfade > 0.01) {
      var hyF = h2 - Math.min(hbF, 1.02) * lay.h, hw = lay.w / 2 * 1.08, ax, ay, bx, by;
      proj(-hw, hyF, 0); ax = PX; ay = PY; proj(hw, hyF, 0); bx = PX; by = PY;
      var sg2 = ctx.createLinearGradient(ax, ay, bx, by);
      sg2.addColorStop(0, 'rgba(255,255,255,0)'); sg2.addColorStop(0.5, 'rgba(255,255,255,' + (lite ? 1 : 0.85) + ')'); sg2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = sg2; ctx.lineCap = 'butt';
      ctx.lineWidth = 1.6; ctx.globalAlpha = fl * pfade; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      var an = [[lay.cx - W * 0.62, lay.cy - big * 0.35], [lay.cx + W * 0.62, lay.cy - big * 0.35], [lay.cx, lay.cy - big * 1.0]];
      var per = (W < 600 || lowEnd) ? 7 : 10, bm = (1 - 0.85 * f) * Math.min(1, (now - tStart) / 500), t, hh;
      if (!beams) { beams = []; for (i = 0; i < 3; i++) for (j = 0; j < per; j++) beams.push({a: i, per: 700 + Math.random() * 900, ph: Math.random()}); }
      ctx.lineWidth = 0.7; ctx.strokeStyle = '#fff';
      for (i = 0; i < beams.length; i++) {
        b = beams[i]; t = now / b.per + b.ph; k = t | 0; t -= k;
        al = Math.sin(t * 3.1416) * (lite ? 0.28 : 0.22) * bm; if (al < 0.01) continue;
        hh = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; hh = (hh % 1 + 1) % 1;
        proj((hh - 0.5) * lay.w * 0.9, hyF, 0);
        ctx.globalAlpha = al; ctx.beginPath(); ctx.moveTo(an[b.a][0], an[b.a][1]); ctx.lineTo(PX, PY); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;

    /* untuk uji: posisi rata-rata permukaan depan */
    lay.dbgX = cntX ? sumX / cntX : lay.cx + view.px;

    function proj(x, y, z) {
      var xa = x * cs - z * sn, za = x * sn + z * cs, ya = y * cp - za * sp, zb = y * sp + za * cp, kq = D / Math.max(D * 0.25, D + zb);
      PX = ox + zm * kq * xa; PY = oy + zm * kq * ya;
    }
  }

  function loop() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  function fade() {
    if (fading || !active) return;
    fading = true; root.classList.add('hide');
    timers.push(setTimeout(end, 780));
  }
  function end() {
    clearTimers(); stopLoop(); root.hidden = true; active = false; fading = false;
    segs = []; px = pz = segRv = null; G = null; beams = null; ptrs = {}; nPtr = 0; pinch = null; dragging = false; cv.width = 0; cv.height = 0;
    var cb = onDone; onDone = null;
    if (cb) { try { cb(); } catch (e) { console.error(e); } }
  }

  function resetView() {
    goal.yaw = Math.round(view.yaw / 6.2832) * 6.2832; goal.pitch = 0; goal.zoom = 1; goal.px = 0; goal.py = 0;
    coast.yaw = coast.pitch = 0;
  }

  function start() {
    if (active && !finished) return;
    clearTimers(); finished = false; fading = false; holdSet = false; onDone = null; active = true;
    progress = 0; shown = 0; nFrames = 0; segs = []; beams = null;
    view.yaw = view.pitch = view.px = view.py = 0; view.zoom = 1; resetView(); goal.yaw = 0; lastAct = 0; autoK = 0;
    ptrs = {}; nPtr = 0; pinch = null; dragging = false; cv.style.cursor = 'grab';
    root.classList.remove('hide'); root.hidden = false; tStart = performance.now();
    resize(); loop();
  }
  function setProgress(v) { if (active && !finished) progress = Math.max(progress, Math.min(1, +v || 0)); }
  function finish(cb) {
    if (!active) { if (cb) cb(); return; }
    if (finished) { if (cb) onDone = cb; return; }
    finished = true; progress = 1; onDone = cb || null; finAt = performance.now();
    timers.push(setTimeout(fade, 2800)); /* jaring pengaman kalau animasi macet */
  }
  function hideNow() {
    clearTimers(); stopLoop(); root.hidden = true; active = false; finished = false; fading = false; onDone = null;
    ptrs = {}; nPtr = 0; pinch = null; dragging = false;
  }

  /* ---------- kontrol sentuh / mouse ---------- */
  function startPinch() {
    var ids = Object.keys(ptrs), a = ptrs[ids[0]], b = ptrs[ids[1]];
    pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), zoom: goal.zoom, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, px: goal.px, py: goal.py};
  }
  cv.addEventListener('pointerdown', function (e) {
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    var now = performance.now();
    ptrs[e.pointerId] = {x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now, t0: now, btn: e.button};
    nPtr = Object.keys(ptrs).length; lastAct = now; coast.yaw = coast.pitch = 0;
    if (nPtr === 2) startPinch();
    dragging = true; mouse.x = mouse.y = -9999; cv.style.cursor = 'grabbing';
  });
  cv.addEventListener('pointermove', function (e) {
    var p = ptrs[e.pointerId];
    if (!p) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.touch = e.pointerType === 'touch'; return; }
    var now = performance.now(), dx = e.clientX - p.x, dy = e.clientY - p.y, dtm = Math.max(1, now - p.t);
    p.x = e.clientX; p.y = e.clientY; p.t = now; lastAct = now;
    if (nPtr >= 2 && pinch) {
      var ids = Object.keys(ptrs), a = ptrs[ids[0]], b = ptrs[ids[1]];
      var d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      goal.zoom = clamp(pinch.zoom * d / Math.max(10, pinch.d), ZMIN, ZMAX);
      goal.px = pinch.px + (cx - pinch.cx); goal.py = pinch.py + (cy - pinch.cy);
    } else if (p.btn === 2 || p.btn === 1) {
      goal.px += dx; goal.py += dy;
    } else {
      var kx = 0.0085, vy = dx * kx, vp = dy * kx;
      goal.yaw += vy; goal.pitch = clamp(goal.pitch + vp, -PITCH_MAX, PITCH_MAX);
      coast.yaw = clamp(0.5 * coast.yaw + 0.5 * vy * 16.7 / dtm, -0.05, 0.05); coast.pitch = clamp(0.5 * coast.pitch + 0.5 * vp * 16.7 / dtm, -0.05, 0.05);
    }
  });
  function pend(e) {
    var p = ptrs[e.pointerId]; if (!p) return;
    var now = performance.now(), moved = Math.hypot(p.x - p.x0, p.y - p.y0);
    delete ptrs[e.pointerId]; nPtr = Object.keys(ptrs).length; pinch = null;
    if (nPtr === 2) startPinch();
    if (nPtr === 0) { dragging = false; cv.style.cursor = 'grab'; }
    if (now - p.t > 90) coast.yaw = coast.pitch = 0;      /* berhenti dulu sebelum lepas = tidak meluncur */
    if (e.type === 'pointerup' && moved < 8 && now - p.t0 < 300) {   /* ketukan; dua kali cepat = reset tampilan */
      if (tap && now - tap.t < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 28) { resetView(); tap = null; }
      else tap = {t: now, x: e.clientX, y: e.clientY};
    }
  }
  cv.addEventListener('pointerup', pend); cv.addEventListener('pointercancel', pend);
  cv.addEventListener('pointerleave', function (e) { if (!ptrs[e.pointerId]) mouse.x = mouse.y = -9999; });
  cv.addEventListener('wheel', function (e) {
    e.preventDefault(); lastAct = performance.now();
    goal.zoom = clamp(goal.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)), ZMIN, ZMAX);
  }, {passive: false});
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('resize', function () { if (!active) return; clearTimeout(rt); rt = setTimeout(resize, 160); });
  window.addEventListener('blur', function () { mouse.x = mouse.y = -9999; });

  window.RMLoader = {
    start: start, setProgress: setProgress, finish: finish, hideNow: hideNow,
    state: function () {
      return {yaw: goal.yaw, pitch: goal.pitch, zoom: goal.zoom, px: goal.px, py: goal.py, parts: segs.length, segs: segs.length, active: active, lod: lod, dot: 0, skala: 1, f: lastF, shown: shown, depanX: lay.dbgX ? lay.dbgX - lay.cx - view.px : 0};
    }
  };
  start();
})();
