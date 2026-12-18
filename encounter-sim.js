/* Predator–prey encounter simulator.
 * A browser port of the rules of EncounterABM (github.com/mattwoodstock/EncounterRates).
 * Lengths are in predator detection distances (R); time is in time units (the time a predator
 * takes to swim one detection distance at pursuit speed). For exploration and teaching:
 * published results come from the Julia package.
 */
(function (global) {
  "use strict";

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeRng(seed) {
    var u = mulberry32(seed >>> 0), spare = null;
    u.normal = function () {
      if (spare !== null) { var s = spare; spare = null; return s; }
      var a, b, r;
      do { a = 2 * u() - 1; b = 2 * u() - 1; r = a * a + b * b; } while (r >= 1 || r === 0);
      var f = Math.sqrt(-2 * Math.log(r) / r); spare = b * f; return a * f;
    };
    return u;
  }

  // Parameters (names follow the Julia model). Off-values switch a mechanism off.
  var DEFAULTS = {
    L: 10, NZ: 20, density: 0.1, dims: 3, seed: 1, dt: 0.025,
    // predators
    uz: 1, uzCruise: 1, tauZ: 5, R: 1, pursuit: true, intercept: false,
    burstZ: Infinity, restZ: 0, turnRz: 0, rc: 0.05, tauH: 2, swept: true,
    strike: 1, restMiss: 0, gutCap: Infinity, digestTime: 0,
    // prey
    nu: 0.75, nuCruise: -1, tauP: 5, rho: 1, evasion: "weighted", reactDelay: 0, protean: 0,
    burstP: Infinity, restP: 0, turnRp: 0,
    vigG: 0, vigR: 0.4, vigTau: 1,
    refugeSlots: 0, refugeFrac: 0, refugeTime: 5,
    school: false, cohesive: true, rRep: 0.05, rOri: 0.15, rAtt: 0.4,
    alarm: false, alarmMemory: 0.5, confusion: 0, confusionRadius: 0.3, flashRadius: 0,
    // design
    replacePrey: true, frac2: 0, searchImage: 1
  };

  // per-agent arrays: [name, width, type]
  var PRED_ARRAYS = [["xz", 3], ["ez", 3], ["vz", 3], ["ezo", 3], ["gz", 3], ["ezh", 3], ["hz", 1], ["zr", 1],
                     ["zb", 1], ["gut", 1], ["epT0", 1], ["epOn", 1, "u8"], ["simg", 1, "i32"],
                     ["epAct", 1, "u8"], ["tgt", 1, "i32"]];
  var PREY_ARRAYS = [["xp", 3], ["ep", 3], ["vp", 3], ["epo", 3], ["gp", 3], ["epPrev", 3], ["hd", 1],
                     ["threat", 1], ["pb", 1], ["pr", 1], ["ageNow", 1], ["agePrev", 1], ["capBy", 1, "i32"],
                     ["fleeNow", 1, "u8"], ["fleePrev", 1, "u8"], ["vig", 1, "u8"], ["ptype", 1, "u8"],
                     ["cnext", 1, "i32"]];
  function alloc(type, n) { return type === "u8" ? new Uint8Array(n) : type === "i32" ? new Int32Array(n) : new Float64Array(n); }

  function Sim(opts) {
    var p = {}, k;
    for (k in DEFAULTS) p[k] = DEFAULTS[k];
    for (k in opts) if (opts[k] !== undefined) p[k] = opts[k];
    this.p = p;
    this.reset();
  }

  Sim.prototype.volume = function () { return Math.pow(this.p.L, this.p.dims === 2 ? 2 : 3); };

  Sim.prototype.reset = function () {
    var p = this.p, i, j, self = this;
    this.rng = makeRng(p.seed * 7919 + 13);
    this.NZ = Math.max(0, Math.round(p.NZ));
    this.NP = Math.max(0, Math.round(p.density * this.volume()));
    PRED_ARRAYS.forEach(function (a) { self[a[0]] = alloc(a[2], a[1] * self.NZ); });
    PREY_ARRAYS.forEach(function (a) { self[a[0]] = alloc(a[2], a[1] * self.NP); });
    for (j = 0; j < this.NZ; j++) this.initPredator(j);
    var n2 = Math.round(p.frac2 * this.NP);
    for (i = 0; i < this.NP; i++) this.initPrey(i, i >= this.NP - n2 ? 2 : 1);
    if (p.searchImage < 1 && n2 > 0)                 // first search image by availability
      for (j = 0; j < this.NZ; j++) this.simg[j] = this.rng() < n2 / this.NP ? 2 : 1;
    this.t = 0; this.flashes = [];
    this.resetStats();
  };
  Sim.prototype.initPredator = function (j, x, y) {
    this.place(this.xz, j, x, y); this.randdir(this.ez, j);
    this.copy3(this.gz, j, this.ez, j); this.copy3(this.ezh, j, this.ez, j); this.simg[j] = 1;
  };
  Sim.prototype.initPrey = function (i, type, x, y) {
    this.place(this.xp, i, x, y); this.randdir(this.ep, i); this.copy3(this.gp, i, this.ep, i);
    this.vig[i] = 1; this.ptype[i] = type || 1; this.ageNow[i] = this.agePrev[i] = Infinity;
  };
  Sim.prototype.resetStats = function () {
    // activeEp/activeSucc: chases in which the predator actually pursued (a resting predator
    // that merely has prey within R is not chasing); lost: chases that ended because another
    // predator caught the target first
    this.st = { T: 0, captures: 0, captures2: 0, misses: 0, episodes: 0, successes: 0, tEpisode: 0,
                activeEp: 0, activeSucc: 0, lost: 0,
                tSearch: 0, tPursuit: 0, tHandle: 0, preyFlee: 0, preyTime: 0 };
  };

  // ---------- add and remove agents ----------
  Sim.prototype.resize = function (list, oldN, newN) {
    var self = this;
    list.forEach(function (a) {
      var w = a[1], b = alloc(a[2], w * newN);
      b.set(self[a[0]].subarray(0, w * Math.min(oldN, newN)));
      self[a[0]] = b;
    });
  };
  Sim.prototype.addPredator = function (x, y) {
    this.resize(PRED_ARRAYS, this.NZ, this.NZ + 1); this.NZ++; this.initPredator(this.NZ - 1, x, y);
  };
  Sim.prototype.addPrey = function (x, y, type) {
    this.resize(PREY_ARRAYS, this.NP, this.NP + 1); this.NP++; this.initPrey(this.NP - 1, type, x, y);
  };
  Sim.prototype.removeAgent = function (list, n, k) {     // swap with the last agent, then shrink
    var self = this;
    list.forEach(function (a) {
      var w = a[1], arr = self[a[0]];
      for (var c = 0; c < w; c++) arr[w * k + c] = arr[w * (n - 1) + c];
    });
    this.resize(list, n, n - 1);
  };
  Sim.prototype.removePredator = function (j) {
    if (this.NZ === 0) return; if (j === undefined) j = this.NZ - 1;
    this.removeAgent(PRED_ARRAYS, this.NZ, j); this.NZ--;
  };
  Sim.prototype.removePrey = function (i) {
    if (this.NP === 0) return; if (i === undefined) i = this.NP - 1;
    this.removeAgent(PREY_ARRAYS, this.NP, i); this.NP--;
  };
  Sim.prototype.nearest = function (x, y, which) {
    var arr = which === "pred" ? this.xz : this.xp, n = which === "pred" ? this.NZ : this.NP, L = this.p.L;
    var best = -1, bd = Infinity;
    for (var k = 0; k < n; k++) {
      if (which !== "pred" && this.hd[k] === Infinity) continue;
      var dx = minimg(arr[3 * k] - x, L), dy = minimg(arr[3 * k + 1] - y, L), d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };

  Sim.prototype.place = function (x, k, px, py) {
    var L = this.p.L, r = this.rng;
    x[3 * k] = px === undefined ? r() * L : px; x[3 * k + 1] = py === undefined ? r() * L : py;
    x[3 * k + 2] = this.p.dims === 2 ? L / 2 : r() * L;
  };
  Sim.prototype.randdir = function (e, k) {
    var r = this.rng, x = r.normal(), y = r.normal(), z = this.p.dims === 2 ? 0 : r.normal();
    var s = Math.sqrt(x * x + y * y + z * z) || 1;
    e[3 * k] = x / s; e[3 * k + 1] = y / s; e[3 * k + 2] = z / s;
  };
  Sim.prototype.copy3 = function (a, i, b, j) { a[3 * i] = b[3 * j]; a[3 * i + 1] = b[3 * j + 1]; a[3 * i + 2] = b[3 * j + 2]; };

  function minimg(d, L) { return d - L * Math.round(d / L); }

  function turnLimit(e, k, ox, oy, oz, maxang, dims) {
    var bx = e[3 * k], by = e[3 * k + 1], bz = e[3 * k + 2];
    var c = Math.max(-1, Math.min(1, ox * bx + oy * by + oz * bz));
    var phi = Math.acos(c), nx, ny, nz;
    if (phi <= maxang) return;
    if (phi > Math.PI - 1e-6) {
      var px, py, pz;
      if (dims === 2) { px = -oy; py = ox; pz = 0; }
      else if (Math.abs(ox) < 0.9) { px = 0; py = -oz; pz = oy; } else { px = -oz; py = 0; pz = ox; }
      var pn = Math.sqrt(px * px + py * py + pz * pz);
      nx = Math.cos(maxang) * ox + Math.sin(maxang) * px / pn;
      ny = Math.cos(maxang) * oy + Math.sin(maxang) * py / pn;
      nz = Math.cos(maxang) * oz + Math.sin(maxang) * pz / pn;
    } else {
      var s = Math.sin(phi), w1 = Math.sin(phi - maxang) / s, w2 = Math.sin(maxang) / s;
      nx = w1 * ox + w2 * bx; ny = w1 * oy + w2 * by; nz = w1 * oz + w2 * bz;
    }
    var n = Math.sqrt(nx * nx + ny * ny + nz * nz);
    e[3 * k] = nx / n; e[3 * k + 1] = ny / n; e[3 * k + 2] = nz / n;
  }

  function firstContact(dx, dy, dz, wx, wy, wz, rc, dt) {
    var c = dx * dx + dy * dy + dz * dz - rc * rc;
    if (c <= 0) return 0;
    var a = wx * wx + wy * wy + wz * wz, b = dx * wx + dy * wy + dz * wz;
    if (a === 0 || b >= 0) return -1;
    var disc = b * b - a * c;
    if (disc < 0) return -1;
    var s = (-b - Math.sqrt(disc)) / a;
    return s <= dt ? s : -1;
  }
  function endpointContact(dx, dy, dz, wx, wy, wz, rc, dt) {
    var ex = dx + wx * dt, ey = dy + wy * dt, ez = dz + wz * dt;
    return ex * ex + ey * ey + ez * ez <= rc * rc ? dt : -1;
  }

  // ---------- neighbor search (cell list over visible prey) ----------
  Sim.prototype.buildCells = function () {
    var p = this.p, n = Math.max(1, Math.floor(p.L / Math.max(p.rAtt, p.vigR, p.rOri)));
    if (this.ncell !== n || !this.cellhead) { this.ncell = n; this.csz = p.L / n; this.cellhead = new Int32Array(n * n * n); }
    this.cellhead.fill(-1);
    for (var i = 0; i < this.NP; i++) {
      if (this.hd[i] > 0) continue;
      var c = this.cellOf(i); this.cnext[i] = this.cellhead[c]; this.cellhead[c] = i;
    }
  };
  Sim.prototype.cellOf = function (i) {
    var n = this.ncell, csz = this.csz, x = this.xp;
    return Math.min(n - 1, Math.floor(x[3 * i] / csz)) + n * (Math.min(n - 1, Math.floor(x[3 * i + 1] / csz)) +
           n * Math.min(n - 1, Math.floor(x[3 * i + 2] / csz)));
  };
  Sim.prototype.neighbors = function (i, r, f) {
    var n = this.ncell, csz = this.csz, x = this.xp, L = this.p.L, r2 = r * r;
    var cx = Math.min(n - 1, Math.floor(x[3 * i] / csz)), cy = Math.min(n - 1, Math.floor(x[3 * i + 1] / csz)),
        cz = Math.min(n - 1, Math.floor(x[3 * i + 2] / csz));
    var lo = n >= 3 ? -1 : 0, hi = n >= 3 ? 1 : n - 1;
    for (var dz = lo; dz <= hi; dz++) for (var dy = lo; dy <= hi; dy++) for (var dx = lo; dx <= hi; dx++) {
      var nx, ny, nz;
      if (n >= 3) { nx = (cx + dx + n) % n; ny = (cy + dy + n) % n; nz = (cz + dz + n) % n; }
      else { nx = dx; ny = dy; nz = dz; }
      var k = this.cellhead[nx + n * (ny + n * nz)];
      while (k !== -1) {
        if (k !== i && this.hd[k] <= 0) {
          var rx = minimg(x[3 * k] - x[3 * i], L), ry = minimg(x[3 * k + 1] - x[3 * i + 1], L),
              rz = minimg(x[3 * k + 2] - x[3 * i + 2], L), d2 = rx * rx + ry * ry + rz * rz;
          if (d2 <= r2 && d2 > 0) f(k, rx, ry, rz, Math.sqrt(d2));
        }
        k = this.cnext[k];
      }
    }
  };
  Sim.prototype.socialHeading = function (i) {
    var p = this.p, e = this.epPrev, rep = [0, 0, 0], nrep = 0, s = [0, 0, 0], nsoc = 0;
    this.neighbors(i, p.rAtt, function (k, rx, ry, rz, d) {
      if (d < p.rRep) { rep[0] -= rx / d; rep[1] -= ry / d; rep[2] -= rz / d; nrep++; }
      else if (d < p.rOri) { s[0] += e[3 * k]; s[1] += e[3 * k + 1]; s[2] += e[3 * k + 2]; nsoc++; }
      else { s[0] += rx / d; s[1] += ry / d; s[2] += rz / d; nsoc++; }
    });
    if (nrep > 0) return rep;
    if (nsoc > 0) return s;
    return null;
  };

  // ---------- one time step ----------
  Sim.prototype.step = function () {
    var p = this.p, L = p.L, dt = p.dt, R = p.R, NZ = this.NZ, NP = this.NP, rng = this.rng, self = this;
    var xz = this.xz, ez = this.ez, vz = this.vz, xp = this.xp, ep = this.ep, vp = this.vp;
    var hz = this.hz, hd = this.hd, zr = this.zr, st = this.st, i, j, k;
    var Rp = p.rho * R, vcr = p.nuCruise < 0 ? p.nu : p.nuCruise, uzc = p.uzCruise;
    var pturnZ = isFinite(p.tauZ) ? 1 - Math.exp(-dt / p.tauZ) : 0;
    var pturnP = isFinite(p.tauP) ? 1 - Math.exp(-dt / p.tauP) : 0;
    var turningZ = p.turnRz > 0, turningP = p.turnRp > 0, social = p.school || p.alarm || p.vigG > 0;
    var switching = p.searchImage < 1 && p.frac2 > 0;
    var t = (this.t += dt);
    this.ezh.set(ez);
    if (turningZ) this.ezo.set(ez);
    if (turningP) this.epo.set(ep);
    if (p.digestTime > 0) for (j = 0; j < NZ; j++) this.gut[j] = Math.max(0, this.gut[j] - dt / p.digestTime);

    var D = this.D, dist = this.dist;
    if (!D || D.length !== 3 * NZ * NP) { D = this.D = new Float64Array(3 * NZ * NP); dist = this.dist = new Float64Array(NZ * NP); }
    for (i = 0; i < NP; i++) for (j = 0; j < NZ; j++) {
      var dx = minimg(xp[3 * i] - xz[3 * j], L), dy = minimg(xp[3 * i + 1] - xz[3 * j + 1], L),
          dz = minimg(xp[3 * i + 2] - xz[3 * j + 2], L), q = 3 * (j * NP + i);
      D[q] = dx; D[q + 1] = dy; D[q + 2] = dz;
      dist[j * NP + i] = hd[i] > 0 ? Infinity : Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    // ----- predators -----
    for (j = 0; j < NZ; j++) {
      if (hz[j] > 0) { vz[3 * j] = vz[3 * j + 1] = vz[3 * j + 2] = 0; st.tHandle += dt; continue; }
      var inear = -1, demin = Infinity;
      for (i = 0; i < NP; i++) {
        var de = (switching && this.ptype[i] !== this.simg[j]) ? dist[j * NP + i] / p.searchImage : dist[j * NP + i];
        if (de < demin) { demin = de; inear = i; }
      }
      var dmin = inear >= 0 ? dist[j * NP + inear] : Infinity;
      var hungry = this.gut[j] <= p.gutCap - 1, inrange = demin <= R && hungry;
      var tg = this.tgt[j] - 1;
      var lost = this.epOn[j] && tg >= 0 && this.capBy[tg] > 0 && this.capBy[tg] !== j + 1;
      if (inrange && !this.epOn[j]) { this.epOn[j] = 1; this.epT0[j] = t; this.epAct[j] = 0; }
      else if (!inrange && this.epOn[j]) {
        this.epOn[j] = 0; st.episodes++; st.tEpisode += t - this.epT0[j];
        if (this.epAct[j]) { st.activeEp++; if (lost) st.lost++; }
      }
      this.tgt[j] = inrange ? inear + 1 : 0;
      if (this.epOn[j]) st.tPursuit += dt; else st.tSearch += dt;
      var chasing = p.pursuit && inrange && dmin > 0 && zr[j] <= 0;
      if (chasing) {
        this.zb[j] += dt;
        if (this.zb[j] > p.burstZ) { chasing = false; zr[j] = p.restZ; this.zb[j] = 0; }
      } else this.zb[j] = 0;
      if (zr[j] > 0) zr[j] = Math.max(0, zr[j] - dt);
      if (chasing) this.epAct[j] = 1;
      if (chasing) {
        var qq = 3 * (j * NP + inear), tx = D[qq], ty = D[qq + 1], tz = D[qq + 2];
        if (p.intercept) {                  // aim at the predicted interception point
          var vx = vp[3 * inear], vy = vp[3 * inear + 1], vzz = vp[3 * inear + 2];
          var aq = vx * vx + vy * vy + vzz * vzz - p.uz * p.uz, bq = 2 * (tx * vx + ty * vy + tz * vzz), cq = dmin * dmin, ti = -1;
          if (Math.abs(aq) < 1e-12) { if (bq < 0) ti = -cq / bq; }
          else {
            var disc = bq * bq - 4 * aq * cq;
            if (disc >= 0) {
              var r1 = (-bq - Math.sqrt(disc)) / (2 * aq), r2 = (-bq + Math.sqrt(disc)) / (2 * aq);
              ti = Math.min(r1 > 0 ? r1 : Infinity, r2 > 0 ? r2 : Infinity); if (!isFinite(ti)) ti = -1;
            }
          }
          if (ti > 0) { tx += vx * ti; ty += vy * ti; tz += vzz * ti; }
        }
        var tn = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
        ez[3 * j] = tx / tn; ez[3 * j + 1] = ty / tn; ez[3 * j + 2] = tz / tn;
      } else if (turningZ) {
        if (pturnZ > 0 && rng() < pturnZ) this.randdir(this.gz, j);
        this.copy3(ez, j, this.gz, j);
      } else if (pturnZ > 0 && rng() < pturnZ) this.randdir(ez, j);
      var sz = chasing ? p.uz : uzc;
      if (turningZ) turnLimit(ez, j, this.ezo[3 * j], this.ezo[3 * j + 1], this.ezo[3 * j + 2], sz * dt / p.turnRz, p.dims);
      vz[3 * j] = sz * ez[3 * j]; vz[3 * j + 1] = sz * ez[3 * j + 1]; vz[3 * j + 2] = sz * ez[3 * j + 2];
    }

    // ----- prey -----
    if (social) {
      this.epPrev.set(ep);
      var tmp = this.fleePrev; this.fleePrev = this.fleeNow; this.fleeNow = tmp; this.fleeNow.fill(0);
      var tmpa = this.agePrev; this.agePrev = this.ageNow; this.ageNow = tmpa; this.ageNow.fill(Infinity);
      this.buildCells();
    }
    var nhid = 0;
    if (p.refugeSlots > 0) for (i = 0; i < NP; i++) if (hd[i] > 0 && hd[i] < Infinity) nhid++;
    for (i = 0; i < NP; i++) {
      if (hd[i] > 0) { hd[i] = Math.max(0, hd[i] - dt); vp[3 * i] = vp[3 * i + 1] = vp[3 * i + 2] = 0; continue; }
      var fleeing = false, dbest = Infinity, jbest = -1, ax = 0, ay = 0, az = 0;
      if (p.vigG > 0 && rng() < dt / p.vigTau) {        // re-draw vigilance from neighbor count
        var kv = 0; this.neighbors(i, p.vigR, function () { kv++; });
        this.vig[i] = rng() < 1 / (1 + p.vigG * kv) ? 1 : 0;
      }
      if (p.evasion !== "none" && Rp > 0 && p.nu > 0 && (this.vig[i] || this.threat[i] > 0)) {
        for (j = 0; j < NZ; j++) {
          var d = dist[j * NP + i], q3 = 3 * (j * NP + i);
          if (d > Rp || d === 0) continue;
          if (p.evasion === "weighted") {
            var w = 1 / (d * d * d); ax += D[q3] * w; ay += D[q3 + 1] * w; az += D[q3 + 2] * w;
            if (d < dbest) dbest = d;
          } else if (d < dbest) { dbest = d; jbest = j; ax = D[q3] / d; ay = D[q3 + 1] / d; az = D[q3 + 2] / d; }
        }
        if (p.evasion === "attract") { ax = -ax; ay = -ay; az = -az; }   // attraction to gear, bait or light
        if (p.evasion === "optimal" && jbest >= 0) {
          var hx = this.ezh[3 * jbest], hy = this.ezh[3 * jbest + 1], hzz = this.ezh[3 * jbest + 2];
          var prj = ax * hx + ay * hy + az * hzz, qx = ax - prj * hx, qy = ay - prj * hy, qz = az - prj * hzz;
          var qn = Math.sqrt(qx * qx + qy * qy + qz * qz);
          if (qn > 1e-9) {
            var ct = Math.min(1, p.nu / p.uz), stt = Math.sqrt(1 - ct * ct);
            ax = ct * hx + stt * qx / qn; ay = ct * hy + stt * qy / qn; az = ct * hzz + stt * qz / qn;
          }
        }
        var s = Math.sqrt(ax * ax + ay * ay + az * az);
        if (s > 0) {
          this.threat[i] += dt;
          if (this.threat[i] >= p.reactDelay) {
            fleeing = true;
            var ex = ax / s, ey = ay / s, ez_ = az / s;
            if (p.protean > 0) {
              var rx = rng.normal(), ry = rng.normal(), rz = p.dims === 2 ? 0 : rng.normal();
              var rn = Math.sqrt(rx * rx + ry * ry + rz * rz);
              ex += p.protean * rx / rn; ey += p.protean * ry / rn; ez_ += p.protean * rz / rn;
              var en = Math.sqrt(ex * ex + ey * ey + ez_ * ez_); ex /= en; ey /= en; ez_ /= en;
            }
            if (p.school && p.cohesive && !(dbest < p.flashRadius)) {
              var sh = this.socialHeading(i);
              if (sh) {
                var sn = Math.sqrt(sh[0] * sh[0] + sh[1] * sh[1] + sh[2] * sh[2]);
                if (sn > 0) {
                  ex += sh[0] / sn; ey += sh[1] / sn; ez_ += p.dims === 2 ? 0 : sh[2] / sn;
                  var en2 = Math.sqrt(ex * ex + ey * ey + ez_ * ez_); ex /= en2; ey /= en2; ez_ /= en2;
                }
              }
            }
            ep[3 * i] = ex; ep[3 * i + 1] = ey; ep[3 * i + 2] = ez_;
          }
        } else this.threat[i] = 0;
      }
      if (!fleeing && p.alarm && p.nu > 0) {
        var al = [0, 0, 0], amin = Infinity;
        this.neighbors(i, p.rOri, function (k2) {
          if (self.fleePrev[k2] && self.agePrev[k2] < p.alarmMemory) {
            al[0] += self.epPrev[3 * k2]; al[1] += self.epPrev[3 * k2 + 1]; al[2] += self.epPrev[3 * k2 + 2];
            if (self.agePrev[k2] < amin) amin = self.agePrev[k2];
          }
        });
        var an = Math.sqrt(al[0] * al[0] + al[1] * al[1] + al[2] * al[2]);
        if (an > 0) { fleeing = true; this.ageNow[i] = amin + dt; ep[3 * i] = al[0] / an; ep[3 * i + 1] = al[1] / an; ep[3 * i + 2] = al[2] / an; }
      }
      if (social) { this.fleeNow[i] = fleeing ? 1 : 0; if (fleeing && this.threat[i] > 0) this.ageNow[i] = 0; }
      // the refuge draw happens on the step when flight begins, after any reaction delay
      var newThreat = this.threat[i] > 0 && this.threat[i] - dt < Math.max(p.reactDelay, 1e-4 * dt);
      var hide = fleeing && ((p.refugeSlots > 0 && nhid < p.refugeSlots) ||
                 (p.refugeSlots === 0 && p.refugeFrac > 0 && newThreat && rng() < p.refugeFrac));
      if (hide) { hd[i] = p.refugeTime; nhid++; vp[3 * i] = vp[3 * i + 1] = vp[3 * i + 2] = 0; st.preyTime += dt; st.preyFlee += dt; continue; }
      var schooled = false;
      if (!fleeing && p.school) {
        var sh2 = this.socialHeading(i);
        if (sh2) {
          var sn2 = Math.sqrt(sh2[0] * sh2[0] + sh2[1] * sh2[1] + sh2[2] * sh2[2]);
          if (sn2 > 0) {
            schooled = true;
            var hx2 = 0.5 * ep[3 * i] + sh2[0] / sn2, hy2 = 0.5 * ep[3 * i + 1] + sh2[1] / sn2,
                hz2 = p.dims === 2 ? 0 : 0.5 * ep[3 * i + 2] + sh2[2] / sn2;
            var hn = Math.sqrt(hx2 * hx2 + hy2 * hy2 + hz2 * hz2);
            if (hn > 0) { ep[3 * i] = hx2 / hn; ep[3 * i + 1] = hy2 / hn; ep[3 * i + 2] = hz2 / hn; }
          }
        }
      }
      if (!fleeing && !schooled && turningP) {
        if (pturnP > 0 && rng() < pturnP) this.randdir(this.gp, i);
        this.copy3(ep, i, this.gp, i);
      } else if (!fleeing && !schooled && pturnP > 0 && rng() < pturnP) this.randdir(ep, i);
      var sp = vcr;
      if (fleeing) {
        if (this.pr[i] <= 0) {
          sp = p.nu; this.pb[i] += dt;
          if (this.pb[i] > p.burstP) { this.pr[i] = p.restP; this.pb[i] = 0; }
        }
      } else this.pb[i] = 0;
      if (this.pr[i] > 0) this.pr[i] = Math.max(0, this.pr[i] - dt);
      if (turningP) {
        turnLimit(ep, i, this.epo[3 * i], this.epo[3 * i + 1], this.epo[3 * i + 2], sp * dt / p.turnRp, p.dims);
        if (fleeing || schooled) this.copy3(this.gp, i, ep, i);
      }
      vp[3 * i] = sp * ep[3 * i]; vp[3 * i + 1] = sp * ep[3 * i + 1]; vp[3 * i + 2] = sp * ep[3 * i + 2];
      st.preyTime += dt; if (fleeing) st.preyFlee += dt;
    }

    // ----- captures (earliest contact first) -----
    var cand = [], reach = p.rc + (Math.max(p.uz, uzc) + Math.max(p.nu, vcr)) * dt;
    var strikeLimited = p.strike < 1 || p.confusion > 0;
    var contact = p.swept ? firstContact : endpointContact;
    for (i = 0; i < NP; i++) for (j = 0; j < NZ; j++) {
      if (hz[j] > 0 || (strikeLimited && zr[j] > 0) || dist[j * NP + i] > reach) continue;
      var q4 = 3 * (j * NP + i);
      var s4 = contact(D[q4], D[q4 + 1], D[q4 + 2], vp[3 * i] - vz[3 * j], vp[3 * i + 1] - vz[3 * j + 1],
                       vp[3 * i + 2] - vz[3 * j + 2], p.rc, dt);
      if (s4 >= 0) cand.push([s4, j, i]);
    }
    cand.sort(function (a, b) { return a[0] - b[0]; });
    var capP = new Uint8Array(NP), capZ = new Uint8Array(NZ), missZ = new Uint8Array(NZ);
    this.capBy.fill(0);
    for (k = 0; k < cand.length; k++) {
      var c = cand[k], s5 = c[0], jj = c[1], ii = c[2];
      if (capP[ii] || capZ[jj] || missZ[jj]) continue;
      var pe = p.strike;
      if (p.confusion > 0) {
        var kc = 0, rr = p.confusionRadius * p.confusionRadius;
        for (var i2 = 0; i2 < NP; i2++) {
          if (hd[i2] > 0) continue;
          var ddx = minimg(xp[3 * i2] - xp[3 * ii], L), ddy = minimg(xp[3 * i2 + 1] - xp[3 * ii + 1], L),
              ddz = minimg(xp[3 * i2 + 2] - xp[3 * ii + 2], L);
          if (ddx * ddx + ddy * ddy + ddz * ddz <= rr) kc++;
        }
        pe = pe / (1 + p.confusion * (kc - 1));
      }
      if (pe < 1 && rng() > pe) {
        missZ[jj] = 1; zr[jj] = Math.max(zr[jj], p.restMiss); st.misses++;
        this.flashes.push({ x: xp[3 * ii], y: xp[3 * ii + 1], kind: "miss", age: 0 });
        continue;
      }
      capP[ii] = 1; capZ[jj] = 1; this.capBy[ii] = jj + 1;
      for (var m = 0; m < 3; m++) { xz[3 * jj + m] = ((xz[3 * jj + m] + vz[3 * jj + m] * s5) % L + L) % L; vz[3 * jj + m] = 0; }
      hz[jj] = p.tauH + dt; this.gut[jj] += 1; this.simg[jj] = this.ptype[ii];
      st.captures++; if (this.ptype[ii] === 2) st.captures2++;
      this.flashes.push({ x: xp[3 * ii], y: xp[3 * ii + 1], kind: "capture", age: 0 });
      if (this.epOn[jj]) {
        st.episodes++; st.successes++; st.tEpisode += t - this.epT0[jj] + s5; this.epOn[jj] = 0;
        st.activeEp++; st.activeSucc++;   // a capture always counts as a chase
      }
    }

    // ----- move -----
    for (j = 0; j < NZ; j++) {
      if (capZ[j]) continue;
      for (k = 0; k < 3; k++) xz[3 * j + k] = ((xz[3 * j + k] + vz[3 * j + k] * dt) % L + L) % L;
    }
    for (i = 0; i < NP; i++) {
      if (capP[i] && !p.replacePrey) { hd[i] = Infinity; continue; }     // depletion: prey removed
      if (capP[i]) {
        if (p.school && NP > 1) {
          var mm = Math.floor(rng() * NP); if (mm === i) mm = (i + 1) % NP;
          for (k = 0; k < 3; k++) { xp[3 * i + k] = ((xp[3 * mm + k] + p.rOri * (rng() - 0.5)) % L + L) % L; ep[3 * i + k] = ep[3 * mm + k]; }
        } else this.place(xp, i);
        if (p.dims === 2) xp[3 * i + 2] = L / 2;
        this.threat[i] = 0; this.pb[i] = 0; this.pr[i] = 0;
        if (!p.school) this.randdir(ep, i);
        if (turningP) this.copy3(this.gp, i, ep, i);
      } else for (k = 0; k < 3; k++) xp[3 * i + k] = ((xp[3 * i + k] + vp[3 * i + k] * dt) % L + L) % L;
    }
    for (j = 0; j < NZ; j++) if (hz[j] > 0) hz[j] = Math.max(0, hz[j] - dt);
    st.T += dt;
  };

  Sim.prototype.alivePrey = function () {
    var n = 0; for (var i = 0; i < this.NP; i++) if (this.hd[i] !== Infinity) n++; return n;
  };

  Sim.prototype.summary = function () {
    var st = this.st, NZ = Math.max(this.NZ, 1), T = Math.max(st.T, 1e-9), p = this.p;
    var n = this.alivePrey() / this.volume(), tot = st.tSearch + st.tPursuit + st.tHandle || 1;
    var lam = st.tSearch > 0 ? st.episodes / st.tSearch : NaN;
    var u = p.uzCruise, v = p.nuCruise < 0 ? p.nu : p.nuCruise;
    var ubar = u >= v ? (v * v + 3 * u * u) / (3 * u) : (u * u + 3 * v * v) / (3 * v);
    return {
      n: n, f: st.captures / (NZ * T), captures: st.captures, captures2: st.captures2, misses: st.misses,
      pCapture: st.activeEp ? st.activeSucc / st.activeEp : NaN,
      lostShare: st.activeEp ? st.lost / st.activeEp : NaN,
      tPursuit: st.episodes ? st.tEpisode / st.episodes : NaN,
      encounterKernel: lam / n, massAction: p.dims === 2 ? 2 * p.R * ubar : Math.PI * p.R * p.R * ubar,
      fracSearch: st.tSearch / tot, fracPursuit: st.tPursuit / tot, fracHandle: st.tHandle / tot,
      preyFleeing: st.preyTime ? st.preyFlee / st.preyTime : 0, T: st.T
    };
  };

  function fitTypeII(ns, fs) {
    function sse(v) {
      var a = Math.exp(v[0]), h = Math.exp(v[1]), e = 0;
      for (var k = 0; k < ns.length; k++) { var m = a * ns[k] / (1 + a * h * ns[k]); e += (m - fs[k]) * (m - fs[k]); }
      return e;
    }
    var best = null;
    [[Math.log(3), Math.log(5)], [Math.log(0.3), Math.log(10)], [Math.log(10), Math.log(1)]].forEach(function (x0) {
      var simplex = [x0, [x0[0] + 0.5, x0[1]], [x0[0], x0[1] + 0.5]].map(function (x) { return { x: x, f: sse(x) }; });
      for (var it = 0; it < 400; it++) {
        simplex.sort(function (a, b) { return a.f - b.f; });
        var c = [(simplex[0].x[0] + simplex[1].x[0]) / 2, (simplex[0].x[1] + simplex[1].x[1]) / 2], w = simplex[2];
        var r = [2 * c[0] - w.x[0], 2 * c[1] - w.x[1]], fr = sse(r);
        if (fr < simplex[0].f) {
          var e2 = [3 * c[0] - 2 * w.x[0], 3 * c[1] - 2 * w.x[1]], fe = sse(e2);
          simplex[2] = fe < fr ? { x: e2, f: fe } : { x: r, f: fr };
        } else if (fr < simplex[1].f) simplex[2] = { x: r, f: fr };
        else {
          var k2 = [(c[0] + w.x[0]) / 2, (c[1] + w.x[1]) / 2], fk = sse(k2);
          if (fk < w.f) simplex[2] = { x: k2, f: fk };
          else for (var s = 1; s < 3; s++) {
            simplex[s].x = [(simplex[0].x[0] + simplex[s].x[0]) / 2, (simplex[0].x[1] + simplex[s].x[1]) / 2];
            simplex[s].f = sse(simplex[s].x);
          }
        }
      }
      simplex.sort(function (a, b) { return a.f - b.f; });
      if (!best || simplex[0].f < best.f) best = simplex[0];
    });
    return { a: Math.exp(best.x[0]), h: Math.exp(best.x[1]) };
  }

  var api = { Sim: Sim, DEFAULTS: DEFAULTS, fitTypeII: fitTypeII };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.EncounterSim = api;
})(typeof window !== "undefined" ? window : this);
