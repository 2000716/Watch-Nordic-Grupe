function updateNavState() {
  const scrolled = window.scrollY > 0;
  document.body.classList.toggle("scrolled-y", scrolled);
  document.querySelectorAll(".top-nav, .top-menu").forEach(nav => {
    nav.classList.toggle("scrolled", scrolled);
  });
}

function updateActiveLinks() {
  const currentRoute = window.location.hash.match(/^#\/?([^?]+)/)?.[1] || "welcome";
  const routeByPage = {
    "hovedside.html": ["home", "detail"],
    "serier.html": ["home"],
    "film.html": ["home"],
    "nyheter.html": ["home"],
    "min-liste.html": ["list"],
    "søk.html": ["search"],
    "hvem-ser-på.html": ["profiles"]
  };

  document.querySelectorAll(".top-nav, .top-menu").forEach(nav => {
    nav.querySelectorAll(".nav-links a").forEach(link => {
      const href = (link.getAttribute("href") || "").split("/").pop().toLowerCase();
      const routes = routeByPage[href] || [];
      link.classList.toggle("active", routes.includes(currentRoute) && (currentRoute !== "home" || href === "hovedside.html"));
    });
  });
}

function updateProfileImage() {
  let savedImage = localStorage.getItem("profilbilde");
  if (!savedImage || savedImage === "null" || savedImage === "undefined" || !savedImage.trim()) {
    try {
      const profiles = JSON.parse(localStorage.getItem("watch_nordic_profiles_cache") || "[]");
      const activeIndex = Number.parseInt(localStorage.getItem("aktivProfilIndex") || "0", 10) || 0;
      savedImage = profiles[activeIndex]?.bilde || "";
      if (savedImage) localStorage.setItem("profilbilde", savedImage);
    } catch (error) {
      console.error("Kunne ikke lese profilbildet fra profilbufferen:", error);
    }
  }

  const imageUrl = savedImage && savedImage !== "null" && savedImage !== "undefined" && savedImage.trim()
    ? savedImage
    : "https://res.cloudinary.com/ocv4zhpk/image/upload/v1785856037/Muffins_profil_100_k1qd4h.png";
  document.querySelectorAll(".profil-avatar-img").forEach(image => {
    image.src = imageUrl;
  });
}

function initNav() {
  updateActiveLinks();
  updateNavState();
  updateProfileImage();
}

if (!window.__watchNordicNavListeners) {
  window.addEventListener("spa:routechange", () => {
    updateActiveLinks();
    updateNavState();
    updateProfileImage();
  });
  window.addEventListener("watchnordic:profile-updated", updateProfileImage);
  window.addEventListener("storage", event => {
    if (["profilbilde", "watch_nordic_profiles_cache", "aktivProfilIndex"].includes(event.key)) {
      updateProfileImage();
    }
  });

  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    window.requestAnimationFrame(() => {
      updateNavState();
      ticking = false;
    });
    ticking = true;
  }, { passive: true });

  window.__watchNordicNavListeners = true;
}

window.initNav = initNav;
