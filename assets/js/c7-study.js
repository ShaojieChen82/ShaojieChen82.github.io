/* Shared desktop and phone entry points. Load the studies only near the viewport. */
(() => {
  const jobs = new Map();
  function load(name) {
    if (!jobs.has(name)) {
      jobs.set(name, new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "assets/js/c7-" + name + ".js?v=4";
        script.onload = resolve;
        script.onerror = () => { jobs.delete(name); reject(new Error("Study unavailable")); };
        document.head.append(script);
      }));
    }
    return jobs.get(name);
  }

  const sections = new Set(["motorsport-projects", "aero-lab", "lap-lab",
    ...[window.MS_CONTENT, window.CHP_CONTENT].flatMap(data => data?.projects.map(p => p.id) || [])]);
  const targetId = () => {
    const id = location.hash.slice(1).replace(/^mobile-/, "");
    return id === "professional-projects" ? "e200" : id;
  };
  function goToStudy() {
    const id = targetId();
    if (!sections.has(id)) return;
    const panel = document.getElementById("mobile-" + id) || document.getElementById(id);
    if (panel?.offsetWidth) panel.scrollIntoView({block: "start", behavior: "instant"});
  }

  // The mode switch and phone layout are installed by separate, deferred scripts.
  // Keep a direct link aligned as those layouts settle, until the reader interacts.
  if (sections.has(targetId())) {
    const initial = location.hash;
    const stop = new AbortController();
    let frame;
    const align = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!stop.signal.aborted && location.hash === initial) goToStudy();
      });
    };
    const layout = new ResizeObserver(align);
    layout.observe(document.body);
    const finish = () => {
      layout.disconnect();
      cancelAnimationFrame(frame);
      stop.abort();
    };
    for (const type of ["wheel", "pointerdown", "touchstart", "keydown", "hashchange"]) {
      window.addEventListener(type, finish, {passive:true, signal:stop.signal});
    }
    window.addEventListener("load", () => {
      align();
      document.fonts.ready.then(align);
      setTimeout(finish, 1800);
    }, {once:true,signal:stop.signal});
  }

  class Study extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({mode: "open"});
    }
    connectedCallback() {
      this.style.cssText = "display:block;min-width:0;scroll-margin-top:calc(var(--bar-height) + 8px);margin:24px 0";
      this.shadowRoot.innerHTML = '<link rel="stylesheet" href="assets/css/c7-study.css?v=4"><div class="study"><div class="loading">Loading the study…</div></div>';
      this.controller = new AbortController();
      this.watch = new IntersectionObserver(entries => {
        if (entries.some(item => item.isIntersecting)) {
          this.watch.disconnect();
          this.start(this.controller.signal);
        }
      }, {rootMargin: "480px"});
      this.watch.observe(this);
    }
    async start(signal) {
      const flow = this.dataset.study === "aero-lab";
      const root = this.shadowRoot.querySelector(".study");
      try {
        await Promise.all([load("data"), load(flow ? "flow" : "laps")]);
        if (signal.aborted) return;
        (flow ? window.C7Flow : window.C7Laps)(root, window.C7_DATA, signal);
        root.querySelector(".jump").addEventListener("click", e => {
          e.preventDefault();
          const hash = e.currentTarget.hash;
          if (location.hash !== hash) history.pushState(null, "", hash);
          goToStudy();
        });
      } catch (e) {
        console.error(e);
        root.innerHTML = '<button type="button">Reload study</button>';
        root.firstChild.onclick = () => this.start(signal);
      }
    }
    disconnectedCallback() {
      this.watch?.disconnect();
      this.controller?.abort();
    }
  }
  customElements.define("c7-study", Study);
  window.addEventListener("hashchange", goToStudy);
})();
