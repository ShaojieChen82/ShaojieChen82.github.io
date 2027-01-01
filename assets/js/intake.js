(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const {bench, runs} = window.INTAKE_DATA;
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

  const deltaAir = on.air - off.air;
  const additional = deltaAir + on.jet;
  const ambientShare = 100 * deltaAir / additional;
  const simulated = gain(off.out, on.out);
  const measured = gain(bench.off, bench.on);
  text("#gain", pct(simulated));
  text("#outlets", fmt(off.out) + " → " + fmt(on.out) + " g/s");
  text("#extra", "+" + fmt(additional) + " g/s");
  text("#air", fmt(deltaAir) + " g/s");
  text("#jet", fmt(on.jet) + " g/s");
  $("#ambient").style.width = ambientShare + "%";
  text("#ambient", Math.round(ambientShare) + "%");
  text("#supply", 100 - Math.round(ambientShare) + "%");
  text("#bench-gain", fmt(measured) + "%");
  text("#gap", fmt(Math.abs(measured - simulated)) + " percentage points " +
    (simulated < measured ? "lower" : "higher"));
  text("#cfm", fmt(bench.off) + " and " + fmt(bench.on) + " CFM");
  text("#formula", "(" + fmt(bench.on) + " − " + fmt(bench.off) + ") / " +
    fmt(bench.off) + " = " + fmt(measured) + "%");

  const svg = $("#history");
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
        " ms. The dots mark the final samples." :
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
      "Reducing the base grid from 4 to 3 mm raised outlet flow by " +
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
})();
