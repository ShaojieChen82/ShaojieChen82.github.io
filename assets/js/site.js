(() => {
  const CHINA_MIRROR_SUFFIXES = [
    "tcloudbaseapp.com",
    "app.tcloudbase.com",
    "run.tcloudbase.com"
  ];

  function isChinaMirrorHost() {
    const host = String(location.hostname || "").toLowerCase();
    return CHINA_MIRROR_SUFFIXES.some((suffix) =>
      host === suffix || host.endsWith(`.${suffix}`)
    );
  }

  function installTrackVideoFallbacks(root = document) {
    const local = location.hostname === "127.0.0.1" || location.protocol === "file:";
    if (!isChinaMirrorHost() && !local) return;

    const replacements = [
      "assets/img/motorsport/galleries/testing active aero on track gingerman.web.mp4",
      "assets/img/motorsport/galleries/testing full active aero on track grattan.web.mp4"
    ];
    root.querySelectorAll(".youtube-embed iframe, .mv3-youtube-frame iframe").forEach((iframe, index) => {
      const source = replacements[index];
      if (!source) return;
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      const track = index === 0 ? "GingerMan Raceway" : "Grattan Raceway";
      video.setAttribute("aria-label", track);
      const card = iframe.closest("article");
      card.querySelector("h3").textContent = track;
      // The private preview blocks remote frames. Keep the original videos available by link.
      if (local) {
        const link = document.createElement("a");
        link.className = "original-track-link";
        link.href = "https://www.youtube.com/watch?v=" + new URL(iframe.src).pathname.split("/").pop();
        link.rel = "noopener noreferrer";
        link.target = "_blank";
        link.textContent = (index === 0 ? "Sebring" : "Homestead-Miami") + " on YouTube ↗";
        card.appendChild(link);
      }
      const sourceElement = document.createElement("source");
      sourceElement.src = source;
      sourceElement.type = "video/mp4";
      video.appendChild(sourceElement);
      iframe.replaceWith(video);
    });
  }

  function installChinaMirrorApiRouter() {
    if (!isChinaMirrorHost() || window.__PORTFOLIO_CHINA_API_ROUTER__) return;

    const nativeFetch = window.fetch.bind(window);
    const globalApiHost = "portfolio-api.cheerioov2.workers.dev";

    window.fetch = function routedPortfolioFetch(input, init) {
      try {
        const raw = input instanceof Request ? input.url : String(input);
        const original = new URL(raw, location.href);

        if (original.hostname === globalApiHost) {
          const local = new URL(location.origin);
          local.pathname = `/portfolio-api${original.pathname}`.replace(/\/{2,}/g, "/");
          local.search = original.search;

          // Current portfolio API calls use URL strings. Preserve Request-based callers too.
          if (input instanceof Request) {
            const method = input.method || "GET";
            const requestInit = {
              method,
              headers: input.headers,
              credentials: input.credentials,
              cache: input.cache,
              redirect: input.redirect,
              referrer: input.referrer,
              referrerPolicy: input.referrerPolicy,
              integrity: input.integrity,
              keepalive: input.keepalive,
              signal: input.signal,
              ...init
            };
            if (method !== "GET" && method !== "HEAD" && !requestInit.body) {
              requestInit.body = input.body;
            }
            return nativeFetch(local.toString(), requestInit);
          }

          return nativeFetch(local.toString(), init);
        }
      } catch (_) {
        // Fall back to the browser's normal fetch behavior.
      }

      return nativeFetch(input, init);
    };

    window.__PORTFOLIO_CHINA_API_ROUTER__ = true;
    window.__PORTFOLIO_CHINA_MIRROR__ = true;
    document.documentElement.dataset.deliveryRegion = "china-mirror";
  }

  function loadClassicScript(src) {
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    document.head.appendChild(script);
  }

  // Must be installed synchronously before analytics/reviews make API requests.
  installChinaMirrorApiRouter();
  window.installTrackVideoFallbacks = installTrackVideoFallbacks;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => installTrackVideoFallbacks(), { once: true });
  } else installTrackVideoFallbacks();

  const independentMobile = window.matchMedia("(max-width: 767px)").matches
    && ["home", "faq", "contact"].includes(document.body?.dataset.page || "");

  // Mobile v3 owns presentation/mode behavior on these pages, so avoid booting the
  // desktop portfolio DOM/media system there. Analytics remains global.
  if (!independentMobile) loadClassicScript("assets/js/site-core.js?v=24");
  loadClassicScript("assets/js/analytics.js?v=3");
})();
