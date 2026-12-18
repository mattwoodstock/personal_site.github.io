/* User interface for the predator–prey encounter simulator (encounter-sim.js).
 * Every mechanism is a module with an on/off switch; every value has a suggested default. */
(function () {
  "use strict";
  var ES = window.EncounterSim;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- model description ----------
  // Module: id, group, title, desc, toggle (has switch), on (default), structural (restart when
  // switched), params, off (simulation values when switched off), set (values when switched on).
  // Param: k, label, min, max, step, def, unit, log, type ("select" | "check"), options, structural.
  var MODULES = [
    { id: "space", group: "Population and space", title: "Arena and population", toggle: false, params: [
      { k: "density", label: "Prey density", unit: "prey per R³", min: 0.005, max: 2, step: 0.01, def: 0.1, log: true, structural: true },
      { k: "NZ", label: "Number of predators", min: 0, max: 80, step: 1, def: 20, structural: true },
      { k: "L", label: "Arena side", unit: "R", min: 4, max: 20, step: 1, def: 10, structural: true },
      { k: "dims", label: "Habitat", type: "select", def: 3, structural: true,
        options: [[3, "Open water (three-dimensional)"], [2, "Flat (two-dimensional)"]] }] },
    { id: "depletion", group: "Population and space", title: "Prey depletion", toggle: true, on: false,
      desc: "Captured prey are removed instead of replaced, as in laboratory feeding trials. Restart to refill the arena.",
      params: [], off: { replacePrey: true }, set: { replacePrey: false } },
    { id: "types", group: "Population and space", title: "Two prey types and predator switching", toggle: true, on: false, structural: true,
      desc: "Prey come in two identical types (type 2 drawn in gold). Predators detect the type they ate last at full distance and the other type at a reduced distance (a search image).",
      params: [
        { k: "frac2", label: "Proportion of type 2", min: 0.05, max: 0.95, step: 0.05, def: 0.5, structural: true },
        { k: "searchImage", label: "Detection distance for the other type", unit: "× R", min: 0.1, max: 1, step: 0.05, def: 0.5 }],
      off: { frac2: 0, searchImage: 1 } },

    { id: "search", group: "Predators", title: "Search", toggle: false, params: [
      { k: "uzCruise", label: "Search speed", unit: "× pursuit speed", min: 0.05, max: 1, step: 0.05, def: 1 },
      { k: "tauZ", label: "Mean time between turns", unit: "time units", min: 0.25, max: 50, step: 0.25, def: 5, hint: "Large values give near straight-line search." }] },
    { id: "pursuit", group: "Predators", title: "Pursuit", toggle: true, on: true,
      desc: "Predators chase the nearest prey they detect. Switched off, predators are passive collectors, like ambush predators or fishing gear.",
      params: [], off: { pursuit: false }, set: { pursuit: true } },
    { id: "intercept", group: "Predators", title: "Interception pursuit", toggle: true, on: false,
      desc: "Predators aim at where the prey will be, rather than where it is.", params: [], off: { intercept: false }, set: { intercept: true } },
    { id: "chase", group: "Predators", title: "Chase endurance", toggle: true, on: false,
      desc: "Predators give up a chase that lasts too long and must recover before chasing again.",
      params: [
        { k: "burstZ", label: "Longest chase", unit: "time units", min: 0.25, max: 20, step: 0.25, def: 3 },
        { k: "restZ", label: "Recovery after giving up", unit: "time units", min: 0, max: 30, step: 0.5, def: 5 }],
      off: { burstZ: Infinity, restZ: 0 } },
    { id: "turnZ", group: "Predators", title: "Turning radius", toggle: true, on: false,
      desc: "Predators cannot turn on the spot: each step they turn at most their speed divided by this radius.",
      params: [{ k: "turnRz", label: "Minimum turning radius", unit: "R", min: 0.01, max: 1, step: 0.01, def: 0.3 }], off: { turnRz: 0 } },
    { id: "capture", group: "Predators", title: "Capture and handling", toggle: false, params: [
      { k: "rc", label: "Capture (strike) distance", unit: "R", min: 0.01, max: 0.3, step: 0.01, def: 0.05 },
      { k: "tauH", label: "Handling time", unit: "time units", min: 0, max: 20, step: 0.5, def: 2 }] },
    { id: "swept", group: "Predators", title: "Continuous-time capture test", toggle: true, on: true,
      desc: "Detects contacts anywhere along each step's path. Switched off, contacts are checked only at the end of each step, which misses fast encounters.",
      params: [], off: { swept: false }, set: { swept: true } },
    { id: "strike", group: "Predators", title: "Strike success", toggle: true, on: false,
      desc: "Not every strike at contact succeeds. A missed strike lets the prey escape and pauses the predator.",
      params: [
        { k: "strike", label: "Probability a strike succeeds", min: 0.05, max: 1, step: 0.05, def: 0.5 },
        { k: "restMiss", label: "Pause after a miss", unit: "time units", min: 0, max: 5, step: 0.25, def: 1 }],
      off: { strike: 1, restMiss: 0 } },
    { id: "satiation", group: "Predators", title: "Satiation", toggle: true, on: false,
      desc: "Each capture fills the gut; predators ignore prey when the gut cannot take one more.",
      params: [
        { k: "gutCap", label: "Gut capacity", unit: "prey", min: 1, max: 10, step: 1, def: 3 },
        { k: "digestTime", label: "Time to digest one prey", unit: "time units", min: 1, max: 100, step: 1, def: 20 }],
      off: { gutCap: Infinity, digestTime: 0 } },

    { id: "preymove", group: "Prey", title: "Cruising", toggle: false, params: [
      { k: "nuCruise", label: "Cruise speed", unit: "× predator pursuit speed", min: 0, max: 1.5, step: 0.05, def: 0.75 },
      { k: "tauP", label: "Mean time between turns", unit: "time units", min: 0.25, max: 50, step: 0.25, def: 5 }] },
    { id: "flight", group: "Prey", title: "Flight", toggle: true, on: true,
      desc: "Prey react when a predator comes within their response distance. Above 1, prey see the predator first and can avoid being detected. Choose attraction to model prey drawn to baited gear, lights or fish-aggregating devices.",
      params: [
        { k: "nu", label: "Escape speed", unit: "× predator pursuit speed", min: 0.05, max: 1.5, step: 0.05, def: 0.75 },
        { k: "rho", label: "Flight-initiation distance", unit: "× R", min: 0.05, max: 3, step: 0.05, def: 1 },
        { k: "evasion", label: "Flight direction", type: "select", def: "weighted",
          options: [["weighted", "Away from all nearby predators"], ["nearest", "Away from the nearest predator"],
                    ["optimal", "At the optimal angle to the predator's path (fountain)"],
                    ["attract", "Toward the predator or gear (attraction to bait, light or FADs)"]] }],
      off: { evasion: "none", rho: 0 } },
    { id: "latency", group: "Prey", title: "Reaction latency", toggle: true, on: false,
      desc: "A threat must persist for this long before prey start to flee.",
      params: [{ k: "reactDelay", label: "Latency", unit: "time units", min: 0.05, max: 3, step: 0.05, def: 0.25 }], off: { reactDelay: 0 } },
    { id: "protean", group: "Prey", title: "Erratic (protean) escape", toggle: true, on: false,
      desc: "A random direction is added to the flight direction every step.",
      params: [{ k: "protean", label: "Weight of the random direction", min: 0.1, max: 3, step: 0.1, def: 1 }], off: { protean: 0 } },
    { id: "burstP", group: "Prey", title: "Burst endurance", toggle: true, on: false,
      desc: "Prey can flee at escape speed only for a limited time, then must recover at cruise speed. Matters most when cruise speed is below escape speed.",
      params: [
        { k: "burstP", label: "Longest flight at escape speed", unit: "time units", min: 0.25, max: 20, step: 0.25, def: 1 },
        { k: "restP", label: "Recovery", unit: "time units", min: 0, max: 50, step: 0.5, def: 10 }],
      off: { burstP: Infinity, restP: 0 } },
    { id: "turnP", group: "Prey", title: "Turning radius", toggle: true, on: false,
      desc: "Prey turn at most their speed divided by this radius each step.",
      params: [{ k: "turnRp", label: "Minimum turning radius", unit: "R", min: 0.005, max: 0.3, step: 0.005, def: 0.03 }], off: { turnRp: 0 } },
    { id: "vigilance", group: "Prey", title: "Vigilance (many eyes)", toggle: true, on: false,
      desc: "Prey watch for predators only part of the time, and less often when they have more neighbors. Non-vigilant prey miss approaching predators.",
      params: [
        { k: "vigG", label: "Decline of vigilance with neighbors, g", unit: "in 1/(1 + g·k)", min: 0.1, max: 10, step: 0.1, def: 2 },
        { k: "vigR", label: "Neighbor distance", unit: "R", min: 0.1, max: 1, step: 0.05, def: 0.4 },
        { k: "vigTau", label: "Mean time between scans", unit: "time units", min: 0.1, max: 10, step: 0.1, def: 1 }],
      off: { vigG: 0 } },

    { id: "refuge", group: "Groups and refuges", title: "Refuges", toggle: true, on: false,
      desc: "Threatened prey hide (invisible and safe) for a while. A fixed number of places protects a large share of prey when prey are scarce, which can make the response sigmoid (type III).",
      params: [
        { k: "refugeType", label: "Refuge type", type: "select", def: "number",
          options: [["number", "Fixed number of places"], ["proportion", "Fixed proportion of threatened prey"]] },
        { k: "refugeSlots", label: "Number of places", min: 1, max: 200, step: 1, def: 10 },
        { k: "refugeFrac", label: "Proportion that hide", min: 0.05, max: 1, step: 0.05, def: 0.5 },
        { k: "refugeTime", label: "Time spent hiding", unit: "time units", min: 0.5, max: 50, step: 0.5, def: 5 }],
      off: { refugeSlots: 0, refugeFrac: 0 } },
    { id: "school", group: "Groups and refuges", title: "Schooling", toggle: true, on: false,
      desc: "Prey avoid very close neighbors, align with nearby ones and move toward more distant ones (zonal model).",
      params: [
        { k: "cohesive", label: "School stays together while fleeing", type: "check", def: true },
        { k: "rRep", label: "Repulsion distance", unit: "R", min: 0.01, max: 0.2, step: 0.01, def: 0.05 },
        { k: "rOri", label: "Alignment distance", unit: "R", min: 0.05, max: 0.5, step: 0.01, def: 0.15 },
        { k: "rAtt", label: "Attraction distance", unit: "R", min: 0.1, max: 1, step: 0.05, def: 0.4 }],
      off: { school: false }, set: { school: true } },
    { id: "alarm", group: "Groups and refuges", title: "Alarm spreads through the group", toggle: true, on: false,
      desc: "Prey flee with neighbors that are fleeing, so an escape wave spreads ahead of the predator (Trafalgar effect).",
      params: [{ k: "alarmMemory", label: "How long an alarm keeps spreading", unit: "time units", min: 0.05, max: 5, step: 0.05, def: 0.5 }],
      off: { alarm: false }, set: { alarm: true } },
    { id: "confusion", group: "Groups and refuges", title: "Confusion effect", toggle: true, on: false,
      desc: "Strike success is divided by 1 + c(k − 1), where k is the number of prey near the target.",
      params: [
        { k: "confusion", label: "Strength, c", min: 0.1, max: 5, step: 0.1, def: 1 },
        { k: "confusionRadius", label: "Distance counted around the target", unit: "R", min: 0.05, max: 1, step: 0.05, def: 0.3 }],
      off: { confusion: 0 } },
    { id: "flash", group: "Groups and refuges", title: "Flash expansion", toggle: true, on: false,
      desc: "Schooling prey this close to a predator scatter instead of fleeing together.",
      params: [{ k: "flashRadius", label: "Distance", unit: "R", min: 0.05, max: 1, step: 0.05, def: 0.3 }], off: { flashRadius: 0 } }
  ];

  var PRESETS = {
    baseline: { label: "Baseline: prey flee when the predator sees them" },
    blind: { label: "Prey never react", off: ["flight"] },
    early: { label: "Prey flee early (twice the detection distance)", v: { rho: 2 } },
    fast: { label: "Fast prey (escape speed 0.9)", v: { nu: 0.9 } },
    refuge: { label: "Refuges with 10 places", on: ["refuge"] },
    refugeProp: { label: "Refuges for half of threatened prey", on: ["refuge"], v: { refugeType: "proportion" } },
    school: { label: "Schooling prey", on: ["school"] },
    schoolFull: { label: "Schools with alarm, confusion and flash expansion", on: ["school", "alarm", "confusion", "flash", "strike"], v: { strike: 1 } },
    turning: { label: "Realistic turning (wide predator, agile prey)", on: ["turnZ", "turnP"] },
    fountain: { label: "Fountain escape against a slow-turning predator", on: ["turnZ", "turnP", "chase"], v: { evasion: "optimal" } },
    sated: { label: "Predators that fill up (gut holds 3 prey)", on: ["satiation"] },
    vigilance: { label: "Schooling prey that watch less in big groups", on: ["school", "vigilance"], v: { vigG: 0.5 } },
    switching: { label: "Two prey types with predator switching", on: ["types"] },
    lab: { label: "Laboratory trial: one predator, prey not replaced", on: ["depletion"], v: { NZ: 1 } },
    planar: { label: "Flat (two-dimensional) habitat", v: { dims: 2 } },
    // fishing gear: collectors that do not pursue (Pursuit off); one gear unit is one "predator"
    trawlNight: { group: "fish", label: "Bottom trawl at night: fish do not see the net", off: ["pursuit", "flight"],
      v: { dims: 2, NZ: 5, uzCruise: 1, tauZ: 50, rc: 0.25, tauH: 0, nu: 0.5, nuCruise: 0.25 } },
    trawlDay: { group: "fish", label: "Bottom trawl by day: fish avoid the net and tire", off: ["pursuit"], on: ["latency", "burstP"],
      v: { dims: 2, NZ: 5, uzCruise: 1, tauZ: 50, rc: 0.25, tauH: 0, nu: 0.5, nuCruise: 0.25, rho: 1, evasion: "nearest",
           reactDelay: 0.5, burstP: 5, restP: 20 } },
    trawlSchool: { group: "fish", label: "Midwater trawl on a schooling stock", off: ["pursuit"], on: ["latency", "burstP", "school", "alarm"],
      v: { NZ: 5, uzCruise: 1, tauZ: 50, rc: 0.25, tauH: 0, nu: 0.5, nuCruise: 0.25, rho: 1, evasion: "nearest",
           reactDelay: 0.5, burstP: 5, restP: 20 } },
    trawlRefuge: { group: "fish", label: "Trawl over rough ground where fish can hide", off: ["pursuit"], on: ["latency", "burstP", "refuge"],
      v: { dims: 2, NZ: 5, uzCruise: 1, tauZ: 50, rc: 0.25, tauH: 0, nu: 0.5, nuCruise: 0.25, rho: 1, evasion: "nearest",
           reactDelay: 0.5, burstP: 5, restP: 20, refugeType: "proportion", refugeFrac: 0.5, refugeTime: 10 } },
    longline: { group: "fish", label: "Longline or trap: bait attracts fish and hooks fill up", off: ["pursuit"],
      v: { uzCruise: 0.05, rc: 0.25, tauH: 20, nu: 0.5, nuCruise: 0.25, rho: 1, evasion: "attract" } },
    trapSchool: { group: "fish", label: "Baited gear on a schooling stock", off: ["pursuit"], on: ["school", "alarm"],
      v: { uzCruise: 0.05, rc: 0.25, tauH: 20, nu: 0.5, nuCruise: 0.25, rho: 1, evasion: "attract" } },
    gillnet: { group: "fish", label: "Gillnet that fish see and avoid", off: ["pursuit"],
      v: { uzCruise: 0.05, rc: 0.25, tauH: 0, nu: 0.5, nuCruise: 0.25, rho: 0.5, evasion: "nearest" } }
  };

  // ---------- state ----------
  var state = { on: {}, v: {} };
  function setDefaults() {
    MODULES.forEach(function (m) {
      if (m.toggle) state.on[m.id] = !!m.on;
      m.params.forEach(function (q) { state.v[q.k] = q.def; });
    });
  }
  setDefaults();

  function toSim() {
    var p = {}, k;
    for (k in ES.DEFAULTS) p[k] = ES.DEFAULTS[k];
    MODULES.forEach(function (m) { m.params.forEach(function (q) { if (q.k in p) p[q.k] = state.v[q.k]; }); });
    MODULES.forEach(function (m) {
      if (!m.toggle) return;
      var src = state.on[m.id] ? m.set : m.off;
      if (src) for (var key in src) p[key] = src[key];
    });
    if (state.on.refuge) {
      if (state.v.refugeType === "number") p.refugeFrac = 0; else p.refugeSlots = 0;
    }
    return p;
  }

  // ---------- controls ----------
  function fmt(v, q) {
    if (v === Infinity) return "∞";
    if (typeof v !== "number") return String(v);
    var d = q && q.step ? Math.max(0, Math.min(3, -Math.floor(Math.log10(q.step) + 1e-9))) : 2;
    if (q && q.log) d = v < 0.1 ? 3 : v < 1 ? 2 : 1;
    return v.toFixed(d);
  }
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var a in attrs || {}) e.setAttribute(a, attrs[a]);
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  var inputs = {}, toggles = {}, bodies = {};

  function buildControls() {
    var host = $("controls"), groups = {};
    MODULES.forEach(function (m) {
      if (!groups[m.group]) {
        var h = el("div", { "class": "ctl-group" }, "<h3>" + m.group + "</h3>");
        host.appendChild(h); groups[m.group] = h;
      }
      var det = el("details", { "class": "mod" + (m.toggle ? "" : " fixed") });
      if (m.id === "space" || m.id === "flight") det.open = true;
      var sum = el("summary");
      if (m.toggle) {
        var sw = el("input", { type: "checkbox", "class": "switch", "aria-label": "Switch " + m.title + " on or off" });
        sw.addEventListener("click", function (ev) { ev.stopPropagation(); });
        sw.addEventListener("change", function () {
          state.on[m.id] = sw.checked; reflect(m); markCustom();
          if (m.structural) newSim(); else applyLive();
        });
        toggles[m.id] = sw; sum.appendChild(sw);
      }
      sum.appendChild(el("span", { "class": "mod-title" }, m.title));
      if (m.toggle) sum.appendChild(el("span", { "class": "mod-state", id: "state-" + m.id }));
      det.appendChild(sum);
      var body = el("div", { "class": "mod-body" });
      if (m.desc) body.appendChild(el("p", { "class": "mod-desc" }, m.desc));
      m.params.forEach(function (q) { body.appendChild(paramRow(m, q)); });
      bodies[m.id] = body; det.appendChild(body);
      groups[m.group].appendChild(det);
    });
  }

  function paramRow(m, q) {
    var row = el("div", { "class": "prow" }), id = "p-" + q.k;
    var lab = el("label", { "for": id }, q.label + (q.unit ? ' <span class="unit">(' + q.unit + ")</span>" : ""));
    row.appendChild(lab);
    var reset = el("button", { type: "button", "class": "rst", title: "Reset to the suggested default (" + fmt(q.def, q) + ")" },
                   "↺ " + (q.type === "select" ? "" : fmt(q.def, q)));
    if (q.type === "select") {
      var sel = el("select", { id: id });
      q.options.forEach(function (o) { sel.appendChild(el("option", { value: o[0] }, o[1])); });
      sel.addEventListener("change", function () { set(q, isNaN(+sel.value) ? sel.value : +sel.value); });
      row.appendChild(sel); row.appendChild(reset);
      inputs[q.k] = { show: function (v) { sel.value = String(v); } };
    } else if (q.type === "check") {
      var cb = el("input", { type: "checkbox", id: id });
      cb.addEventListener("change", function () { set(q, cb.checked); });
      row.classList.add("check"); row.insertBefore(cb, lab); row.appendChild(reset);
      inputs[q.k] = { show: function (v) { cb.checked = !!v; } };
    } else {
      var toS = q.log ? function (v) { return Math.log10(v); } : function (v) { return v; };
      var fromS = q.log ? function (s) { return +Math.pow(10, s).toPrecision(3); } : function (s) { return +s; };
      var rng = el("input", { type: "range", min: toS(q.min), max: toS(q.max), step: q.log ? 0.01 : q.step, "aria-label": q.label });
      var num = el("input", { type: "number", id: id, min: q.min, max: q.max, step: q.log ? "any" : q.step, "class": "num" });
      rng.addEventListener("input", function () { num.value = fmt(fromS(rng.value), q); set(q, fromS(rng.value), true); });
      rng.addEventListener("change", function () { set(q, fromS(rng.value)); });
      num.addEventListener("change", function () {
        var v = Math.min(q.max, Math.max(q.min, +num.value)); if (isNaN(v)) v = q.def;
        set(q, v);
      });
      var line = el("div", { "class": "pline" });
      line.appendChild(rng); line.appendChild(num); line.appendChild(reset);
      row.appendChild(line);
      inputs[q.k] = { show: function (v) { rng.value = toS(v); num.value = fmt(v, q); } };
    }
    reset.addEventListener("click", function () { set(q, q.def); });
    if (q.hint) row.appendChild(el("span", { "class": "hint" }, q.hint));
    return row;
  }

  var pending = null;
  function set(q, v, dragging) {
    state.v[q.k] = v; inputs[q.k].show(v); markCustom();
    if (q.k === "refugeType") reflectAll();
    if (q.structural) {                       // restart, but not on every slider tick
      clearTimeout(pending);
      pending = setTimeout(newSim, dragging ? 250 : 0);
    } else applyLive();
  }
  function reflect(m) {
    if (!m.toggle) return;
    toggles[m.id].checked = !!state.on[m.id];
    $("state-" + m.id).textContent = state.on[m.id] ? "on" : "off";
    bodies[m.id].classList.toggle("is-off", !state.on[m.id]);
    if (m.id === "refuge") {
      var num = state.v.refugeType === "number";
      bodies.refuge.querySelector("#p-refugeSlots").closest(".prow").style.display = num ? "" : "none";
      bodies.refuge.querySelector("#p-refugeFrac").closest(".prow").style.display = num ? "none" : "";
    }
  }
  function reflectAll() {
    MODULES.forEach(function (m) { m.params.forEach(function (q) { inputs[q.k].show(state.v[q.k]); }); reflect(m); });
  }
  function markCustom() { $("c-preset").value = "custom"; }

  // ---------- simulation ----------
  var seed = 1, sim = null, running = true, sweeping = false;
  function newSim() {
    var p = toSim(); p.seed = seed;
    sim = new ES.Sim(p);
    for (var w = 0; w < 200; w++) sim.step();
    sim.resetStats();
    syncPopulation();
  }
  function applyLive() {
    var p = toSim(); p.seed = seed;
    ["L", "dims", "density", "NZ", "frac2"].forEach(function (k) { p[k] = sim.p[k]; });
    sim.p = p; sim.resetStats();
  }
  function syncPopulation() {
    state.v.NZ = sim.NZ;
    state.v.density = sim.NP / sim.volume();
    inputs.NZ.show(state.v.NZ); inputs.density.show(+state.v.density.toPrecision(3));
    sim.p.NZ = sim.NZ; sim.p.density = state.v.density;
  }

  // preset menu
  var psel = $("c-preset");
  var og = { pp: el("optgroup", { label: "Predators and prey" }), fish: el("optgroup", { label: "Fishing gear and surveys" }) };
  Object.keys(PRESETS).forEach(function (k) { og[PRESETS[k].group || "pp"].appendChild(el("option", { value: k }, PRESETS[k].label)); });
  psel.appendChild(og.pp); psel.appendChild(og.fish);
  psel.appendChild(el("option", { value: "custom", hidden: "hidden" }, "Custom settings"));
  psel.addEventListener("change", function () {
    var pr = PRESETS[psel.value]; if (!pr) return;
    setDefaults();
    (pr.on || []).forEach(function (id) { state.on[id] = true; });
    (pr.off || []).forEach(function (id) { state.on[id] = false; });
    for (var k in pr.v || {}) state.v[k] = pr.v[k];
    reflectAll(); newSim();
  });
  $("b-defaults").addEventListener("click", function () { psel.value = "baseline"; psel.dispatchEvent(new Event("change")); });

  // ---------- add and remove animals ----------
  $("b-addZ").addEventListener("click", function () { sim.addPredator(); syncPopulation(); sim.resetStats(); });
  $("b-remZ").addEventListener("click", function () { sim.removePredator(); syncPopulation(); sim.resetStats(); });
  $("b-addP").addEventListener("click", function () { for (var k = 0; k < 10; k++) sim.addPrey(); syncPopulation(); sim.resetStats(); });
  $("b-remP").addEventListener("click", function () { for (var k = 0; k < 10; k++) sim.removePrey(); syncPopulation(); sim.resetStats(); });

  var cv = $("sim-canvas"), ctx = cv.getContext("2d");
  cv.addEventListener("click", function (ev) {
    var mode = $("c-click").value; if (mode === "none") return;
    var r = cv.getBoundingClientRect(), L = sim.p.L;
    var x = (ev.clientX - r.left) / r.width * L, y = (ev.clientY - r.top) / r.height * L;
    if (mode === "prey") sim.addPrey(x, y, 1);
    else if (mode === "prey2") sim.addPrey(x, y, 2);
    else if (mode === "pred") sim.addPredator(x, y);
    else if (mode === "remove") {
      var jz = sim.nearest(x, y, "pred"), ip = sim.nearest(x, y, "prey");
      var d = function (arr, k) { var dx = arr[3 * k] - x, dy = arr[3 * k + 1] - y; return k < 0 ? Infinity : dx * dx + dy * dy; };
      if (d(sim.xz, jz) <= d(sim.xp, ip)) sim.removePredator(jz); else sim.removePrey(ip);
    }
    syncPopulation(); sim.resetStats();
  });

  // ---------- drawing ----------
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888"; }
  function sizeCanvas(c) {
    var r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  }
  function draw() {
    var W = cv.width, L = sim.p.L, s = W / L, dpr = window.devicePixelRatio || 1;
    var col = { bg: css("--bg"), prey: css("--accent"), flee: css("--coral"), pred: css("--fg"),
                line: css("--line"), muted: css("--muted"), gold: "#c9a227" };
    ctx.fillStyle = col.bg; ctx.fillRect(0, 0, W, cv.height);
    var depth = function (z) { return sim.p.dims === 2 ? 1 : 0.35 + 0.65 * (z / L); };
    var i, j, xp = sim.xp, xz = sim.xz, pr = Math.max(1.3 * dpr, Math.min(3 * dpr, s * 0.05));
    for (i = 0; i < sim.NP; i++) {
      if (sim.hd[i] === Infinity) continue;
      var x = xp[3 * i] * s, y = xp[3 * i + 1] * s;
      ctx.globalAlpha = depth(xp[3 * i + 2]);
      if (sim.hd[i] > 0) { ctx.strokeStyle = col.muted; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.283); ctx.stroke(); continue; }
      var fleeing = sim.threat[i] >= sim.p.reactDelay && sim.threat[i] > 0 || sim.fleeNow[i];
      ctx.fillStyle = fleeing ? col.flee : (sim.ptype[i] === 2 ? col.gold : col.prey);
      ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (j = 0; j < sim.NZ; j++) {
      var zx = xz[3 * j] * s, zy = xz[3 * j + 1] * s, ex = sim.ez[3 * j], ey = sim.ez[3 * j + 1];
      ctx.strokeStyle = col.line; ctx.lineWidth = dpr;
      ctx.beginPath(); ctx.arc(zx, zy, sim.p.R * s, 0, 6.283); ctx.stroke();
      var hn = Math.sqrt(ex * ex + ey * ey) || 1; ex /= hn; ey /= hn;
      var size = 7 * dpr;
      ctx.fillStyle = sim.hz[j] > 0 || sim.gut[j] > sim.p.gutCap - 1 ? col.muted : col.pred;
      ctx.beginPath();
      ctx.moveTo(zx + ex * size * 1.4, zy + ey * size * 1.4);
      ctx.lineTo(zx - ex * size * 0.8 - ey * size * 0.7, zy - ey * size * 0.8 + ex * size * 0.7);
      ctx.lineTo(zx - ex * size * 0.8 + ey * size * 0.7, zy - ey * size * 0.8 - ex * size * 0.7);
      ctx.closePath(); ctx.fill();
    }
    sim.flashes = sim.flashes.filter(function (f) { return f.age < 18; });
    sim.flashes.forEach(function (f) {
      f.age++; ctx.globalAlpha = 1 - f.age / 18;
      ctx.strokeStyle = f.kind === "capture" ? col.flee : col.muted; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(f.x * s, f.y * s, (4 + f.age) * dpr, 0, 6.283); ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  function readouts() {
    var r = sim.summary(), pct = function (v) { return isFinite(v) ? Math.round(100 * v) + "%" : "–"; };
    $("r-f").textContent = r.T > 1 ? r.f.toFixed(3) : "–";
    $("r-p").textContent = pct(r.pCapture);
    $("r-lost").textContent = pct(r.lostShare);
    $("r-tp").textContent = isFinite(r.tPursuit) ? r.tPursuit.toFixed(2) : "–";
    $("r-beta").textContent = isFinite(r.encounterKernel) && r.T > 5 && r.n > 0 ? (r.encounterKernel / r.massAction).toFixed(2) : "–";
    $("r-budget").textContent = pct(r.fracSearch) + " / " + pct(r.fracPursuit) + " / " + pct(r.fracHandle);
    $("r-flee").textContent = pct(r.preyFleeing);
    $("r-cap").textContent = r.captures + (r.misses ? " (" + r.misses + " missed)" : "");
    $("r-T").textContent = r.T.toFixed(0);
    var extra = [];
    if (!sim.p.replacePrey) extra.push(sim.alivePrey() + " prey remaining");
    if (sim.p.frac2 > 0 && r.captures) extra.push(Math.round(100 * r.captures2 / r.captures) + "% of captures were type 2");
    $("r-n").textContent = sim.NP + " prey (density " + (sim.NP / sim.volume()).toPrecision(2) + "), " + sim.NZ +
      " predators" + (extra.length ? " · " + extra.join(" · ") : "");
  }
  var frame = 0;
  function loop() {
    if (running && !sweeping) { var spf = +$("c-speed").value; for (var k2 = 0; k2 < spf; k2++) sim.step(); }
    if (!sweeping) { draw(); if (frame++ % 8 === 0) readouts(); }
    requestAnimationFrame(loop);
  }
  $("b-play").addEventListener("click", function () { running = !running; this.textContent = running ? "Pause" : "Play"; });
  $("b-reset").addEventListener("click", newSim);
  $("b-seed").addEventListener("click", function () { seed = 1 + Math.floor(Math.random() * 1e6); newSim(); });
  window.addEventListener("resize", function () { sizeCanvas(cv); sizeCanvas(fc); plot(); });

  // ---------- functional-response sweep ----------
  var fc = $("fr-canvas"), fctx = fc.getContext("2d"), curves = [], curveId = 0;
  var PALETTE = ["#0d8794", "#dd6a44", "#0e4d64", "#c9a227", "#8e5bb5", "#3e9d58"];
  var DENS = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2];
  function describe() {
    var parts = [];
    MODULES.forEach(function (m) {
      if (m.toggle && state.on[m.id] !== !!m.on) parts.push(m.title.toLowerCase() + (state.on[m.id] ? " on" : " off"));
      if (m.toggle && !state.on[m.id]) return;
      m.params.forEach(function (q) {
        if (q.k === "density") return;
        var v = q.k === "NZ" ? sim.NZ : state.v[q.k];
        if (v !== q.def) parts.push(q.label.toLowerCase() + " " + (q.type === "select" ?
          (q.options.filter(function (o) { return String(o[0]) === String(v); })[0] || [0, v])[1].toLowerCase() : fmt(v, q)));
      });
    });
    return parts.length ? parts.join(", ") : "baseline";
  }
  function sweep() {
    if (sweeping) return;
    sweeping = true; $("b-sweep").disabled = true;
    var T = +$("c-sweepT").value, idx = 0, out = [], cur = null, steps = 0, burn = 400;
    var nsteps = Math.round(T / 0.025), base = toSim();
    base.NZ = Math.max(1, sim.NZ); base.replacePrey = true;
    function chunk() {
      var t0 = performance.now();
      while (performance.now() - t0 < 30) {
        if (!cur) {
          var o = {}; for (var key in base) o[key] = base[key];
          o.density = DENS[idx]; o.seed = seed + 101 * idx;
          cur = new ES.Sim(o); steps = 0;
        }
        cur.step(); steps++;
        if (steps === burn) cur.resetStats();
        if (steps === burn + nsteps) {
          var sm = cur.summary(); out.push({ n: DENS[idx], f: sm.f }); cur = null; idx++;
          $("fr-progress").style.width = (100 * idx / DENS.length) + "%";
          if (idx === DENS.length) return finish();
        }
      }
      $("fr-status").textContent = "Running density " + (idx + 1) + " of " + DENS.length + "…";
      setTimeout(chunk, 0);
    }
    function finish() {
      var fit = ES.fitTypeII(out.map(function (q) { return q.n; }), out.map(function (q) { return q.f; }));
      curves.push({ pts: out, a: fit.a, h: fit.h, label: describe(), color: PALETTE[curves.length % PALETTE.length],
        dims: base.dims, tauH: base.tauH, uz: base.uzCruise, gear: !base.pursuit, beta: cpueSlope(out), id: ++curveId });
      if (curves.length > 6) curves.shift();
      sweeping = false; $("b-sweep").disabled = false;
      $("fr-status").textContent = "Done. Change a setting and run again to compare.";
      plot(); table(); scaleMenus(true);
    }
    $("fr-progress").style.width = "0%";
    chunk();
  }
  // log-log slope of capture rate on density over the densities with captures (CPUE = q N^beta)
  function cpueSlope(pts) {
    var q = pts.filter(function (r) { return r.f > 0; });
    if (q.length < 3) return NaN;
    var mx = 0, my = 0, sxx = 0, sxy = 0;
    q.forEach(function (r) { mx += Math.log(r.n) / q.length; my += Math.log(r.f) / q.length; });
    q.forEach(function (r) { var dx = Math.log(r.n) - mx; sxx += dx * dx; sxy += dx * (Math.log(r.f) - my); });
    return sxy / sxx;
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
        '</td><td class="num">' + (c.h > 1e-3 ? (1 / c.h).toFixed(3) : "no limit") + "</td>";
      tb.appendChild(tr);
    });
  }

  // ---------- scaling to a real fish and to ecosystem-model parameters ----------
  // Trait relationships fitted to fish databases in the accompanying manuscript (Table 4).
  var KB = 8.617e-5, T0 = 15;
  var invkT = function (T) { return 1 / (KB * (T0 + 273.15)) - 1 / (KB * (T + 273.15)); };
  var LMIN = 1, LMAX = 300;                                   // cm, log slider
  var toL = function (x) { return LMIN * Math.pow(LMAX / LMIN, x); };
  var fromL = function (L) { return Math.log(L / LMIN) / Math.log(LMAX / LMIN); };
  $("s-Lz").value = fromL(40); $("s-Lp").value = fromL(8);
  function nice(x, d) {
    if (!isFinite(x)) return "–";
    var ax = Math.abs(x);
    if (ax >= 1e5 || (ax > 0 && ax < 1e-3)) return x.toExponential(d === undefined ? 2 : d - 1).replace("e+", "e");
    var v = +x.toPrecision(d || 3);
    return v.toLocaleString("en-US", { maximumFractionDigits: 6 });
  }
  function scaleMenus(reset) {
    ["s-curve", "s-ref"].forEach(function (id, k) {
      var sel = $(id), keep = sel.value; sel.innerHTML = "";
      curves.forEach(function (c, i) {
        var o = el("option", { value: c.id }, "Curve " + (i + 1) + ": " + c.label);
        o.style.color = c.color; sel.appendChild(o);
      });
      if (!curves.length) sel.appendChild(el("option", { value: "" }, "no curves yet"));
      else if (!reset && keep && curves.some(function (c) { return String(c.id) === keep; })) sel.value = keep;
      else sel.value = String(k === 0 ? curves[curves.length - 1].id : curves[0].id);
    });
    scaleUpdate();
  }
  function byId(id) { for (var i = 0; i < curves.length; i++) if (String(curves[i].id) === String(id)) return curves[i]; return null; }
  function convert(c, Lz, Lp, T, kap, linf) {
    var Lzm = Lz / 100, Lpm = Lp / 100;
    var Mz = 0.01 * Math.pow(Lz, 3), Mp = 0.01 * Math.pow(Lp, 3), Winf = 0.01 * Math.pow(linf * Lz, 3);
    var arr = function (E) { return Math.exp(E * invkT(T)); };
    var U = 7.516 * Math.pow(Lzm, 0.8476) * arr(0.55);                 // burst speed, m/s
    var R = Math.min(kap * Lpm, 30 * Lzm);                              // detection distance, m
    var Tu = R / U;                                                     // s per model time unit
    var vol = c.dims === 3 ? Math.pow(R, 3) : Math.pow(R, 2);
    var a = c.a * vol / Tu;                                             // m³ (or m²) per s
    var tc = Math.max(0, c.h - c.tauH) * Tu;                            // chase time per capture, s
    var th = Math.pow(10, 2.724 - 0.681 * Math.log10(Mz) + 0.637 * Math.log10(Mp)) / arr(0.55);
    var QB = Math.pow(10, 1.1375 - 0.1177 * Math.log10(Winf) + 0.10065 * invkT(T));
    var Cmax = QB / 365 * Winf * Math.pow(Mz / Winf, 0.8322);          // g per day
    var td = 86400 * Mp / Cmax;                                         // meal interval, s
    var tsStar = td - tc - th, nStar = tsStar > 0 ? 1 / (a * tsStar) : NaN;
    var b = 0.15165, cap = 7.75;
    var ms = Math.pow(10, b * Math.min(c.uz * U / Lzm, cap)) - 1, mc = Math.pow(10, b * Math.min(U / Lzm, cap)) - 1;
    var act = function (k) { return 1 + (ms * tsStar / k + mc * tc) / td; };
    var heff = Math.max(tc + th, td);
    var czOpt = Math.min(1, 1 / (b * Math.LN10) / (U / Lzm));          // cost-of-transport optimum
    var m2 = function (n) { return 1 / (a * td * n) + heff / td; };   // ration-based ÷ encounter-limited M2
    var n2 = heff / td < 2 ? 1 / (a * td * (2 - heff / td)) : NaN;
    return { m2: m2, n2: n2, heff: heff, czOpt: czOpt, Mz: Mz, Mp: Mp, U: U, R: R, Tu: Tu, a: a, tc: tc, th: th, QB: QB, Cmax: Cmax, td: td, nStar: nStar,
             act1: act(1), act10: act(10), Hn: 1 / (a * heff), forage10: (tsStar / 10 + tc + th) / td,
             qbmax: td / (tc + th), unit: c.dims === 3 ? "m³" : "m²", dens: c.dims === 3 ? "m⁻³" : "m⁻²" };
  }
  function scaleUpdate() {
    var Lz = toL(+$("s-Lz").value), Lp = toL(+$("s-Lp").value), T = +$("s-T").value, kap = +$("s-k").value, linf = +$("s-Linf").value;
    if (Lp >= Lz / 1.2) { Lp = Lz / 1.2; $("s-Lp").value = fromL(Lp); }
    $("o-Lz").textContent = nice(Lz, 3) + " cm"; $("o-Lp").textContent = nice(Lp, 3) + " cm";
    $("o-T").textContent = T + " °C"; $("o-k").textContent = kap + " prey lengths"; $("o-Linf").textContent = "× " + linf;
    var tb = $("s-rows"); tb.innerHTML = "";
    var c = byId($("s-curve").value), r = byId($("s-ref").value);
    if (!c) { $("s-note").textContent = "Run at least one density sweep above to fill this panel."; return; }
    var x = convert(c, Lz, Lp, T, kap, linf), y = r ? convert(r, Lz, Lp, T, kap, linf) : null;
    var same = !r || r === c, rel = function (k) { return same ? NaN : x[k] / y[k]; };
    $("s-note").textContent = (c.gear ? "This curve is a fishing-gear scenario. Read the fishing rows, and treat the fish-predator rows as if each gear unit were a predator of the length you chose. " : "") + (c.dims !== (r || c).dims ? "The two curves use different habitats, so their ratios mix units. " : "") +
      (x.nStar !== x.nStar ? "Chasing and handling alone take longer than the meal interval, so this predator cannot meet its ration. " : "") +
      (same ? "Choose a different reference curve to see availability and vulnerability terms. " : "") +
      (c.uz > 1.5 * x.czOpt ? "This curve was run with predators searching at " + nice(c.uz, 2) + " of burst speed, but a fish of this size swims most cheaply at about " +
        nice(x.czOpt, 2) + " of burst speed, so the activity multipliers are high. Set Search speed near that value and sweep again for realistic energetics." : "");
    var rows = [
      ["Scale", null],
      ["Predator and prey mass", nice(x.Mz) + " g, " + nice(x.Mp) + " g"],
      ["Detection distance R", nice(x.R) + " m", "one model length unit"],
      ["Burst speed", nice(x.U) + " m s⁻¹", "one time unit = " + nice(x.Tu) + " s"],
      ["Cheapest search speed", nice(x.czOpt, 2) + " × burst speed", "2.9 body lengths per second; curve used " + nice(c.uz, 2)],
      ["Functional response in real units", null],
      ["Attack rate (clearance rate)", nice(x.a * 86400) + " " + x.unit + " d⁻¹"],
      ["Chase time per capture", nice(x.tc) + " s", "pursuits that fail included"],
      ["Handling time", nice(x.th) + " s", "fit to fish feeding trials"],
      ["Ration (Q/B) and meal interval", nice(x.QB) + " yr⁻¹, " + nice(x.td / 3600) + " h"],
      ["Ecopath with Ecosim, Ecospace and Rpath", null],
      ["Prey density to meet Q/B, n*", nice(x.nStar) + " " + x.dens + " (" + nice(x.nStar * x.Mp) + " g " + x.dens + ")"],
      ["n* relative to reference", nice(rel("nStar")), "how far a vulnerability or foraging-arena term must shift"],
      ["QBmax/QB allowed by handling", nice(x.qbmax), "large values: digestion, not handling, limits intake"],
      ["Time spent foraging at 10 n*", nice(100 * x.forage10) + "%", "scope for Ecosim's feeding-time adjustment"],
      ["Atlantis", null],
      ["Clearance rate", nice(x.a * 86400) + " " + x.unit + " d⁻¹ per predator"],
      ["Availability (pPREY multiplier)", nice(rel("a")), "attack rate ÷ reference attack rate"],
      ["OSMOSE", null],
      ["Accessibility coefficient", nice(Math.min(1, rel("a"))), "capped at 1"],
      ["Maximum ingestion rate I_max", nice(x.Cmax * 365 / x.Mz) + " g g⁻¹ yr⁻¹", "3.5 is a common default"],
      ["mizer, therMizer and FEISTY", null],
      ["Interaction coefficient θ", nice(Math.min(1, rel("a")))],
      ["Search-volume coefficient γ (q = 0.8)", nice(x.a * 365 * 86400 / Math.pow(x.Mz, 0.8)) + " " + x.unit + " yr⁻¹ g⁻⁰·⁸"],
      ["Mass-specific encounter (FEISTY)", nice(x.a * 365 * 86400 / x.Mz) + " " + x.unit + " g⁻¹ yr⁻¹"],
      ["Maximum intake h (n = 0.83)", nice(x.Cmax * 365 / Math.pow(x.Mz, 0.8322)) + " g⁰·¹⁷ yr⁻¹"],
      ["Multispecies assessment models (CEATTLE, Hydra, MSVPA)", null],
      ["Suitability multiplier", nice(Math.min(1, rel("a"))), "prey suitability or size-preference weight × this value"],
      ["Annual intake of one predator", nice(x.Cmax * 365) + " g yr⁻¹", "the ration these models divide among prey"],
      ["Prey mortality per g of predator, prey scarce", nice(x.a / x.Mz * 365 * 86400) + " " + x.unit + " g⁻¹ yr⁻¹", "M2 = this × predator biomass density"],
      ["Ration-based ÷ encounter-limited M2 at n*", nice(x.m2(x.nStar)), "how much a fixed ration overstates predation when prey are scarce"],
      ["…at the reference curve's n*", same ? "–" : nice(x.m2(y.nStar))],
      ["Prey biomass below which the overstatement exceeds 2×", nice(x.n2 * x.Mp) + " g " + x.dens, "assumes this prey is the whole diet"],
      ["Gadget and other type II models", null],
      ["Half-saturation prey density", nice(x.Hn) + " " + x.dens + " (" + nice(x.Hn * x.Mp) + " g " + x.dens + ")"],
      ["Half-saturation relative to reference", nice(rel("Hn"))],
      ["Bioenergetics (Wisconsin-type)", null],
      ["Activity multiplier ACT at n*", nice(x.act1), "daily metabolism ÷ standard metabolism"],
      ["Activity multiplier ACT at 10 n*", nice(x.act10)],
      ["Fishing gear and surveys", null],
      ["Catch per unit effort exponent β", nice(c.beta, 2), c.beta < 0.9 ? "below 1: hyperstable, CPUE hides declines" : c.beta > 1.1 ? "above 1: hyperdepletion" : "near 1: CPUE tracks abundance"],
      ["Catchability relative to reference", nice(rel("a")), c.gear ? "q of this gear and behavior ÷ q of the reference" : "run a gear scenario (Pursuit off) to read this as catchability"],
      ["APECOSM", null],
      ["Visual range and search speed", nice(x.R) + " m, " + nice(c.uz * x.U) + " m s⁻¹"]];
    rows.forEach(function (q) {
      var tr = document.createElement("tr");
      if (q[1] === null) tr.innerHTML = '<th colspan="2">' + q[0] + "</th>";
      else tr.innerHTML = "<td>" + q[0] + (q[2] ? '<span class="sub">' + q[2] + "</span>" : "") + '</td><td class="num">' + q[1] + "</td>";
      tb.appendChild(tr);
    });
  }
  ["s-curve", "s-ref", "s-Lz", "s-Lp", "s-T", "s-k", "s-Linf"].forEach(function (id) {
    $(id).addEventListener("input", scaleUpdate); $(id).addEventListener("change", scaleUpdate);
  });
  $("b-sweep").addEventListener("click", sweep);
  $("b-clear").addEventListener("click", function () { curves = []; plot(); table(); scaleMenus(true); });

  buildControls(); reflectAll();
  psel.value = "baseline";
  sizeCanvas(cv); sizeCanvas(fc);
  newSim(); plot(); scaleMenus(true); loop();
})();
