/* User interface for the predator–prey encounter simulator (encounter-sim.js). */
(function () {
  "use strict";
  var ES = window.EncounterSim;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- controls ----------
  // [id, param, kind, min, max, step, structural, format]
  var CONTROLS = [
    ["c-nu", "nu", "range", 0, 1.2, 0.05, false, 2],
    ["c-rho", "rho", "range", 0, 2.5, 0.05, false, 2],
    ["c-evasion", "evasion", "select"],
    ["c-protean", "protean", "range", 0, 2, 0.1, false, 1],
    ["c-turnRp", "turnRp", "range", 0, 0.2, 0.01, false, 2],
    ["c-school", "school", "check", 0, 0, 0, true],
    ["c-cohesive", "cohesive", "check"],
    ["c-alarm", "alarm", "check", 0, 0, 0, true],
    ["c-confusion", "confusion", "range", 0, 2, 0.25, false, 2],
    ["c-flash", "flashRadius", "range", 0, 0.5, 0.05, false, 2],
    ["c-refuge", "refugeSlots", "range", 0, 100, 5, false, 0],
    ["c-NZ", "NZ", "range", 1, 60, 1, true, 0],
    ["c-tauH", "tauH", "range", 0, 20, 0.5, false, 1],
    ["c-strike", "strike", "range", 0.1, 1, 0.05, false, 2],
    ["c-turnRz", "turnRz", "range", 0, 1, 0.05, false, 2],
    ["c-gut", "gutCap", "select"],
    ["c-digest", "digestTime", "range", 0, 50, 5, false, 0],
    ["c-density", "density", "log", -2, 0.3, 0.05, true, 3],
    ["c-dims", "dims", "select", 0, 0, 0, true]
  ];

  var PRESETS = {
    baseline: {},
    blind: { rho: 0 },
    early: { rho: 2 },
    fast: { nu: 0.9 },
    refuge: { refugeSlots: 10 },
    school: { school: true },
    confusion: { school: true, confusion: 1, strike: 1 },
    turning: { turnRz: 0.3, turnRp: 0.03 },
    fountain: { evasion: "optimal", turnRz: 0.3, turnRp: 0.03 },
    sated: { gutCap: 3, digestTime: 20 },
    planar: { dims: 2 }
  };
  var LABELS = {
    nu: "escape speed", rho: "flight distance", evasion: "flight rule", protean: "protean",
    turnRp: "prey turn radius", school: "schooling", cohesive: "cohesive flight", alarm: "alarm",
    confusion: "confusion", flashRadius: "flash expansion", refugeSlots: "refuges", NZ: "predators",
    tauH: "handling", strike: "strike success", turnRz: "predator turn radius", gutCap: "gut capacity",
    digestTime: "digestion", density: "density", dims: "space"
  };
  var BASE = { nu: 0.75, rho: 1, evasion: "weighted", protean: 0, turnRp: 0, school: false, cohesive: true,
               alarm: false, confusion: 0, flashRadius: 0, refugeSlots: 0, NZ: 20, tauH: 2, strike: 1,
               turnRz: 0, gutCap: Infinity, digestTime: 0, density: 0.1, dims: 3 };

  var params = {}, k;
  for (k in BASE) params[k] = BASE[k];
  var seed = 1, sim = null, running = true, sweeping = false;

  function fmt(v, d) {
    if (v === Infinity) return "∞";
    if (typeof v === "number") return d === 3 ? (v < 0.1 ? v.toFixed(3) : v < 1 ? v.toFixed(2) : v.toFixed(1)) : v.toFixed(d);
    return v;
  }

  function readControl(c) {
    var el = $(c[0]);
    if (c[2] === "check") return el.checked;
    if (c[2] === "select") {
      if (c[1] === "dims") return +el.value;
      if (c[1] === "gutCap") return el.value === "inf" ? Infinity : +el.value;
      return el.value;
    }
    if (c[2] === "log") return Math.pow(10, +el.value);
    return +el.value;
  }
  function writeControl(c, v) {
    var el = $(c[0]);
    if (c[2] === "check") el.checked = !!v;
    else if (c[2] === "select") el.value = (c[1] === "gutCap" && v === Infinity) ? "inf" : String(v);
    else if (c[2] === "log") el.value = Math.log10(v);
    else el.value = v;
    showValue(c, v);
  }
  function showValue(c, v) {
    var out = $(c[0] + "-v");
    if (!out) return;
    if (c[1] === "rho" && v === 0) out.textContent = "never react";
    else if ((c[1] === "turnRz" || c[1] === "turnRp") && v === 0) out.textContent = "instant";
    else if (c[1] === "refugeSlots" && v === 0) out.textContent = "none";
    else if (c[1] === "digestTime" && v === 0) out.textContent = "instant";
    else out.textContent = fmt(v, c[7]);
  }

  function newSim() {
    var o = {}; for (var key in params) o[key] = params[key];
    o.seed = seed;
    sim = new ES.Sim(o);
    for (var w = 0; w < 200; w++) sim.step();   // short burn-in so the view starts in motion
    sim.resetStats();
  }

  CONTROLS.forEach(function (c) {
    var el = $(c[0]);
    writeControl(c, params[c[1]]);
    el.addEventListener("input", function () {
      var v = readControl(c);
      params[c[1]] = v; showValue(c, v);
      $("c-preset").value = "custom";
      if (c[6]) newSim(); else { sim.p[c[1]] = v; sim.resetStats(); }
    });
  });
  $("c-preset").addEventListener("change", function () {
    var pr = PRESETS[this.value]; if (!pr) return;
    for (var key in BASE) params[key] = BASE[key];
    for (key in pr) params[key] = pr[key];
    CONTROLS.forEach(function (c) { writeControl(c, params[c[1]]); });
    newSim();
  });

  // ---------- animation ----------
  var cv = $("sim-canvas"), ctx = cv.getContext("2d");
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888"; }
  function sizeCanvas(c) {
    var r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  }
  function draw() {
    var W = cv.width, H = cv.height, L = sim.p.L, s = W / L, dpr = window.devicePixelRatio || 1;
    var col = { bg: css("--bg"), prey: css("--accent"), flee: css("--coral"), pred: css("--fg"),
                line: css("--line"), muted: css("--muted") };
    ctx.fillStyle = col.bg; ctx.fillRect(0, 0, W, H);
    var depth = function (z) { return sim.p.dims === 2 ? 1 : 0.35 + 0.65 * (z / L); };
    var i, j, NP = sim.NP, NZ = sim.NZ, xp = sim.xp, xz = sim.xz;
    var pr = Math.max(1.3 * dpr, Math.min(3 * dpr, s * 0.05));
    for (i = 0; i < NP; i++) {
      var x = xp[3 * i] * s, y = xp[3 * i + 1] * s;
      ctx.globalAlpha = depth(xp[3 * i + 2]);
      if (sim.hd[i] > 0) { ctx.strokeStyle = col.muted; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.283); ctx.stroke(); continue; }
      var fleeing = sim.threat[i] > 0 || (sim.fleeNow && sim.fleeNow[i]);
      ctx.fillStyle = fleeing ? col.flee : col.prey;
      ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (j = 0; j < NZ; j++) {
      var zx = xz[3 * j] * s, zy = xz[3 * j + 1] * s, ex = sim.ez[3 * j], ey = sim.ez[3 * j + 1];
      ctx.strokeStyle = col.line; ctx.lineWidth = dpr;
      ctx.beginPath(); ctx.arc(zx, zy, sim.p.R * s, 0, 6.283); ctx.stroke();
      var hn = Math.sqrt(ex * ex + ey * ey) || 1; ex /= hn; ey /= hn;
      var size = 7 * dpr;
      ctx.fillStyle = sim.hz[j] > 0 ? col.muted : col.pred;
      ctx.beginPath();
      ctx.moveTo(zx + ex * size * 1.4, zy + ey * size * 1.4);
      ctx.lineTo(zx - ex * size * 0.8 - ey * size * 0.7, zy - ey * size * 0.8 + ex * size * 0.7);
      ctx.lineTo(zx - ex * size * 0.8 + ey * size * 0.7, zy - ey * size * 0.8 - ex * size * 0.7);
      ctx.closePath(); ctx.fill();
    }
    sim.flashes = sim.flashes.filter(function (f) { return f.age < 18; });
    sim.flashes.forEach(function (f) {
      f.age++;
      ctx.globalAlpha = 1 - f.age / 18;
      ctx.strokeStyle = f.kind === "capture" ? col.flee : col.muted; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(f.x * s, f.y * s, (4 + f.age) * dpr, 0, 6.283); ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  function readouts() {
    var r = sim.summary(), pct = function (v) { return isFinite(v) ? Math.round(100 * v) + "%" : "–"; };
    $("r-f").textContent = r.T > 1 ? r.f.toFixed(3) : "–";
    $("r-p").textContent = pct(r.pCapture);
    $("r-tp").textContent = isFinite(r.tPursuit) ? r.tPursuit.toFixed(2) : "–";
    $("r-beta").textContent = isFinite(r.encounterKernel) && r.T > 5 ? (r.encounterKernel / r.massAction).toFixed(2) : "–";
    $("r-budget").textContent = pct(r.fracSearch) + " / " + pct(r.fracPursuit) + " / " + pct(r.fracHandle);
    $("r-flee").textContent = pct(r.preyFleeing);
    $("r-cap").textContent = r.captures + (r.misses ? " (" + r.misses + " missed)" : "");
    $("r-T").textContent = r.T.toFixed(0);
    $("r-n").textContent = sim.NP + " prey, " + sim.NZ + " predators";
  }
  var frame = 0;
  function loop() {
    if (running && !sweeping) {
      var spf = +$("c-speed").value;
      for (var k2 = 0; k2 < spf; k2++) sim.step();
    }
    if (!sweeping) { draw(); if (frame++ % 8 === 0) readouts(); }
    requestAnimationFrame(loop);
  }
  $("b-play").addEventListener("click", function () {
    running = !running; this.textContent = running ? "Pause" : "Play";
  });
  $("b-reset").addEventListener("click", function () { newSim(); });
  $("b-seed").addEventListener("click", function () { seed = 1 + Math.floor(Math.random() * 1e6); newSim(); });
  window.addEventListener("resize", function () { sizeCanvas(cv); sizeCanvas(fc); plot(); });

  // ---------- functional-response sweep ----------
  var fc = $("fr-canvas"), fctx = fc.getContext("2d"), curves = [];
  var PALETTE = ["#0d8794", "#dd6a44", "#0e4d64", "#c9a227", "#8e5bb5", "#3e9d58"];
  var DENS = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2];

  function describe() {
    var parts = [];
    for (var key in BASE) {
      if (key === "density") continue;
      var a = params[key], b = BASE[key];
      if (a !== b) parts.push(LABELS[key] + " " + (typeof a === "boolean" ? (a ? "on" : "off") : (a === Infinity ? "∞" : a)));
    }
    return parts.length ? parts.join(", ") : "baseline";
  }

  function sweep() {
    if (sweeping) return;
    sweeping = true;
    $("b-sweep").disabled = true;
    var T = +$("c-sweepT").value, idx = 0, out = [], cur = null, steps = 0, burn = 400;
    var total = DENS.length, nsteps = Math.round(T / 0.025);
    function chunk() {
      var t0 = performance.now();
      while (performance.now() - t0 < 30) {
        if (!cur) {
          var o = {}; for (var key in params) o[key] = params[key];
          o.density = DENS[idx]; o.seed = seed + 101 * idx;
          cur = new ES.Sim(o); steps = 0;
        }
        cur.step(); steps++;
        if (steps === burn) cur.resetStats();
        if (steps === burn + nsteps) {
          out.push({ n: cur.summary().n, f: cur.summary().f }); cur = null; idx++;
          $("fr-progress").style.width = (100 * idx / total) + "%";
          if (idx === total) return finish();
        }
      }
      $("fr-status").textContent = "Running density " + (idx + 1) + " of " + total + "…";
      setTimeout(chunk, 0);
    }
    function finish() {
      var fit = ES.fitTypeII(out.map(function (q) { return q.n; }), out.map(function (q) { return q.f; }));
      curves.push({ pts: out, a: fit.a, h: fit.h, label: describe(), color: PALETTE[curves.length % PALETTE.length] });
      if (curves.length > 6) curves.shift();
      sweeping = false; $("b-sweep").disabled = false;
      $("fr-status").textContent = "Done. Change a setting and run again to compare.";
      plot(); table();
    }
    $("fr-progress").style.width = "0%";
    chunk();
  }
  function plot() {
    var W = fc.width, H = fc.height, dpr = window.devicePixelRatio || 1;
    var m = { l: 58 * dpr, r: 14 * dpr, t: 14 * dpr, b: 44 * dpr };
    fctx.fillStyle = css("--bg"); fctx.fillRect(0, 0, W, H);
    var fmax = 0.05;
    curves.forEach(function (c) { c.pts.forEach(function (q) { fmax = Math.max(fmax, q.f); }); });
    fmax *= 1.1;
    var lx0 = Math.log10(0.008), lx1 = Math.log10(2.5);
    var X = function (n) { return m.l + (Math.log10(n) - lx0) / (lx1 - lx0) * (W - m.l - m.r); };
    var Y = function (f) { return H - m.b - f / fmax * (H - m.t - m.b); };
    fctx.strokeStyle = css("--line"); fctx.fillStyle = css("--muted"); fctx.lineWidth = dpr;
    fctx.font = (11 * dpr) + "px Inter, system-ui, sans-serif";
    [0.01, 0.1, 1].forEach(function (n) {
      fctx.beginPath(); fctx.moveTo(X(n), m.t); fctx.lineTo(X(n), H - m.b); fctx.stroke();
      fctx.textAlign = "center"; fctx.fillText(String(n), X(n), H - m.b + 16 * dpr);
    });
    for (var g = 0; g <= 4; g++) {
      var fv = fmax * g / 4;
      fctx.beginPath(); fctx.moveTo(m.l, Y(fv)); fctx.lineTo(W - m.r, Y(fv)); fctx.stroke();
      fctx.textAlign = "right"; fctx.fillText(fv.toFixed(2), m.l - 6 * dpr, Y(fv) + 4 * dpr);
    }
    fctx.textAlign = "center";
    fctx.fillText("prey density (per detection-radius volume, log scale)", (m.l + W - m.r) / 2, H - 10 * dpr);
    fctx.save(); fctx.translate(14 * dpr, (m.t + H - m.b) / 2); fctx.rotate(-Math.PI / 2);
    fctx.fillText("captures per predator per time unit", 0, 0); fctx.restore();
    curves.forEach(function (c) {
      fctx.strokeStyle = c.color; fctx.fillStyle = c.color; fctx.lineWidth = 2 * dpr;
      fctx.beginPath();
      for (var s2 = 0; s2 <= 80; s2++) {
        var n = Math.pow(10, lx0 + (lx1 - lx0) * s2 / 80), f = c.a * n / (1 + c.a * c.h * n);
        if (s2 === 0) fctx.moveTo(X(n), Y(f)); else fctx.lineTo(X(n), Y(f));
      }
      fctx.stroke();
      c.pts.forEach(function (q) { fctx.beginPath(); fctx.arc(X(q.n), Y(q.f), 3.5 * dpr, 0, 6.283); fctx.fill(); });
    });
    if (!curves.length) {
      fctx.fillStyle = css("--muted"); fctx.textAlign = "center";
      fctx.fillText("Run a density sweep to draw a functional response", W / 2, H / 2);
    }
  }
  function table() {
    var tb = $("fr-rows"); tb.innerHTML = "";
    curves.slice().reverse().forEach(function (c) {
      var tr = document.createElement("tr");
      tr.innerHTML = '<td><i style="background:' + c.color + '"></i></td><td>' + c.label +
        '</td><td class="num">' + c.a.toFixed(2) + '</td><td class="num">' + c.h.toFixed(1) +
        '</td><td class="num">' + (1 / c.h).toFixed(3) + "</td>";
      tb.appendChild(tr);
    });
  }
  $("b-sweep").addEventListener("click", sweep);
  $("b-clear").addEventListener("click", function () { curves = []; plot(); table(); });

  sizeCanvas(cv); sizeCanvas(fc);
  newSim(); plot(); loop();
})();
