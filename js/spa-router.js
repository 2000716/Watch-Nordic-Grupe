import inlineHandlers from "./spa-inline-handlers.js";

const root = document.getElementById("spa-root");
const templates = new Map(
  Array.from(document.querySelectorAll("template[data-route]"), template => [
    template.dataset.route,
    template
  ])
);
const viewCache = new Map();
const stylesheetCache = new Map();
const loadedScripts = new Set();
const prefetchedAssets = new Set();
const routesWithParamState = new Set(["detail", "player", "account", "profile-image"]);
const routeByFile = new Map([
  ["index.html", "welcome"],
  ["innlogging.html", "login"],
  ["hovedside.html", "home"],
  ["søk.html", "search"],
  ["min-liste.html", "list"],
  ["film.html", "detail"],
  ["filminfo.html", "detail"],
  ["serie.html", "detail"],
  ["film-mal.html", "player"],
  ["konto.html", "account"],
  ["hvem-ser-på.html", "profiles"],
  ["velgprofilbilde.html", "profile-image"],
  ["om.html", "about"],
  ["kontakt.html", "contact"],
  ["hjelp.html", "contact"],
  ["personvern.html", "privacy"],
  ["passordfeil.html", "login"],
  ["serier.html", "home"],
  ["nyheter.html", "home"]
]);

let activeView = null;
let latestNavigationId = 0;
let pendingSectionScroll = null;
let activeHeroTransition = null;
const readyDetails = new Set();

function clearHeroTransition() {
  if (!activeHeroTransition) return;
  window.clearTimeout(activeHeroTransition.timeout);
  activeHeroTransition.clone.remove();
  activeHeroTransition = null;
}

function finishHeroTransition(transition) {
  if (activeHeroTransition !== transition) return;
  window.clearTimeout(transition.timeout);
  transition.clone.style.transition = "opacity 160ms ease";
  transition.clone.style.opacity = "0";
  window.setTimeout(() => {
    if (activeHeroTransition !== transition) return;
    transition.clone.remove();
    activeHeroTransition = null;
  }, 170);
}

function navigateWithHero(target, image) {
  const rect = image.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    window.spaNavigate(target);
    return;
  }

  clearHeroTransition();
  const clone = image.cloneNode(false);
  const computedStyle = window.getComputedStyle(image);
  clone.src = image.currentSrc || image.src;
  clone.alt = "";
  clone.setAttribute("aria-hidden", "true");
  Object.assign(clone.style, {
    position: "fixed",
    zIndex: "30001",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: "0",
    maxWidth: "none",
    maxHeight: "none",
    objectFit: computedStyle.objectFit,
    objectPosition: computedStyle.objectPosition,
    borderRadius: computedStyle.borderRadius,
    pointerEvents: "none",
    transform: "none",
    opacity: "1"
  });
  document.body.appendChild(clone);

  const transition = {
    clone,
    targetName: new URL(target, window.location.href).searchParams.get("navn"),
    timeout: window.setTimeout(() => finishHeroTransition(transition), 12000)
  };
  activeHeroTransition = transition;

  const animation = clone.animate([
    {
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      borderRadius: computedStyle.borderRadius
    },
    {
      left: "0px",
      top: "0px",
      width: "100vw",
      height: "100dvh",
      borderRadius: "0px"
    }
  ], {
    duration: 350,
    easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    fill: "forwards"
  });

  animation.finished.then(() => {
    if (activeHeroTransition !== transition) return;
    Object.assign(clone.style, {
      left: "0px",
      top: "0px",
      width: "100vw",
      height: "100dvh",
      borderRadius: "0px"
    });
    animation.cancel();
    window.spaNavigate(target);
  }).catch(() => {});
}

window.addEventListener("spa:detail-ready", event => {
  const name = event.detail?.name;
  if (typeof name !== "string") return;
  readyDetails.add(name);
  if (activeHeroTransition?.targetName === name) {
    finishHeroTransition(activeHeroTransition);
  }
});

window.addEventListener("spa:routechange", event => {
  if (activeHeroTransition && event.detail?.route !== "detail") {
    clearHeroTransition();
  }
});

window.addEventListener("spa:home-rendered", () => {
  if (!pendingSectionScroll) return;
  const scroll = pendingSectionScroll;
  pendingSectionScroll = null;
  scroll();
});

function getViewCacheKey(route, params) {
  const query = params.toString();
  return routesWithParamState.has(route) && query ? `${route}?${query}` : route;
}

