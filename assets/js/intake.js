(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const {bench:lab, runs, storage} = window.INTAKE_DATA;
  const bench = lab.pairs[0];
  const fields = window.INTAKE_FIELDS;
  const {off4: off, on4: on} = runs;
  const gain = (a, b) => 100 * (b / a - 1);
  const fmt = n => n.toFixed(2);
  const pct = n => (n > 0 ? "+" : "") + fmt(n) + "%";
  const text = (el, value) => { $(el).textContent = value; };
  const query = new URLSearchParams(location.search);
  let mode = query.get("mode");
  if (!mode) {
    try { mode = localStorage.getItem("sc-portfolio-mode"); } catch {}
  }
  document.querySelectorAll('a[href*=".html"]').forEach(link => {
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.searchParams.has("mode")) return;
    url.searchParams.set("mode", mode === "motorsport" ? "motorsport" : "chp");
    link.href = url.href;
  });

  const choice = key => $('[data-' + key + '][aria-pressed=true]').dataset[key];
  function bind(key, render) {
    const buttons = document.querySelectorAll("[data-" + key + "]");
    buttons.forEach(button => button.addEventListener("click", () => {
      buttons.forEach(other => other.setAttribute("aria-pressed", String(button === other)));
      render();
    }));
  }

  const images = {
    on: {speed:"assets/img/intake/on-speed.png", pressure:"assets/img/intake/on-pressure.png"},
    off:{speed:"assets/img/intake/off-speed.png", pressure:"assets/img/intake/off-pressure.png"}
  };
  const probe = $("#probe");
  const fraction = x => 100 * x / (fields.right - fields.left) + "%";
  const offset = fields.tip - fields.left;
  probe.min = 0;
  probe.step = fields.step;
  probe.max = (fields.on.speed.length - 1) * fields.step;
  probe.style.left = fraction(offset);
  probe.style.width = fraction(Number(probe.max));
  function sample() {
    const x = probe.valueAsNumber;
    const field = choice("field");
    const value = fields[choice("run")][field][Math.round(x / fields.step)];
    const unit = field === "speed" ? "m/s" : "kPa";
    $(".field").style.setProperty("--probe", fraction(x + offset));
    const reading = x.toFixed(1) + " mm · " + value.toFixed(1) + " " + unit;
    text("#sample", reading);
    probe.setAttribute("aria-valuetext", reading);
  }
  function renderField() {
    const state = choice("run");
    const field = choice("field");
    const speed = field === "speed";
    const name = speed ? "Speed" : "Static pressure";
    const label = state === "on" ? "50 psig" : "No injection";
    const section = $("#section");
    section.src = images[state][field];
    section.alt = name + " along the runner, " + label + ". " +
      (state === "on" ? "Air issues from the nozzle and spreads toward the outlet." :
        "Air enters around the closed nozzle.");
    text("#frame", label + " · " + fields[state].ms.toFixed(3) + " ms · 4 mm RNG k–ε");
    text("#scale-unit", speed ? "Speed · m/s" : "Static pressure · kPa absolute");
    $(".ramp").style.background = "linear-gradient(90deg," + fields.colors.join(",") + ")";
    $(".ticks").replaceChildren(...fields.levels[field].map((value, i, levels) => {
      const tick = document.createElement("span");
      tick.textContent = value;
      tick.style.left = 100 * i / (levels.length - 1) + "%";
      return tick;
    }));
    sample();
  }
  probe.addEventListener("input", sample);
  bind("run", renderField);
  bind("field", renderField);
  renderField();

  // The two views share the same pair of frozen solutions. Only speed and
  // pressure have a longitudinal section, so keep the last available choice.
  const viewer = $("intake-flow");
  function select(key, value) {
    document.querySelectorAll("[data-" + key + "]").forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset[key] === value)));
  }
  function switchView() {
    const use3d = choice("view") !== "cut";
    const startup = choice("view") === "startup";
    $("#cut").hidden = use3d;
    $("#spatial").hidden = !use3d;
    $(".startup-notes").hidden = !startup;
    if (startup) {
      viewer.startup.enter();
      return;
    }
    const wasPlaying=viewer.startup?.active;
    viewer.startup?.leave();
    if (use3d) {
      if (!wasPlaying) viewer.condition = choice("run");
    } else {
      select("run", viewer.condition || "on");
      if (["speed","pressure"].includes(viewer.field)) select("field",viewer.field);
      renderField();
    }
  }
  bind("view", switchView);
  if (!viewer.startup) $('[data-view="startup"]').hidden = true;
  $("#cut").addEventListener("click", event => {
    if (event.target.dataset.field) viewer.field = choice("field");
    if (event.target.dataset.run) viewer.condition = choice("run");
  });
  if (!customElements.get("intake-flow") || !window.INTAKE_3D) {
    $('[data-view="spatial"]').disabled = true;
    select("view", "cut");
    switchView();
  }

  const deltaAir = on.air - off.air;
  const additional = deltaAir + on.jet;
  const ambientShare = 100 * deltaAir / additional;
  const simulated = gain(off.out, on.out);
  const measured = gain(bench.off, bench.on);
  text("#intro-gain", fmt(simulated) + "%");
  text("#intro-ratio", fmt(deltaAir / on.jet) + " g");
  text("#gain", pct(simulated));
  text("#outlets", fmt(off.out) + " → " + fmt(on.out) + " g/s");
  text("#jet-rate", fmt(on.jet) + " g/s");
  text("#air-rate", fmt(deltaAir) + " g/s");
  text("#air-share", fmt(ambientShare) + "%");
  text("#ratio-calculation", "(" + on.air.toFixed(5) + " − " + off.air.toFixed(5) +
    ") / " + on.jet.toFixed(5) + " ≈ " + fmt(deltaAir / on.jet) + " g/g");
  for (const [name,key] of [["Ambient inlet","air"], ["Nozzle","jet"], ["Outlet","out"]]) {
    const row = $("#boundaries").insertRow();
    row.innerHTML = '<th scope="row">' + name + '</th><td>' + off[key].toFixed(5) +
      '</td><td>' + on[key].toFixed(5) + '</td>';
  }
  function massBalance() {
    const extra = choice("basis") === "extra";
    const air = extra ? deltaAir : on.air;
    const fraction = air / (air + on.jet);
    const share = Math.round(fraction * 100);
    text("#air-label",extra ? "Extra ambient" : "Ambient");
    text("#total-label",extra ? "Increase" : "Total inlet");
    text("#extra", (extra ? "+" : "") + fmt(air + on.jet) + " g/s");
    text("#air", fmt(air) + " g/s");
    text("#jet", fmt(on.jet) + " g/s");
    text("#ambient", share + "%");
    text("#supply", (100-share) + "%");
    // Constant-width bands. The combined 100 units of height always equal
    // the selected sum of the two inlet rates, never the outlet reading.
    function band(start, end, height) {
      return "M0 " + start + " H28 C148 " + start + " 145 " + end + " 255 " +
        end + " H300 v" + height + " H255 C145 " + (end+height) +
        " 148 " + (start+height) + " 28 " + (start+height) + " H0 Z";
    }
    const ambient = fraction*100;
    $("#ambient-band").setAttribute("d",band(5,34,ambient));
    $("#jet-band").setAttribute("d",band(65+ambient,36+ambient,100-ambient));
    $(".supply-list").style.setProperty("--air-mid", (5 + ambient / 2) / 1.7 + "%");
    $(".supply-list").style.setProperty("--jet-mid", (115 + ambient / 2) / 1.7 + "%");
  }
  bind("basis",massBalance);
  massBalance();
  text("#bench-gain", fmt(measured) + "%");
  text("#gap", fmt(Math.abs(measured - simulated)) + " percentage points " +
    (simulated < measured ? "lower" : "higher"));
  text("#cfm", fmt(bench.off) + " and " + fmt(bench.on) + " CFM");
  text("#formula", "(" + fmt(bench.on) + " − " + fmt(bench.off) + ") / " +
    fmt(bench.off) + " = " + fmt(measured) + "%");

  const pairs = lab.pairs;
  text("#pair-sources", "In Experiment Data, Sheet1, I used column J for rows " +
    pairs.map(p => p.rows.join("/")).join(", ") + " (off/on).");
  for (const pair of pairs) {
    const row = $("#readings tbody").insertRow();
    row.innerHTML = '<th scope="row">' + pair.bore + '″</th><td>' +
      (pair.profile === "1/4" ? "¼″" : "¾″") + '</td><td>' + fmt(pair.off) +
      '</td><td>' + fmt(pair.on) + '</td><td>' + pct(gain(pair.off,pair.on)) + '</td>';
  }
  for (const bore of new Set(pairs.map(pair=>pair.bore))) {
    const find = profile => pairs.find(p=>p.bore===bore && p.profile===profile);
    const group = document.createElement("div");
    group.innerHTML = '<h3>' + bore + ' in inlet</h3>';
    for (const [key,label] of [["off","Off"],["on","50 psi"]]) {
      const diff = find("1/4")[key]-find("3/4")[key];
      const row = document.createElement("div");
      row.className = "bar-row";
      row.style.setProperty("--value", (Math.abs(diff)*10) + "%");
      row.innerHTML = '<span>' + label + '</span><div class="axis"><i class="' +
        (diff < 0 ? "negative" : "positive") + '"></i></div><b>' +
        (diff < 0 ? "−" : "+") + fmt(Math.abs(diff)) + '</b>';
      group.appendChild(row);
    }
    $("#pair-chart").appendChild(group);
  }
  function benchView() {
    const difference = choice("bench") === "difference";
    $("#readings").hidden = difference;
    $("#differences").hidden = !difference;
    text("#pair-note",difference ?
      "Positive values favor the ¼ in profile. Each bar compares the two profiles at the same injection setting." :
      "Each gain uses that row’s no-injection flow as the baseline.");
  }
  bind("bench",benchView);
  benchView();

  const svg = $("#history");
  const endDrift = run => {
    const sum = points => points.reduce((acc,[,rate]) => acc + rate,0);
    return Math.abs(gain(sum(run.trace.slice(-20,-10)),sum(run.trace.slice(-10))));
  };
  function renderTrace() {
    const full = choice("time") === "all";
    const end = full ? 225 : 10;
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    const x = t => 31 + t / end * (width - 47);
    const y = n => 16 + (1 - n / 80) * (height - 62);
    const parts = [];
    function label(left, top, value, align = "middle") {
      parts.push('<text fill="currentColor" text-anchor="' + align + '" x="' +
        left + '" y="' + top + '">' + value + '</text>');
    }
    for (let n = 0; n <= 80; n += 20) {
      parts.push('<path stroke="#d6dfe3" d="M31 ' + y(n) + 'H' + x(end) + '"/>');
      label(22, y(n) + 4, n, "end");
    }
    const step = full ? 45 : 2;
    for (let t = 0; t <= end; t += step) label(x(t), y(0) + 18, t);
    label(x(end / 2), height - 3, "Simulation time (ms)");
    for (const run of [on, off]) {
      const color = run === on ? "var(--sea)" : "var(--blue)";
      // The saved times are slightly past integer milliseconds. Clip the
      // connecting segment at the viewport edge, never round the source time.
      const points = run.trace.map(([t,n]) => x(t) + "," + y(n)).join(" ");
      const dash = run === off ? ' stroke-dasharray="6 4"' : "";
      parts.push('<polyline clip-path="url(#time-window)" fill="none" stroke="' + color +
        '" stroke-width="2.6" stroke-linejoin="round"' + dash + ' points="' + points + '"/>');
      const marks = full ? run.trace.slice(-1) : run.trace.filter(([t]) => t <= end);
      marks.forEach(([t,n]) => parts.push('<circle fill="' + color +
        '" r="3" cx="' + x(t) + '" cy="' + y(n) + '"/>'));
    }
    svg.innerHTML = '<defs><clipPath id="time-window"><rect x="30" width="' +
      (x(end) - 30) + '" height="' + height + '"/></clipPath></defs>' + parts.join("");
    text("#duration", full ?
      "The injected run ends at " + fmt(on.ms) + " ms. The baseline continues to " + fmt(off.ms) +
        " ms. The dots mark the final samples. Between the last two ten-sample windows, mean flow changed by " +
        endDrift(on).toFixed(4) + "% with injection and " + endDrift(off).toFixed(4) + "% without it." :
      "Both runs start from rest. Dots mark saved samples. The reported averages come from the ends of the full runs.");
    svg.setAttribute("aria-label", "Outlet flow in g/s, " + (full ? "full runs" : "first 10 milliseconds") +
      ". Injection increases flow faster than the baseline.");
  }
  bind("time", renderTrace);
  renderTrace();
  new ResizeObserver(renderTrace).observe(svg);

  for (const size of [5,4,3]) {
    const a = runs["off" + size].out;
    const b = runs["on" + size].out;
    const row = $("#grid tbody").insertRow();
    if (size === 4) row.className = "base";
    row.innerHTML = '<th scope="row">' + size + ' mm</th><td>' + fmt(a) +
      '</td><td>' + fmt(b) + '</td><td>' + pct(gain(a,b)) + '</td>';
  }
  const models = [
    ["RNG k–ε", on], ["Standard k–ε", runs.standard], ["RNG, rapid distortion", runs.rapid],
    ["Realizable k–ε", runs.realizable], ["Spalart–Allmaras", runs.sa]
  ];
  for (const [label, run] of models) {
    const row = document.createElement("div");
    row.innerHTML = '<span>' + label + '</span><i aria-hidden="true"></i><strong>' + fmt(run.out) + '</strong>';
    row.style.setProperty("--fraction", run.out / 85 * 100 + "%");
    $(".model-rows").appendChild(row);
  }
  function compare() {
    const grid = choice("set") === "grid";
    $("#grid").hidden = !grid;
    $("#models").hidden = grid;
    const flows = models.map(([,run]) => run.out);
    text("#comparison", grid ?
      "The 3 mm runs recorded higher outlet flow than the 4 mm runs by " +
        fmt(gain(off.out, runs.off3.out)) + "% without injection and " +
        fmt(gain(on.out, runs.on3.out)) + "% with injection." :
      "The five injected runs span " + fmt(Math.min(...flows)) + " to " + fmt(Math.max(...flows)) +
        " g/s. I used the 4 mm Realizable case here to keep the base grid consistent across models.");
    text("#limits", (grid ?
      "The injector turbulence length scale also changed, from 3 mm in the 4 mm run to 0.1 mm in the other two. This limits what the comparison can establish about grid independence." :
      "Inlet turbulence settings and run durations varied. Only RNG had a matching baseline. These values compare archived runs and cannot isolate the effect of model choice."));
  }
  bind("set", compare);
  compare();

  function estimate() {
    const liters = storage.volumesL[Number(choice("volume"))];
    const cycleMs = 120000 / storage.rpm;
    const duty = choice("duty") === "timed" ?
      (storage.openMs + storage.rampsMs / 2) / cycleMs : 1;
    const rate = on.jet * storage.injectors * duty; // g/s
    const atmospheric = 101325;
    const abs = gauge => atmospheric + gauge * 6894.757; // psig to Pa absolute
    const low = abs(storage.lowPsig), high = abs(storage.highPsig);
    const volume = liters / 1000;
    const mass = volume * (high-low) * 1000 / (lab.gasConstant * lab.labKelvin);
    const work = p => volume * (p * Math.log(p/atmospheric) - p);
    const used = rate * storage.targetSec; // g drawn from a full tank
    const afterBurst = high - (used/1000) * lab.gasConstant * lab.labKelvin / volume;
    const burstKJ = (work(high)-work(afterBurst)) / 1000;
    const fullKJ = (work(high)-work(low)) / 1000;
    text("#single-flow", fmt(on.jet) + " g/s");
    text("#runtime", Math.round(mass / rate) + " s");
    text("#stored-air", Math.round(mass) + " g");
    text("#demand", Math.round(used) + " g");
    text("#refill", burstKJ.toFixed(1) + " kJ");
    text("#calc-caption", "At " + fmt(rate) + " g/s, the 20-second burst uses " +
      (100 * used/mass).toFixed(1) + "% of the usable air in a full " + liters +
      " L tank. The refill work above replaces that air. A full refill from 100 to 3,000 psig takes " +
      fullKJ.toFixed(1) + " kJ under the same ideal assumptions.");
  }
  bind("volume",estimate);
  bind("duty",estimate);
  estimate();
})();
