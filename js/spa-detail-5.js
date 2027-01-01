
  import { auth, db } from "../firebase-oppsett.js";
  import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
  import { doc, getDoc, setDoc, collection, query, limit, getDocs } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

  /* ==========================================
     1. GLOBALE TILSTANDER & CACHING
     ========================================== */
  let currentUser = null;
  let aktivProfil = localStorage.getItem("aktivProfil") || "Hovedprofil";
  let aktivProfilIndex = parseInt(localStorage.getItem("aktivProfilIndex") || "0", 10);
  let heleProfilArrayet = [];
  let status = "ikke-påbegynt";
  let minListe = [];

  let data = null;
  let type = "film";
  let navn = "";
  let nå = new Date();
  let erUpublisert = false;
  let erUtgått = false;
  let erUtilgjengelig = false;

  let watchBtn, addToListBtn, bgImg, mobilePlayBtn, inlineControls;
  let inlineControlsTimer = null;

  // SIKKERHET: Stripper potensielt skadelig kode og tagger
  function sanitizeInput(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // SIKKERHET: Validerer URL-er
  function erTryggUrl(url) {
    if (!url || typeof url !== "string") return false;
    try {
      const parsed = new URL(url, window.location.origin);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch (e) {
      return false;
    }
  }

  function isCurrentDetail() {
    const route = window.location.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0];
    return route === "detail" && new URLSearchParams(window.location.search).get("navn") === navn;
  }

  function hideDetailLoader() {
    const loader = document.querySelector('#spa-root > .spa-view[data-route="detail"] #page-loader');
    if (!loader) return;
    loader.classList.add("fade-out");
    loader.style.pointerEvents = "none";
    setTimeout(() => loader.remove(), 300);
  }

  function showDetailLoadError() {
    const loader = document.querySelector('#spa-root > .spa-view[data-route="detail"] #page-loader');
    if (!loader) return;

    const message = document.createElement("p");
    message.textContent = "Filminformasjonen kunne ikke lastes.";

    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.textContent = "Tilbake til hjem";
    backButton.addEventListener("click", () => window.spaNavigate("Hovedside.html"));

    loader.classList.add("detail-load-error");
    loader.replaceChildren(message, backButton);
  }

  async function lastDataFraFirebase() {
    try {
      const params = new URLSearchParams(window.location.search);
      navn = sanitizeInput(params.get("navn"));

      if (!navn) {
        window.spaNavigate("Hovedside.html");
        return;
      }

      const cacheKey = `media_cache_${navn}`;
      const cachedData = sessionStorage.getItem(cacheKey);

      if (cachedData) {
        try {
          const parsed = JSON.parse(cachedData);
          data = parsed.data;
          type = parsed.type;
        } catch (e) {
          sessionStorage.removeItem(cacheKey);
        }
      }

      // OPTIMALISERING: Kjører spørringer i parallell (Promise.all) i stedet for sekvensielt
      if (!data) {
        const filmRef = doc(db, "filmer", navn);
        const serieRef = doc(db, "serier", navn);

        const [filmSnap, serieSnap] = await Promise.all([
          getDoc(filmRef),
          getDoc(serieRef)
        ]);

        if (filmSnap.exists()) {
          type = "film";
          data = filmSnap.data();
        } else if (serieSnap.exists()) {
          type = "serie";
          data = serieSnap.data();
        }

        if (data) {
          sessionStorage.setItem(cacheKey, JSON.stringify({ data, type }));
        }
      }

      if (!data) {
        window.spaNavigate("Hovedside.html");
        return;
      }

      nå = new Date();
      erUpublisert = data.publisert === false || (data.publishDate && new Date(data.publishDate) > nå);
      erUtgått = data.expireDate && nå > new Date(data.expireDate);
      erUtilgjengelig = erUpublisert || erUtgått;

    } catch (err) {
      console.error("Feil ved henting av mediedata:", err);
    }
  }

  /* ==========================================
     2. HOVEDFUNKSJON
     ========================================== */
  async function init() {
    await lastDataFraFirebase();

    if (!isCurrentDetail()) return;
    if (!data) {
      showDetailLoadError();
      return;
    }

    watchBtn = document.getElementById("watchBtn");
    addToListBtn = document.getElementById("addToListBtn");
    bgImg = document.getElementById("backgroundImage");
    mobilePlayBtn = document.getElementById("mobilePlayBtn");
    inlineControls = document.getElementById("inlinePlayerControls");

    document.title = data.tittel ? `${data.tittel} - Watch Nordic` : "Watch Nordic";

    oppdaterBakgrunnsBilde();
    
    let resizeTimeout;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(oppdaterBakgrunnsBilde, 150);
    }, { passive: true });

    // Logo
    const fLogo = document.querySelector(".film-logo");
    const logoContainer = document.querySelector(".logo-container");
    if (fLogo) {
      if (data.logo && data.logo.trim() !== "" && erTryggUrl(data.logo)) {
        fLogo.src = data.logo;
      } else {
        fLogo.style.display = "none";
        if (logoContainer && !logoContainer.querySelector(".text-logo")) {
          const titleEl = document.createElement("div");
          titleEl.className = "text-logo";
          titleEl.textContent = data.tittel || "";
          logoContainer.appendChild(titleEl);
        }
      }
    }

    // Beskrivelse
    const descEl = document.querySelector(".description");
    if (descEl) {
      const fullText = data.beskrivelse || "";
      const ordGrense = 20;
      const ordArray = fullText.split(/\s+/);

      if (ordArray.length > ordGrense) {
        descEl.textContent = ordArray.slice(0, ordGrense).join(" ") + "... ";
        const moreBtn = document.createElement("button");
        moreBtn.className = "more-btn";
        moreBtn.textContent = "Mer";
        descEl.appendChild(moreBtn);

        moreBtn.addEventListener("click", () => {
          const overlay = document.createElement("div");
          overlay.className = "popup-overlay";
          
          const popupBox = document.createElement("div");
          popupBox.className = "popup-box";

          const closeBtn = document.createElement("button");
          closeBtn.className = "close-btn";
          closeBtn.type = "button";
          closeBtn.setAttribute("aria-label", "Lukk beskrivelse");
          closeBtn.textContent = "×";

          const textPara = document.createElement("p");
          textPara.textContent = fullText;

          popupBox.appendChild(closeBtn);
          popupBox.appendChild(textPara);
          overlay.appendChild(popupBox);

          document.body.appendChild(overlay);
          
          // OPPRYDDING: Forhindrer minnelekkasje ved opprydding av listeners
          const lukkModal = () => {
            closeBtn.removeEventListener("click", lukkModal);
            overlay.removeEventListener("click", overlayClick);
            overlay.remove();
          };

          const overlayClick = (e) => {
            if (e.target === overlay) lukkModal();
          };

          closeBtn.addEventListener("click", lukkModal);
          overlay.addEventListener("click", overlayClick);
        });
      } else {
        descEl.textContent = fullText;
      }
    }

    // Metadata
    const metadataEl = document.querySelector(".metadata");
    if (metadataEl) {
      metadataEl.replaceChildren();
      const ratingSpan = document.createElement("span");
      ratingSpan.textContent = `⭐ ${data.rating || "-"}`;
      metadataEl.appendChild(ratingSpan);

      if (Array.isArray(data.metadata)) {
        data.metadata.forEach(m => {
          const dot = document.createElement("span");
          dot.textContent = " • ";
          const metaSpan = document.createElement("span");
          metaSpan.textContent = m;
          metadataEl.appendChild(dot);
          metadataEl.appendChild(metaSpan);
        });
      }
    }

    // Skuespillere & Lisens
    const castInfoEl = document.querySelector(".cast-info");
    if (castInfoEl) {
      castInfoEl.replaceChildren();
      const castLabel = type === "film" ? "Regissør" : "Skaper";

      const pCast = document.createElement("p");
      pCast.textContent = `Medvirkende: ${data.skuespillere || "Ukjent"}`;
      castInfoEl.appendChild(pCast);

      const pCreator = document.createElement("p");
      pCreator.textContent = `${castLabel}: ${data.skapere || data.regissor || "Ukjent"}`;
      castInfoEl.appendChild(pCreator);

      if (data.lisens && data.kilde && erTryggUrl(data.kilde)) {
        const pLicence = document.createElement("p");
        pLicence.textContent = "Lisens: ";
        const aLicence = document.createElement("a");
        aLicence.href = data.kilde;
        aLicence.target = "_blank";
        aLicence.rel = "noopener noreferrer";
        aLicence.style.color = "#aaa";
        aLicence.style.textDecoration = "none";
        aLicence.textContent = data.lisens;
        pLicence.appendChild(aLicence);
        castInfoEl.appendChild(pLicence);
      }
    }

    if (erUtilgjengelig && watchBtn) {
      watchBtn.classList.add("locked");
    }

    if (watchBtn) watchBtn.addEventListener("click", handterWatchClick);
    if (addToListBtn) addToListBtn.addEventListener("click", handterListClick);
    if (mobilePlayBtn) mobilePlayBtn.addEventListener("click", startInlinePlayback);
    initInlinePlayerControls();

    initTrailer();

    // Tilgjengelighet
    const availabilityEl = document.getElementById("availabilityInfo");
    if (erUpublisert && availabilityEl) {
      if (data.publisert === false) {
        availabilityEl.textContent = "Ikke tilgjengelig";
      } else if (data.publishDate) {
        const pubDato = new Date(data.publishDate).toLocaleDateString("no-NO", { year: "numeric", month: "short", day: "numeric" });
        availabilityEl.textContent = `Kommer den ${pubDato}`;
      }
    } else if (data.expireDate && availabilityEl) {
      const expire = new Date(data.expireDate);
      const diff = expire - nå;
      if (diff > 365 * 24 * 60 * 60 * 1000) {
        availabilityEl.textContent = "Tilgjengelig lenger enn ett år";
      } else if (diff > 0) {
        const datoFormatert = expire.toLocaleDateString("no-NO", { year: "numeric", month: "short", day: "numeric" });
        availabilityEl.textContent = `Tilgjengelig til: ${datoFormatert}`;
      }
    }

    // Profilbilde
    const lagretBilde = localStorage.getItem("profilbilde");
    const menyProfilbilde = document.getElementById("menyProfilbilde");
    if (lagretBilde && menyProfilbilde && erTryggUrl(lagretBilde)) {
      menyProfilbilde.src = lagretBilde;
    }

    const cachedProfiles = localStorage.getItem("watch_nordic_profiles_cache");
    if (cachedProfiles) {
      try {
        heleProfilArrayet = JSON.parse(cachedProfiles);
        synkroniserLokalData();
      } catch (e) {
        console.error("Feil ved lesing av profil-cache:", e);
      }
    } else {
      oppdaterWatchKnapp();
      oppdaterListeKnapp();
      byggAnbefalingerEllerEpisoder();
    }

    document.body.classList.add("loaded");
    hideDetailLoader();
  }

  /* ==========================================
     3. DYNAMISKE UI-OPPDATERINGSFUNKSJONER
     ========================================== */
  function oppdaterBakgrunnsBilde() {
    if (!bgImg || !data) return;
    const heroEl = document.querySelector(".hero");
    const erMobil = window.innerWidth <= 768;
    const bildeUrl = (erMobil && data.bakgrunnMobil) ? data.bakgrunnMobil : (data.bakgrunn || "");

    if (heroEl) heroEl.style.backgroundColor = "#050F11";
    bgImg.style.opacity = "0";

    if (erTryggUrl(bildeUrl)) {
      bgImg.onload = () => {
        bgImg.style.opacity = "1";
        if (heroEl) heroEl.style.backgroundColor = "transparent";
      };
      bgImg.onerror = () => {
        bgImg.style.opacity = "0";
        if (heroEl) heroEl.style.backgroundColor = "#050F11";
      };
      bgImg.src = bildeUrl;
    } else {
      bgImg.removeAttribute("src");
      bgImg.style.opacity = "0";
      if (heroEl) heroEl.style.backgroundColor = "#050F11";
    }
  }

  function oppdaterWatchKnapp() {
    if (!watchBtn) return;
    let icon = watchBtn.querySelector("i") || document.createElement("i");
    let text = watchBtn.querySelector("span") || document.createElement("span");

    if (!watchBtn.querySelector("i")) watchBtn.prepend(icon);
    if (!watchBtn.querySelector("span")) watchBtn.appendChild(text);

    watchBtn.classList.remove("paabegynt");

    if (erUtgått) {
      icon.className = "fas fa-ban";
      text.textContent = " Utgått";
      return;
    }

    if (erUpublisert) {
      icon.className = "fas fa-lock";
      text.textContent = " Kommer snart";
      return;
    }

    if (status === "påbegynt") {
      watchBtn.classList.add("paabegynt");
      icon.className = "fas fa-play";
      text.textContent = " Gjenoppta";
    } else if (status === "ferdig") {
      icon.className = "fas fa-check";
      text.textContent = type === "film" ? " Sett ferdig" : " Ferdig";
    } else {
      icon.className = "fas fa-play";
      text.textContent = type === "film" ? " Se nå" : " Se episode";
    }
  }

  function oppdaterListeKnapp() {
    if (!addToListBtn) return;
    let icon = addToListBtn.querySelector("i") || document.createElement("i");
    let text = addToListBtn.querySelector("span") || document.createElement("span");

    if (!addToListBtn.querySelector("i")) addToListBtn.prepend(icon);
    if (!addToListBtn.querySelector("span")) addToListBtn.appendChild(text);

    if (minListe.includes(`${type}:${navn}`)) {
      icon.className = "fas fa-check";
      text.textContent = " Lagt til i Min liste";
    } else {
      icon.className = "fas fa-plus";
      text.textContent = " Legg til i Min liste";
    }
  }

  /* ==========================================
     4. DATA-SYNKRONISERING OG BRUKERSESJON
     ========================================== */
  function sjekkAldersgrense(profilData) {
    if (!profilData?.isKids || !data) return true;
    if (!Array.isArray(data.metadata)) return false;

    const egnetForBarn = data.metadata.some(meta => {
      if (typeof meta !== "string") return false;
      const value = meta.toLowerCase();
      return value.includes("barn")
        || value.includes("familie")
        || value.includes("animasjon")
        || value === "alle";
    });
    if (!egnetForBarn) return false;

    const ratingValues = data.metadata.flatMap(meta => {
      if (typeof meta !== "string") return [];
      const matches = meta.matchAll(/(?:^|\D)(18|16|15|12|9|6)\s*(?:\+|\u00e5r)?(?=$|[\s,;:|)])/gi);
      return Array.from(matches, match => Number.parseInt(match[1], 10));
    });
    const contentAge = ratingValues.length ? Math.max(...ratingValues) : 0;
    const maximumAge = /^(a|alle)$/i.test(String(profilData.maksAldersgrense || "12"))
      ? 0
      : Number.parseInt(profilData.maksAldersgrense, 10) || 12;

    return contentAge <= maximumAge;
  }

  function synkroniserLokalData() {
    let profilData = heleProfilArrayet.find(p => p.navn === aktivProfil) || heleProfilArrayet[aktivProfilIndex];

    if (profilData) {
      if (watchBtn) {
        const aldersBegrenset = !sjekkAldersgrense(profilData);
        watchBtn.disabled = erUtilgjengelig || aldersBegrenset;
        watchBtn.classList.toggle("locked", erUtilgjengelig || aldersBegrenset);
        if (mobilePlayBtn) {
          mobilePlayBtn.disabled = erUtilgjengelig || aldersBegrenset;
          mobilePlayBtn.title = aldersBegrenset
            ? "Denne profilen har ikke tilgang på grunn av aldersgrense."
            : "";
        }
        if (aldersBegrenset) {
          watchBtn.title = "Denne profilen har ikke tilgang på grunn av aldersgrense.";
        } else {
          watchBtn.removeAttribute("title");
        }
      }

      status = (profilData.historikk && profilData.historikk[navn]) ? profilData.historikk[navn] : "ikke-påbegynt";
      minListe = profilData.minListe || [];

      oppdaterWatchKnapp();
      oppdaterListeKnapp();
      byggAnbefalingerEllerEpisoder();
    }
  }

  async function lagreProfilDataTilSkyen() {
    if (!currentUser) return;

    let indeks = heleProfilArrayet.findIndex(p => p.navn === aktivProfil);
    if (indeks === -1) {
      indeks = aktivProfilIndex;
    }
    if (!heleProfilArrayet[indeks]) return;

    if (!heleProfilArrayet[indeks].historikk) heleProfilArrayet[indeks].historikk = {};
    heleProfilArrayet[indeks].historikk[navn] = status;
    heleProfilArrayet[indeks].minListe = minListe;

    localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(heleProfilArrayet));

    try {
      const userDocRef = doc(db, "users", currentUser.uid);
      await setDoc(userDocRef, { profiler: heleProfilArrayet }, { merge: true });
    } catch (err) {
      console.error("Feil ved bakgrunnslagring til skyen:", err);
    }
  }

  onAuthStateChanged(auth, async (user) => {
    if (user) {
      currentUser = user;
      try {
        const userDocRef = doc(db, "users", user.uid);
        const docSnap = await getDoc(userDocRef);

        if (docSnap.exists()) {
          heleProfilArrayet = docSnap.data().profiler || [];
          localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(heleProfilArrayet));
          synkroniserLokalData();
        }
      } catch (err) {
        console.error("Feil ved henting av brukerdata:", err);
      }
    } else {
      localStorage.removeItem("watch_nordic_profiles_cache");
      sessionStorage.clear();
      window.spaNavigate("index.html");
    }
  });

  window.addEventListener("spa:routechange", (event) => {
    if (event.detail?.route !== "detail" || !isCurrentDetail()) return;

    aktivProfil = localStorage.getItem("aktivProfil") || "Hovedprofil";
    aktivProfilIndex = parseInt(localStorage.getItem("aktivProfilIndex") || "0", 10);
    const cachedProfiles = localStorage.getItem("watch_nordic_profiles_cache");
    if (cachedProfiles) {
      try {
        heleProfilArrayet = JSON.parse(cachedProfiles);
      } catch (error) {
        console.error("Feil ved lesing av profil-cache:", error);
      }
    }
    synkroniserLokalData();
  });

  /* ==========================================
     5. KLIKKHÅNDTERERE OG SPILLER-RUTING
     ========================================== */
  async function handterWatchClick() {
    if (erUpublisert || erUtgått || watchBtn.disabled) return;

    status = "påbegynt";
    oppdaterWatchKnapp();
    lagreProfilDataTilSkyen();

    const returUrl = encodeURIComponent(window.location.href);

    if (type === "film") {
      window.spaNavigate(`./film-mal.html?navn=${encodeURIComponent(navn)}&returUrl=${returUrl}`);
    } else if (type === "serie" && data.sesonger) {
      const sisteEpKey = `${navn}-siste-episode`;
      let sisteEp = null;
      try {
        sisteEp = JSON.parse(localStorage.getItem(sisteEpKey));
      } catch (e) {
        console.warn("Kunne ikke lese avspillingsfremdrift.");
      }

      let sesongNr, epNr;

      if (sisteEp && data.sesonger[sisteEp.sesong]?.episoder[sisteEp.episode]) {
        sesongNr = sisteEp.sesong;
        epNr = sisteEp.episode;
      } else {
        sesongNr = Object.keys(data.sesonger)[0];
        epNr = Object.keys(data.sesonger[sesongNr].episoder)[0];
      }
      window.spaNavigate(`./film-mal.html?navn=${encodeURIComponent(navn)}&sesong=${encodeURIComponent(sesongNr)}&episode=${encodeURIComponent(epNr)}&returUrl=${returUrl}`);
    }
  }

  function getInlineEpisode() {
    const sesonger = data.sesonger || {};
    let sisteEp = null;
    try {
      sisteEp = JSON.parse(localStorage.getItem(`${navn}-siste-episode`));
    } catch (error) {
      console.warn("Kunne ikke lese avspillingsfremdrift.");
    }

    const sisteEpisode = sisteEp
      ? sesonger[sisteEp.sesong]?.episoder?.[sisteEp.episode]
      : null;
    const sisteVideoUrl = sisteEpisode?.videoUrl || sisteEpisode?.video || sisteEpisode?.src || "";
    if (erTryggUrl(sisteVideoUrl)) {
      return {
        sesong: sisteEp.sesong,
        episode: sisteEp.episode,
        videoUrl: sisteVideoUrl,
        subtitleUrl: sisteEpisode.subtitleUrl || ""
      };
    }

    for (const [sesongNr, sesong] of Object.entries(sesonger)) {
      for (const [episodeNr, episode] of Object.entries(sesong.episoder || {})) {
        const videoUrl = episode.videoUrl || episode.video || episode.src || "";
        if (erTryggUrl(videoUrl)) {
          return {
            sesong: sesongNr,
            episode: episodeNr,
            videoUrl,
            subtitleUrl: episode.subtitleUrl || ""
          };
        }
      }
    }
    return null;
  }

  function getInlineVideoUrl() {
    if (!data) return "";
    if (type === "serie") return getInlineEpisode()?.videoUrl || "";
    const videoUrl = data.videoUrl || data.video || data.src || "";
    return erTryggUrl(videoUrl) ? videoUrl : "";
  }

  async function startInlinePlayback() {
    if (!mobilePlayBtn || mobilePlayBtn.disabled || erUtilgjengelig) return;

    const inlineEpisode = type === "serie" ? getInlineEpisode() : null;
    const videoUrl = inlineEpisode?.videoUrl || getInlineVideoUrl();
    const trailerVideo = document.getElementById("trailerVideo");
    const heroEl = document.querySelector(".hero");
    if (!videoUrl || !trailerVideo || !heroEl) return;

    if (inlineEpisode) {
      localStorage.setItem(`${navn}-siste-episode`, JSON.stringify({
        sesong: inlineEpisode.sesong,
        episode: inlineEpisode.episode
      }));
    }

    const subtitleUrl = inlineEpisode?.subtitleUrl || data.subtitleUrl || "";
    const subtitleTrack = document.getElementById("inlineSubtitleTrack");
    const captionsButton = document.getElementById("inlineCaptionsBtn");
    if (subtitleTrack) {
      if (subtitleTrack.track) subtitleTrack.track.mode = "disabled";
      if (erTryggUrl(subtitleUrl)) {
        subtitleTrack.src = subtitleUrl;
        if (captionsButton) captionsButton.hidden = false;
      } else {
        subtitleTrack.removeAttribute("src");
        if (captionsButton) captionsButton.hidden = true;
      }
    }

    trailerVideo.pause();
    trailerVideo.src = videoUrl;
    trailerVideo.controls = false;
    trailerVideo.muted = false;
    trailerVideo.preload = "metadata";
    trailerVideo.style.display = "block";
    trailerVideo.style.opacity = "1";
    heroEl.classList.add("inline-playing");
    if (bgImg) bgImg.style.opacity = "0";
    mobilePlayBtn.hidden = true;
    if (inlineControls) {
      inlineControls.hidden = false;
      inlineControls.classList.remove("is-hidden");
    }
    updateInlinePlayerControls(trailerVideo);
    trailerVideo.addEventListener("error", () => {
      console.warn("Kunne ikke laste avspillingen på denne enheten.");
      stopInlinePlayback();
    }, { once: true });

    try {
      await trailerVideo.play();
      status = "påbegynt";
      oppdaterWatchKnapp();
      lagreProfilDataTilSkyen();
      showInlineControls(true);
    } catch (error) {
      console.warn("Kunne ikke starte avspillingen på denne enheten.", error);
      stopInlinePlayback();
    }
  }

  function stopInlinePlayback() {
    const video = document.getElementById("trailerVideo");
    const subtitleTrack = document.getElementById("inlineSubtitleTrack");
    const captionsButton = document.getElementById("inlineCaptionsBtn");
    const heroEl = document.querySelector(".hero");
    if (!video || !heroEl) return;

    clearTimeout(inlineControlsTimer);
    inlineControlsTimer = null;
    video.pause();
    video.controls = false;
    video.removeAttribute("src");
    if (subtitleTrack) {
      if (subtitleTrack.track) subtitleTrack.track.mode = "disabled";
      subtitleTrack.removeAttribute("src");
    }
    video.load();
    video.style.display = "none";
    video.style.opacity = "0";
    heroEl.classList.remove("inline-playing");
    if (inlineControls) {
      inlineControls.hidden = true;
      inlineControls.classList.remove("is-hidden");
    }
    if (captionsButton) {
      captionsButton.hidden = true;
      captionsButton.classList.remove("is-active");
      captionsButton.setAttribute("aria-pressed", "false");
      captionsButton.setAttribute("aria-label", "Slå på undertekster");
    }
    if (bgImg) bgImg.style.opacity = "1";
    if (mobilePlayBtn) mobilePlayBtn.hidden = false;
  }

  function showInlineControls(autoHide) {
    if (!inlineControls || inlineControls.hidden) return;
    clearTimeout(inlineControlsTimer);
    inlineControls.classList.remove("is-hidden");

    const video = document.getElementById("trailerVideo");
    if (autoHide && video && !video.paused) {
      inlineControlsTimer = setTimeout(() => {
        inlineControls.classList.add("is-hidden");
      }, 3500);
    }
  }

  function formatInlineTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainingSeconds = total % 60;
    const time = `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}` : time;
  }

  function updateInlinePlayerControls(video) {
    if (!video) return;
    const playButton = document.getElementById("inlinePlayPauseBtn");
    const muteButton = document.getElementById("inlineMuteBtn");
    const seek = document.getElementById("inlineSeek");
    const volume = document.getElementById("inlineVolume");
    const currentTime = document.getElementById("inlineCurrentTime");
    const duration = document.getElementById("inlineDuration");

    if (playButton) {
      playButton.innerHTML = video.paused
        ? '<i class="fas fa-play" aria-hidden="true"></i>'
        : '<i class="fas fa-pause" aria-hidden="true"></i>';
      playButton.setAttribute("aria-label", video.paused ? "Spill av" : "Pause");
    }
    if (muteButton) {
      const muted = video.muted || video.volume === 0;
      muteButton.innerHTML = muted
        ? '<i class="fas fa-volume-xmark" aria-hidden="true"></i>'
        : '<i class="fas fa-volume-high" aria-hidden="true"></i>';
      muteButton.setAttribute("aria-label", muted ? "Slå på lyd" : "Demp lyd");
    }
    const captionsButton = document.getElementById("inlineCaptionsBtn");
    if (captionsButton) {
      const captionsEnabled = Array.from(video.textTracks || []).some(track => track.mode === "showing");
      captionsButton.classList.toggle("is-active", captionsEnabled);
      captionsButton.setAttribute("aria-pressed", String(captionsEnabled));
      captionsButton.setAttribute("aria-label", captionsEnabled ? "Slå av undertekster" : "Slå på undertekster");
    }
    if (seek) {
      const total = Number.isFinite(video.duration) ? video.duration : 0;
      seek.max = String(total);
      seek.value = String(total ? Math.min(video.currentTime, total) : 0);
    }
    if (volume) volume.value = String(video.muted ? 0 : video.volume);
    if (currentTime) currentTime.textContent = formatInlineTime(video.currentTime);
    if (duration) duration.textContent = formatInlineTime(video.duration);
  }

  function initInlinePlayerControls() {
    const video = document.getElementById("trailerVideo");
    if (!video) return;

    const playButton = document.getElementById("inlinePlayPauseBtn");
    const rewindButton = document.getElementById("inlineRewindBtn");
    const forwardButton = document.getElementById("inlineForwardBtn");
    const muteButton = document.getElementById("inlineMuteBtn");
    const exitButton = document.getElementById("inlineExitBtn");
    const captionsButton = document.getElementById("inlineCaptionsBtn");
    const fullscreenButton = document.getElementById("inlineFullscreenBtn");
    const seek = document.getElementById("inlineSeek");
    const volume = document.getElementById("inlineVolume");

    if (playButton) {
      playButton.addEventListener("click", () => {
        if (video.paused) {
          video.play().catch(error => console.warn("Kunne ikke starte avspillingen.", error));
        } else {
          video.pause();
        }
      });
    }
    if (rewindButton) {
      rewindButton.addEventListener("click", () => {
        video.currentTime = Math.max(0, video.currentTime - 10);
      });
    }
    if (forwardButton) {
      forwardButton.addEventListener("click", () => {
        const end = Number.isFinite(video.duration) ? video.duration : video.currentTime + 10;
        video.currentTime = Math.min(end, video.currentTime + 10);
      });
    }
    if (muteButton) {
      muteButton.addEventListener("click", () => {
        video.muted = !video.muted;
        updateInlinePlayerControls(video);
      });
    }
    if (exitButton) exitButton.addEventListener("click", stopInlinePlayback);
    if (captionsButton) {
      captionsButton.addEventListener("click", () => {
        const tracks = Array.from(video.textTracks || []);
        const captionsEnabled = tracks.some(track => track.mode === "showing");
        tracks.forEach(track => {
          track.mode = captionsEnabled ? "disabled" : "showing";
        });
        updateInlinePlayerControls(video);
      });
    }
    if (seek) {
      seek.addEventListener("input", () => {
        const value = Number(seek.value);
        if (Number.isFinite(value)) video.currentTime = value;
      });
    }
    if (volume) {
      volume.addEventListener("input", () => {
        video.volume = Number(volume.value);
        video.muted = video.volume === 0;
        updateInlinePlayerControls(video);
      });
    }
    if (fullscreenButton) {
      fullscreenButton.addEventListener("click", async () => {
        if (!inlineControls) return;
        clearTimeout(inlineControlsTimer);
        inlineControlsTimer = null;
        inlineControls.hidden = true;
        video.controls = true;
        try {
          if (typeof video.webkitEnterFullscreen === "function") {
            video.webkitEnterFullscreen();
          } else if (typeof video.requestFullscreen === "function") {
            await video.requestFullscreen();
          } else {
            throw new Error("Fullskjerm støttes ikke av denne nettleseren.");
          }
        } catch (error) {
          video.controls = false;
          inlineControls.hidden = false;
          console.warn("Kunne ikke åpne videoen i fullskjerm.", error);
        }
      });
    }

    const heroEl = document.querySelector(".hero");
    const updateFullscreenState = () => {
      const inlinePlaybackActive = heroEl?.classList.contains("inline-playing") || false;
      const isFullscreen = inlinePlaybackActive
        && (document.fullscreenElement === video || video.webkitDisplayingFullscreen === true);
      video.controls = isFullscreen;
      if (inlineControls) inlineControls.hidden = !inlinePlaybackActive || isFullscreen;
      if (inlinePlaybackActive && !isFullscreen) showInlineControls(!video.paused);
    };

    video.addEventListener("webkitbeginfullscreen", () => {
      clearTimeout(inlineControlsTimer);
      inlineControlsTimer = null;
      video.controls = true;
      if (inlineControls) inlineControls.hidden = true;
    });
    video.addEventListener("webkitendfullscreen", updateFullscreenState);
    document.addEventListener("fullscreenchange", updateFullscreenState);
    video.addEventListener("click", () => showInlineControls(!video.paused));
    video.addEventListener("play", () => showInlineControls(true));
    video.addEventListener("pause", () => showInlineControls(false));
    video.addEventListener("ended", () => showInlineControls(false));
    if (inlineControls) {
      inlineControls.addEventListener("pointerdown", () => showInlineControls(!video.paused));
    }
    ["play", "pause", "timeupdate", "loadedmetadata", "durationchange", "volumechange", "ended"].forEach(eventName => {
      video.addEventListener(eventName, () => updateInlinePlayerControls(video));
    });
    updateInlinePlayerControls(video);
  }

  async function handterListClick() {
    if (!currentUser) return;
    const key = `${type}:${navn}`;

    if (!minListe.includes(key)) {
      minListe.push(key);
    } else {
      minListe = minListe.filter(f => f !== key);
    }

    oppdaterListeKnapp();
    lagreProfilDataTilSkyen();
  }

  /* ==========================================
     6. EPISODELISTING & OPTIMALISERTE ANBEFALINGER
     ========================================== */
  function visSesong(sesongNr) {
    const seasonButtons = document.getElementById("seasonButtons");
    const episodeGallery = document.getElementById("episodeGallery");

    document.querySelectorAll(".season-btn").forEach(b => b.classList.remove("active"));
    if (seasonButtons) {
      Array.from(seasonButtons.children)
        .find(b => b.textContent === `Sesong ${sesongNr}`)
        ?.classList.add("active");
    }

    if (!episodeGallery) return;
    episodeGallery.replaceChildren();
    const episoder = data.sesonger[sesongNr].episoder || {};

    Object.keys(episoder).forEach(epNr => {
      const ep = episoder[epNr];
      const erLåst = ep.publishDate && new Date(ep.publishDate) > nå;

      const epCard = document.createElement("div");
      epCard.className = `episode-card ${erLåst ? 'locked' : ''}`;

      const epBilde = erTryggUrl(ep.thumbnail) ? ep.thumbnail : "";

      const thumbDiv = document.createElement("div");
      thumbDiv.className = "episode-thumb";
      
      const img = document.createElement("img");
      img.src = epBilde;
      img.alt = ep.tittel || '';
      img.loading = "lazy"; // OPTIMALISERING: Lazy loading av miniatyrbilder
      img.decoding = "async";
      thumbDiv.appendChild(img);

      if (erLåst) {
        const dato = new Date(ep.publishDate).toLocaleDateString("no-NO", { day: "numeric", month: "short" });
        const lockOverlay = document.createElement("div");
        lockOverlay.className = "lock-overlay";

        const lockIcon = document.createElement("i");
        lockIcon.className = "fas fa-clock";
        const lockText = document.createElement("span");
        lockText.textContent = dato;

        lockOverlay.appendChild(lockIcon);
        lockOverlay.appendChild(lockText);
        thumbDiv.appendChild(lockOverlay);
      } else {
        const playOverlay = document.createElement("div");
        playOverlay.className = "play-overlay";

        const playIcon = document.createElement("i");
        playIcon.className = "fas fa-play";
        playOverlay.appendChild(playIcon);
        thumbDiv.appendChild(playOverlay);
      }

      const infoDiv = document.createElement("div");
      infoDiv.className = "episode-info";

      const titleDiv = document.createElement("div");
      titleDiv.className = "episode-title";
      titleDiv.textContent = `Episode ${epNr}: ${ep.tittel || ''}`;

      const metaDiv = document.createElement("div");
      metaDiv.className = "episode-meta";
      metaDiv.textContent = ep.varighet || '';

      const descDiv = document.createElement("div");
      descDiv.className = "episode-desc";
      descDiv.textContent = ep.beskrivelse || '';

      infoDiv.appendChild(titleDiv);
      infoDiv.appendChild(metaDiv);
      infoDiv.appendChild(descDiv);

      epCard.appendChild(thumbDiv);
      epCard.appendChild(infoDiv);

      if (!erLåst) {
        epCard.addEventListener("click", () => {
          localStorage.setItem(`${navn}-siste-episode`, JSON.stringify({ sesong: sesongNr, episode: epNr }));
          const returUrl = encodeURIComponent(window.location.href);
          window.spaNavigate(`./film-mal.html?navn=${encodeURIComponent(navn)}&sesong=${encodeURIComponent(sesongNr)}&episode=${encodeURIComponent(epNr)}&returUrl=${returUrl}`);
        });
      }
      episodeGallery.appendChild(epCard);
    });
  }

  async function byggAnbefalingerEllerEpisoder() {
    const recommendationsDiv = document.querySelector(".recommendations");
    if (!recommendationsDiv || !data) return;

    if (type === "serie" && data.sesonger) {
      if (document.getElementById("seasonButtons")) return;

      recommendationsDiv.replaceChildren();
      const seasonButtons = document.createElement("div");
      seasonButtons.className = "season-buttons";
      seasonButtons.id = "seasonButtons";

      const episodeGallery = document.createElement("div");
      episodeGallery.className = "episode-gallery";
      episodeGallery.id = "episodeGallery";

      recommendationsDiv.appendChild(seasonButtons);
      recommendationsDiv.appendChild(episodeGallery);
      const sesongNumre = Object.keys(data.sesonger);

      if (seasonButtons) {
        sesongNumre.forEach((s, idx) => {
          const btn = document.createElement("button");
          btn.textContent = `Sesong ${s}`;
          btn.className = "season-btn";
          if (idx === 0) btn.classList.add("active");
          btn.addEventListener("click", () => visSesong(s));
          seasonButtons.appendChild(btn);
        });
      }

      if (sesongNumre.length > 0) visSesong(sesongNumre[0]);

    } else {
      const gallery = document.getElementById("recommendationGallery");
      if (!gallery || gallery.children.length > 0 || gallery.dataset.laster === "true") return;
      gallery.dataset.laster = "true";

      const tittelEl = document.querySelector(".recommendations h2");
      if (tittelEl) tittelEl.textContent = "Filmer du kanskje vil like";

      try {
        let filmer = [];
        const cacheAnbefalinger = sessionStorage.getItem("anbefalinger_cache");

        if (cacheAnbefalinger) {
          filmer = JSON.parse(cacheAnbefalinger);
        } else {
          const q = query(collection(db, "filmer"), limit(10));
          const filmerSnap = await getDocs(q);
          filmerSnap.forEach(d => filmer.push({ id: d.id, ...d.data() }));
          sessionStorage.setItem("anbefalinger_cache", JSON.stringify(filmer));
        }

        let antallVist = 0;
        filmer.forEach(item => {
          const nøkkel = item.id;
          const erGjeldende = nøkkel === navn;
          const erPublisert = item.publisert !== false && (!item.publishDate || new Date(item.publishDate) <= nå);

          if (!erGjeldende && erPublisert && antallVist < 6) {
            const card = document.createElement("div");
            card.className = "movie-card";

            const bildeUrl = (erTryggUrl(item.poster) ? item.poster : (erTryggUrl(item.bakgrunn) ? item.bakgrunn : ''));

            const img = document.createElement("img");
            img.src = bildeUrl;
            img.alt = item.tittel || '';
            img.loading = "lazy"; // OPTIMALISERING: Lazy loading av filmanbefalinger
            img.decoding = "async";

            const overlay = document.createElement("div");
            overlay.className = "movie-overlay";
            
            const title = document.createElement("div");
            title.className = "movie-title";
            title.textContent = item.tittel || '';

            overlay.appendChild(title);
            card.appendChild(img);
            card.appendChild(overlay);

            card.addEventListener("click", () => {
              window.spaNavigate(`film.html?navn=${encodeURIComponent(nøkkel)}`);
            });
            gallery.appendChild(card);
            antallVist++;
          }
        });
      } catch (e) {
        console.error("Feil ved henting av anbefalinger:", e);
      } finally {
        gallery.dataset.laster = "false";
      }
    }
  }

  /* ==========================================
     7. VIDEO/TRAILER & MOBIL-STØTTE
     ========================================== */
  function initTrailer() {
    if (!data) return;
    const trailerVideo = document.getElementById("trailerVideo");
    const videoControls = document.getElementById("videoControls");
    const pauseBtn = document.getElementById("pauseBtn");
    const soundBtn = document.getElementById("soundBtn");

    const erMobil = window.innerWidth <= 768;
    const erTelefon = window.innerWidth <= 767;

    if (erTelefon) {
      if (trailerVideo) {
        trailerVideo.pause();
        trailerVideo.removeAttribute("src");
        trailerVideo.controls = false;
        trailerVideo.style.display = "none";
      }
      if (videoControls) videoControls.style.display = "none";
      if (mobilePlayBtn) {
        mobilePlayBtn.hidden = !getInlineVideoUrl();
        mobilePlayBtn.disabled = erUtilgjengelig;
      }
      if (bgImg) bgImg.style.opacity = "1";
      return;
    }

    if (data.trailer && data.trailer.trim() !== "" && erTryggUrl(data.trailer) && trailerVideo && !erMobil) {
      trailerVideo.src = data.trailer;
      trailerVideo.preload = "metadata";
      trailerVideo.muted = true;
      trailerVideo.playsInline = true;

      trailerVideo.addEventListener("error", () => {
        console.warn("Trailer-feil. Viser bakgrunnsbilde isteden.");
        if (trailerVideo) trailerVideo.style.display = "none";
        if (videoControls) videoControls.style.display = "none";
        if (bgImg) bgImg.style.opacity = "1";
      });

      setTimeout(() => {
        if (bgImg) bgImg.style.opacity = "0";
        trailerVideo.style.opacity = "1";
        trailerVideo.play().catch(() => {
          if (bgImg) bgImg.style.opacity = "1";
          trailerVideo.style.opacity = "0";
        });
        if (videoControls) videoControls.style.opacity = "1";
      }, 1000);

      trailerVideo.addEventListener("ended", () => {
        trailerVideo.style.opacity = "0";
        if (bgImg) bgImg.style.opacity = "1";
        if (videoControls) videoControls.style.opacity = "0";
      });

      if (pauseBtn) {
        pauseBtn.addEventListener("click", () => {
          if (trailerVideo.paused) {
            trailerVideo.play();
            pauseBtn.innerHTML = '<i class="fas fa-pause"></i>';
          } else {
            trailerVideo.pause();
            pauseBtn.innerHTML = '<i class="fas fa-play"></i>';
          }
        });
      }

      if (soundBtn) {
        soundBtn.addEventListener("click", () => {
          trailerVideo.muted = !trailerVideo.muted;
          soundBtn.innerHTML = trailerVideo.muted ? '<i class="fas fa-volume-mute"></i>' : '<i class="fas fa-volume-up"></i>';
        });
      }
    } else {
      if (trailerVideo) trailerVideo.style.display = "none";
      if (videoControls) videoControls.style.display = "none";
      if (bgImg) bgImg.style.opacity = "1";
    }
  }

  let ticking = false;
  function oppdaterTopNavTilstand() {
    const nav = document.querySelector(".top-nav");
    if (!nav) return;

    const erToppen = window.scrollY <= 0;
    document.body.classList.toggle("scrolled-y", !erToppen);
    nav.classList.toggle("scrolled", !erToppen);
  }

  window.addEventListener("scroll", () => {
    if (!ticking) {
      window.requestAnimationFrame(() => {
        oppdaterTopNavTilstand();
        ticking = false;
      });
      ticking = true;
    }
  }, { passive: true });

  oppdaterTopNavTilstand();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