function getRouteFromLocation() {
  const hash = window.location.hash.replace(/^#\/?/, "");
  const hashRoute = hash.split(/[?&]/, 1)[0];
  const file = decodeURIComponent(window.location.pathname.split("/").pop()).toLowerCase();

  if (templates.has(hashRoute)) {
    const params = new URLSearchParams(window.location.search);
    if (hashRoute === "home" && file === "serier.html") {
      return { route: hashRoute, params, section: "managed-gallery:serier" };
    }
    if (hashRoute === "home" && file === "nyheter.html") {
      return { route: hashRoute, params, section: "managed-gallery:alle" };
    }
    if (hashRoute === "home" && file === "film.html") {
      return { route: hashRoute, params, section: "managed-gallery:filmer" };
    }
    return { route: hashRoute, params };
  }

  if (hashRoute.startsWith("film-")) {
    const id = decodeURIComponent(hashRoute.slice(5));
    return { route: "detail", params: new URLSearchParams({ navn: id }) };
  }

  const route = routeByFile.get(file) || "welcome";
  const params = new URLSearchParams(window.location.search);
  if (file === "serier.html") {
    return { route, params, section: "managed-gallery:serier" };
  }
  if (file === "nyheter.html") {
    return { route, params, section: "managed-gallery:alle" };
  }
  if (file === "film.html") {
    return { route: "home", params, section: "managed-gallery:filmer" };
  }
  return { route, params };
}

function resolveTarget(target) {
  const url = new URL(target, window.location.href);
  if (url.origin !== window.location.origin) return null;

  const hashRoute = url.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0];
  if (templates.has(hashRoute)) {
    return { route: hashRoute, params: new URLSearchParams(url.search), url };
  }

  if (hashRoute.startsWith("film-")) {
    const id = decodeURIComponent(hashRoute.slice(5));
    return { route: "detail", params: new URLSearchParams({ navn: id }), url };
  }

  const fileName = decodeURIComponent(url.pathname.split("/").pop());
  const file = fileName.toLowerCase();
  if (fileName === "Film.html") {
    return { route: "home", params: new URLSearchParams(url.search), url, section: "managed-gallery:filmer" };
  }
  const route = routeByFile.get(file);
  if (!route) return null;

  if (file === "serier.html") {
    return { route, params: new URLSearchParams(url.search), url, section: "managed-gallery:serier" };
  }
  if (file === "nyheter.html") {
    return { route, params: new URLSearchParams(url.search), url, section: "managed-gallery:alle" };
  }

  return { route, params: new URLSearchParams(url.search), url };
}

function setStyles(template, route) {
  const links = Array.from(template.content.querySelectorAll("link[data-spa-style]"));
  const activeStyles = [];
  const stylePromises = [];

  for (const marker of links) {
    const href = new URL(marker.dataset.href, window.location.href).href;
    const cacheKey = `${route}:${href}`;
    let link = stylesheetCache.get(cacheKey);
    if (!link) {
      link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.dataset.spaOwner = route;

      // Sikrer at vi venter til stilarket er ferdig lastet (Fjerner rå koder/blaffring)
      const cssPromise = new Promise(resolve => {
        let settled = false;
        const timeout = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          stylesheetCache.delete(cacheKey);
          link.remove();
          console.warn("Stilark lasting tok for lang tid:", href);
          resolve();
        }, 3000);
        link.onload = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          resolve();
        };
        link.onerror = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          stylesheetCache.delete(cacheKey);
          link.remove();
          console.error("Kunne ikke laste stilark:", href);
          resolve();
        };
      });
      stylePromises.push(cssPromise);

      document.head.appendChild(link);
      stylesheetCache.set(cacheKey, link);
    }
    activeStyles.push(link);
  }

  return Promise.all(stylePromises).then(() => {
    for (const style of stylesheetCache.values()) {
      style.disabled = !activeStyles.includes(style);
    }
  });
}

function createView(route, template, routeKey) {
  const container = document.createElement("div");
  container.className = "spa-view";
  container.dataset.route = route;

  const fragment = template.content.cloneNode(true);
  const scriptMarkers = Array.from(fragment.querySelectorAll('script[type="application/x-spa-script"]'));
  fragment.querySelectorAll("[data-spa-style]").forEach(marker => marker.remove());
  scriptMarkers.forEach(marker => marker.remove());
  container.appendChild(fragment);

  return {
    route,
    routeKey,
    title: template.dataset.title || "Watch Nordic",
    bodyClass: template.dataset.bodyClass || "",
    bodyStyle: template.dataset.bodyStyle || "",
    container,
    scripts: scriptMarkers.map(marker => ({
      src: marker.dataset.spaSrc,
      type: marker.dataset.spaType || ""
    })),
    initialized: false
  };
}

function loadScript(scriptInfo, routeKey) {
  const sourceUrl = new URL(scriptInfo.src, window.location.href).href;
  const url = scriptInfo.type === "module"
    ? `${sourceUrl}${sourceUrl.includes("?") ? "&" : "?"}spaView=${encodeURIComponent(routeKey)}`
    : sourceUrl;
  const cacheKey = scriptInfo.type === "module"
    ? `${routeKey}:${scriptInfo.type}:${url}`
    : `classic:${url}`;
  if (loadedScripts.has(cacheKey)) return Promise.resolve(true);

  return new Promise(resolve => {
    const script = document.createElement("script");
    if (scriptInfo.type) script.type = scriptInfo.type;
    script.src = url;
    script.onload = () => {
      loadedScripts.add(cacheKey);
      resolve(true);
    };
    script.onerror = () => {
      console.error("Kunne ikke laste side-script:", url);
      script.remove();
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

function prefetchRoute(target) {
  const resolved = resolveTarget(target);
  if (!resolved) return;

  const template = templates.get(resolved.route);
  if (!template) return;

  const routeKey = getViewCacheKey(resolved.route, resolved.params);
  const assets = [];

  for (const marker of template.content.querySelectorAll("link[data-spa-style]")) {
    assets.push({ href: marker.dataset.href, type: "style" });
  }

  for (const marker of template.content.querySelectorAll('script[type="application/x-spa-script"]')) {
    const type = marker.dataset.spaType || "";
    if (type === "module" && routesWithParamState.has(resolved.route)) continue;
    let href = marker.dataset.spaSrc;
    if (type === "module") {
      href += `${href.includes("?") ? "&" : "?"}spaView=${encodeURIComponent(routeKey)}`;
    }
    assets.push({ href, type: type === "module" ? "module" : "script" });
  }

  for (const asset of assets) {
    const url = new URL(asset.href, window.location.href);
    if (url.origin !== window.location.origin || prefetchedAssets.has(url.href)) continue;

    const preload = document.createElement("link");
    preload.rel = asset.type === "module" ? "modulepreload" : "prefetch";
    if (asset.type !== "module") preload.as = asset.type;
    preload.href = url.href;
    document.head.appendChild(preload);
    prefetchedAssets.add(url.href);
  }
}

async function activateView(view, section, navigationId) {
  await setStyles(templates.get(view.route), view.route);
  if (navigationId !== latestNavigationId) return;

  if (activeView && activeView !== view) {
    activeView.container.querySelectorAll("video").forEach(video => video.pause());
    window.dispatchEvent(new Event("spa:leave"));
    window.dispatchEvent(new Event("beforeunload"));
    activeView.bodyClass = document.body.className;
    activeView.bodyStyle = document.body.getAttribute("style") || "";
    activeView.title = document.title;
    activeView.container.classList.add("is-leaving");
    const leaveDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 190;
    await new Promise(resolve => window.setTimeout(resolve, leaveDuration));
    if (navigationId !== latestNavigationId) return;
    activeView.container.remove();
    activeView = null;
  }

  document.title = view.title;
  document.body.className = view.bodyClass;
  if (view.bodyStyle) document.body.setAttribute("style", view.bodyStyle);
  else document.body.removeAttribute("style");

  root.removeAttribute("data-spa-loading");
  view.container.classList.remove("is-leaving");
  if (view.container.parentElement !== root) {
    root.replaceChildren(view.container);
  }
  activeView = view;

  if (!view.initialized) {
    let scriptsLoaded = true;
    for (const script of view.scripts) {
      if (!await loadScript(script, view.routeKey)) scriptsLoaded = false;
      if (navigationId !== latestNavigationId) return;
    }
    view.initialized = scriptsLoaded;
    if (typeof window.initNav === "function") window.initNav();
    // MERK: Fjernet uønsket DOMContentLoaded-utsendelse som krasjet moduler
  }

  if (navigationId !== latestNavigationId) return;

  const detailName = view.route === "detail"
    ? new URLSearchParams(window.location.search).get("navn")
    : null;
  if (detailName && readyDetails.has(detailName)) {
    window.dispatchEvent(new CustomEvent("spa:detail-ready", { detail: { name: detailName } }));
  }

  window.dispatchEvent(new CustomEvent("spa:routechange", {
    detail: { route: view.route, params: new URLSearchParams(window.location.search) }
  }));

  if (section?.startsWith("managed-gallery:")) {
    const scrollToGallery = () => {
      if (navigationId !== latestNavigationId) return true;
      const requestedType = section.slice("managed-gallery:".length);
      const galleries = Array.from(document.querySelectorAll(".managed-gallery-section"));
      const target = galleries.find(item => item.dataset.galleryType === requestedType)
        || galleries.find(item => item.dataset.galleryType === "alle");
      if (!target) return false;
      target.scrollIntoView();
      return true;
    };
    requestAnimationFrame(() => {
      if (!scrollToGallery()) pendingSectionScroll = scrollToGallery;
    });
  } else if (section) {
    requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView());
  } else {
    pendingSectionScroll = null;
    window.scrollTo(0, 0);
  }
}

async function render(route, params = new URLSearchParams(), section) {
  const template = templates.get(route);
  if (!template) {
    console.error("Fant ikke SPA-view:", route);
    return;
  }

  const routeKey = getViewCacheKey(route, params);
  let view = viewCache.get(routeKey);
  if (!view) {
    view = createView(route, template, routeKey);
    viewCache.set(routeKey, view);
  }

  const navigationId = ++latestNavigationId;
  pendingSectionScroll = null;
  await activateView(view, section, navigationId);
}

window.spaNavigate = async function(target, options = {}) {
  const resolved = resolveTarget(target);
  if (
    activeHeroTransition
    && (resolved?.route !== "detail" || resolved.params.get("navn") !== activeHeroTransition.targetName)
  ) {
    clearHeroTransition();
  }
  if (!resolved) {
    window.location.assign(target);
    return;
  }

  const query = resolved.params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}#/${resolved.route}`;
  if (options.replace) history.replaceState({ route: resolved.route }, "", nextUrl);
  else history.pushState({ route: resolved.route }, "", nextUrl);

  await render(resolved.route, resolved.params, resolved.section);
};

function isModifiedClick(event) {
  return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

function runInlineHandler(eventName, event) {
  const element = event.target.closest(`[data-spa-${eventName}]`);
  if (!element) return false;

  const handlerId = element.getAttribute(`data-spa-${eventName}`);
  const handler = inlineHandlers[handlerId];
  if (typeof handler !== "function") return false;

  if (eventName === "click") event.preventDefault();
  handler.call(element, event);
  return true;
}

for (const eventName of ["click", "input", "change", "submit"]) {
  document.addEventListener(eventName, event => runInlineHandler(eventName, event), true);
}

document.addEventListener("click", event => {
  if (event.defaultPrevented || isModifiedClick(event)) return;

  const link = event.target.closest("a[href]");
  const homeView = document.querySelector('#spa-root > .spa-view[data-route="home"]');
  if (
    link
    && homeView?.contains(link)
    && link.matches(".gallery-item, .top10-item, .continue-item")
    && link.querySelector("img")
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const resolved = resolveTarget(link.href);
    if (resolved?.route === "detail" && activeView?.route === "home") {
      event.preventDefault();
      event.stopImmediatePropagation();
      navigateWithHero(link.href, link.querySelector("img"));
      return;
    }
  }

  if (link && !link.target && !link.hasAttribute("download")) {
    const rawHref = link.getAttribute("href")?.trim() || "";
    if (rawHref === "#") {
      event.preventDefault();
      return;
    }
    if (rawHref.startsWith("#") && !rawHref.startsWith("#/") && !rawHref.startsWith("#film-")) {
      return;
    }

    const resolved = resolveTarget(link.href);
    if (resolved) {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.spaNavigate(link.href);
      return;
    }
  }

  const clickable = event.target.closest("[onclick]");
  const inlineNavigation = clickable?.getAttribute("onclick")?.match(/^\s*window\.location\.href\s*=\s*(['"])(.*?)\1\s*;?\s*$/);
  if (inlineNavigation && resolveTarget(inlineNavigation[2])) {
    event.preventDefault();
    event.stopImmediatePropagation();
    window.spaNavigate(inlineNavigation[2]);
  }
}, true);

for (const eventName of ["pointerover", "focusin"]) {
  document.addEventListener(eventName, event => {
    const link = event.target.closest("a[href]");
    if (link && !link.target && !link.hasAttribute("download")) {
      prefetchRoute(link.href);
    }
  }, { passive: true });
}

window.addEventListener("popstate", () => {
  clearHeroTransition();
  const { route, params, section } = getRouteFromLocation();
  render(route, params, section);
});

const initial = getRouteFromLocation();
render(initial.route, initial.params, initial.section);