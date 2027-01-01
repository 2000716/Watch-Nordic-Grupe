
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

  let watchBtn, addToListBtn, mobileAddToListBtn, mobileTrailerBtn, mobileShareBtn, trailerModal, trailerFrame, trailerCloseBtn, bgImg, mobilePlayBtn, inlineControls, inlineVideoLoader;
  let inlineControlsTimer = null;
  let inlineProgressTimer = null;
  let inlineVideoLoaderTimer = null;
  let inlineVideoElement = null;
  let inlinePlaybackKind = "";
  let inlineProgressId = "";
  let inlineEpisodeData = null;
  let inlineProgressFinished = false;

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

  function visBeskrivelsePopup(fullText, title = "", detailData = null) {
    const trigger = document.activeElement;
    const overlay = document.createElement("div");
    overlay.className = "popup-overlay";

    const popupBox = document.createElement("div");
    popupBox.className = "popup-box";
    popupBox.setAttribute("role", "dialog");
    popupBox.setAttribute("aria-modal", "true");
    popupBox.setAttribute("aria-label", title || "Beskrivelse");
    popupBox.setAttribute("tabindex", "-1");

    const closeBtn = document.createElement("button");
    closeBtn.className = "close-btn";
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Lukk beskrivelse");
    closeBtn.textContent = "×";

    const heading = document.createElement("h2");
    heading.className = "description-popup-title";
    heading.textContent = title || "Beskrivelse";

    const metadata = Array.isArray(detailData?.metadata)
      ? detailData.metadata.filter(item => typeof item === "string" && item.trim()).join(" • ")
      : "";
    const metadataText = document.createElement("p");
    metadataText.className = "description-popup-metadata";
    metadataText.textContent = metadata;

    const toText = value => {
      if (Array.isArray(value)) return value.filter(item => typeof item === "string" && item.trim()).join(", ");
      return typeof value === "string" ? value.trim() : "";
    };
    const audioLanguages = (Array.isArray(detailData?.audioLanguages) ? detailData.audioLanguages : [])
      .map(language => typeof language === "string" ? language : language.label || language.code)
      .filter(Boolean);
    const infoValues = [
      ["Studio", toText(detailData?.studio)],
      ["Utgivelsesår", toText(detailData?.utgivelsesaar) || toText(detailData?.metadata?.[0])],
      ["Lengde", toText(detailData?.lengde) || toText(detailData?.metadata?.[3])],
      ["Aldersgrense", toText(detailData?.aldersgrense) || toText(detailData?.metadata?.[1])],
      ["Opphavsregion", toText(detailData?.opphavsregion)],
      ["Språk", toText(detailData?.sprak) || audioLanguages.join(", ")]
    ];
    const infoSection = document.createElement("section");
    infoSection.className = "description-popup-info";
    const infoHeading = document.createElement("h3");
    infoHeading.textContent = "Informasjon";
    const infoList = document.createElement("dl");
    infoList.className = "description-popup-info-list";
    infoValues.forEach(([label, value]) => {
      const row = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value || "Ikke oppgitt";
      row.append(term, description);
      infoList.appendChild(row);
    });
    infoSection.append(infoHeading, infoList);

    const descriptionHeading = document.createElement("h3");
    descriptionHeading.className = "description-popup-description-heading";
    descriptionHeading.textContent = "Beskrivelse";
    const textPara = document.createElement("p");
    textPara.className = "description-popup-text";
    textPara.textContent = fullText;

    if (metadata) {
      popupBox.append(closeBtn, heading, metadataText, infoSection, descriptionHeading, textPara);
    } else {
      popupBox.append(closeBtn, heading, infoSection, descriptionHeading, textPara);
    }
    overlay.appendChild(popupBox);

    const closePopup = () => {
      closeBtn.removeEventListener("click", closePopup);
      overlay.removeEventListener("click", handleOverlayClick);
      document.removeEventListener("keydown", handleKeydown);
      overlay.remove();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
    const handleOverlayClick = event => {
      if (event.target === overlay) closePopup();
    };
    const handleKeydown = event => {
      if (event.key === "Escape") closePopup();
    };

    closeBtn.addEventListener("click", closePopup);
    overlay.addEventListener("click", handleOverlayClick);
    document.addEventListener("keydown", handleKeydown);
    document.body.appendChild(overlay);
    closeBtn.focus();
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
    mobileAddToListBtn = document.getElementById("mobileAddToListBtn");
    mobileTrailerBtn = document.getElementById("mobileTrailerBtn");
    mobileShareBtn = document.getElementById("mobileShareBtn");
    trailerModal = document.getElementById("youtubeTrailerModal");
    trailerFrame = document.getElementById("youtubeTrailerFrame");
    trailerCloseBtn = document.getElementById("youtubeTrailerCloseBtn");
    bgImg = document.getElementById("backgroundImage");
    mobilePlayBtn = document.getElementById("mobilePlayBtn");
    inlineControls = document.getElementById("inlinePlayerControls");
    inlineVideoLoader = document.getElementById("inlineVideoLoader");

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
      if (window.innerWidth <= 767) {
        fLogo.style.display = "none";
        if (logoContainer) {
          let titleEl = logoContainer.querySelector(".text-logo");
          if (!titleEl) {
            titleEl = document.createElement("div");
            titleEl.className = "text-logo";
            logoContainer.appendChild(titleEl);
          }
          titleEl.textContent = data.tittel || "";
        }
      } else if (data.logo && data.logo.trim() !== "" && erTryggUrl(data.logo)) {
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

        moreBtn.addEventListener("click", () => visBeskrivelsePopup(fullText, data.tittel || "", data));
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

    // Skuespillere
    const castInfoEl = document.querySelector(".cast-info");
    if (castInfoEl) {
      castInfoEl.replaceChildren();
      const castLabel = type === "film" ? "Regissør" : "Skaper";

      const legacyCast = document.createElement("div");
      legacyCast.className = "cast-legacy";
      const pCast = document.createElement("p");
      pCast.textContent = `Medvirkende: ${data.skuespillere || "Ukjent"}`;
      legacyCast.appendChild(pCast);

      const pCreator = document.createElement("p");
      pCreator.textContent = `${castLabel}: ${data.skapere || data.regissor || "Ukjent"}`;
      legacyCast.appendChild(pCreator);
      castInfoEl.appendChild(legacyCast);

      const personData = Array.isArray(data.medvirkende) && data.medvirkende.length
        ? data.medvirkende
        : [
            ...(data.skuespillere || "").split(",").map(name => ({ name: name.trim(), role: "Skuespiller" })),
            ...String(data.skapere || data.regissor || "").split(",").map(name => ({ name: name.trim(), role: castLabel }))
          ];
      const people = personData.filter(person => person && typeof person.name === "string" && person.name.trim());
      if (people.length) {
        const gallery = document.createElement("section");
        gallery.className = "mobile-cast-gallery";
        gallery.setAttribute("aria-label", "Medvirkende");

        const heading = document.createElement("h2");
        heading.textContent = "Medvirkende";
        gallery.appendChild(heading);

        const list = document.createElement("div");
        list.className = "mobile-cast-list";
        people.forEach(person => {
          const card = document.createElement("div");
          card.className = "mobile-cast-person";

          const imageWrap = document.createElement("div");
          imageWrap.className = "mobile-cast-photo";
          const profilePath = typeof person.profile_path === "string" ? person.profile_path : "";
          if (/^\/[A-Za-z0-9/_-]+\.(?:jpg|jpeg|png|webp)$/i.test(profilePath)) {
            const image = document.createElement("img");
            image.src = `https://image.tmdb.org/t/p/w185${profilePath}`;
            image.alt = "";
            image.loading = "lazy";
            image.decoding = "async";
            image.addEventListener("error", () => {
              imageWrap.textContent = person.name.trim().charAt(0).toUpperCase();
            }, { once: true });
            imageWrap.appendChild(image);
          } else {
            imageWrap.textContent = person.name.trim().charAt(0).toUpperCase();
          }

          const name = document.createElement("span");
          name.className = "mobile-cast-name";
          name.textContent = person.name.trim();
          card.append(imageWrap, name);

          if (typeof person.role === "string" && person.role.trim()) {
            const role = document.createElement("small");
            role.className = "mobile-cast-role";
            role.textContent = person.role.trim();
            card.appendChild(role);
          }
          list.appendChild(card);
        });
        gallery.appendChild(list);
        castInfoEl.appendChild(gallery);
      }

    }

    if (erUtilgjengelig && watchBtn) {
      watchBtn.classList.add("locked");
    }

    if (watchBtn) watchBtn.addEventListener("click", handterWatchClick);
    if (addToListBtn) addToListBtn.addEventListener("click", handterListClick);
    if (mobileAddToListBtn) mobileAddToListBtn.addEventListener("click", handterListClick);
    if (mobileTrailerBtn) mobileTrailerBtn.addEventListener("click", openYouTubeTrailerPlayer);
    if (mobileShareBtn) mobileShareBtn.addEventListener("click", handterShareClick);
    if (mobilePlayBtn) mobilePlayBtn.addEventListener("click", () => startInlinePlayback());
    if (trailerCloseBtn) trailerCloseBtn.addEventListener("click", closeYouTubeTrailerPlayer);
    if (trailerModal) {
      trailerModal.addEventListener("click", event => {
        if (event.target === trailerModal) closeYouTubeTrailerPlayer();
      });
    }
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && trailerModal && !trailerModal.hidden) {
        closeYouTubeTrailerPlayer();
      }
    });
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

    const detailParams = new URLSearchParams(window.location.search);
    if (window.innerWidth <= 767 && detailParams.get("autoPlayInline") === "1") {
      startInlinePlayback();
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete("autoPlayInline");
      window.history.replaceState(window.history.state, "", currentUrl.href);
    }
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
    const erLagtTil = minListe.includes(`${type}:${navn}`);
    [addToListBtn, mobileAddToListBtn].filter(Boolean).forEach(button => {
      const icon = button.querySelector("i") || document.createElement("i");
      if (!button.querySelector("i")) button.prepend(icon);

      icon.className = erLagtTil ? "fas fa-check" : "fas fa-plus";
      button.setAttribute("aria-label", erLagtTil ? "Fjern fra Min liste" : "Legg til i Min liste");
      button.setAttribute("title", erLagtTil ? "Fjern fra Min liste" : "Legg til i Min liste");
      button.setAttribute("aria-pressed", String(erLagtTil));

      const text = button.querySelector("span");
      if (text) text.textContent = erLagtTil ? " Lagt til i Min liste" : " Legg til i Min liste";
    });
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
    if (event.detail?.route !== "detail" || !isCurrentDetail()) {
      clearInlinePlaybackForNavigation();
      return;
    }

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

  window.addEventListener("spa:leave", clearInlinePlaybackForNavigation);
  window.addEventListener("pagehide", () => saveInlineProgress(false, true));

  /* ==========================================
     5. KLIKKHÅNDTERERE OG SPILLER-RUTING
     ========================================== */
  async function handterWatchClick() {
    if (erUpublisert || erUtgått || watchBtn.disabled) return;

    if (window.innerWidth <= 767) {
      startInlinePlayback();
      return;
    }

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

  function getActiveProfile() {
    return heleProfilArrayet.find(profile => profile?.navn === aktivProfil)
      || heleProfilArrayet[aktivProfilIndex]
      || null;
  }

  function fremdriftTidspunkt(fremdrift) {
    if (Number.isFinite(fremdrift?.lastUpdated)) return fremdrift.lastUpdated;
    const tidspunkt = Date.parse(fremdrift?.sistOppdatert || "");
    return Number.isFinite(tidspunkt) ? tidspunkt : 0;
  }

  function getInlineEpisode(requestedSelection = null) {
    const sesonger = data.sesonger || {};
    const params = new URLSearchParams(window.location.search);
    const requestedSeason = requestedSelection?.sesong || params.get("resumeSeason");
    const requestedEpisode = requestedSelection?.episode || params.get("resumeEpisode");
    if (requestedSeason && requestedEpisode) {
      const episode = sesonger[requestedSeason]?.episoder?.[requestedEpisode];
      const videoUrl = episode?.videoUrl || episode?.video || episode?.src || "";
      if (erTryggUrl(videoUrl)) {
        return {
          sesong: requestedSeason,
          episode: requestedEpisode,
          videoUrl,
          subtitleUrl: episode.subtitleUrl || "",
          progress: getActiveProfile()?.fremdrift?.[`serie-${navn}-s${requestedSeason}-e${requestedEpisode}`]
        };
      }
      return null;
    }

    const progressEntries = Object.values(getActiveProfile()?.fremdrift || {})
      .filter(progress => progress
        && typeof progress === "object"
        && progress.navn === navn
        && progress.sesong !== null
        && progress.sesong !== undefined
        && progress.episode !== null
        && progress.episode !== undefined
        && progress.status !== "ferdig"
        && Number(progress.percent || 0) <= 96)
      .sort((a, b) => fremdriftTidspunkt(b) - fremdriftTidspunkt(a));

    for (const progress of progressEntries) {
      const episode = sesonger[progress.sesong]?.episoder?.[progress.episode];
      const videoUrl = episode?.videoUrl || episode?.video || episode?.src || "";
      if (erTryggUrl(videoUrl)) {
        return {
          sesong: progress.sesong,
          episode: progress.episode,
          videoUrl,
          subtitleUrl: episode.subtitleUrl || "",
          progress
        };
      }
    }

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
        subtitleUrl: sisteEpisode.subtitleUrl || "",
        progress: getActiveProfile()?.fremdrift?.[`serie-${navn}-s${sisteEp.sesong}-e${sisteEp.episode}`]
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

  function setInlineEpisodeSelection(season, episode) {
    const url = new URL(window.location.href);
    url.searchParams.set("resumeSeason", String(season));
    url.searchParams.set("resumeEpisode", String(episode));
    url.searchParams.delete("autoPlayInline");
    window.history.replaceState(window.history.state, "", url.href);
  }

  function getInlineVideoUrl() {
    if (!data) return "";
    if (type === "serie") return getInlineEpisode()?.videoUrl || "";
    const videoUrl = data.videoUrl || data.video || data.src || "";
    return erTryggUrl(videoUrl) ? videoUrl : "";
  }

  function setInlineVideoLoading(isLoading) {
    if (!inlineVideoLoader) return;

    clearTimeout(inlineVideoLoaderTimer);
    inlineVideoLoaderTimer = null;
    inlineVideoLoader.hidden = true;
    if (!isLoading || window.innerWidth > 767 || inlinePlaybackKind !== "content" || !inlineVideoElement) return;

    const video = inlineVideoElement;
    inlineVideoLoaderTimer = setTimeout(() => {
      inlineVideoLoaderTimer = null;
      const stillBuffering = inlinePlaybackKind === "content"
        && inlineVideoElement === video
        && !video.paused
        && !video.ended
        && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
      inlineVideoLoader.hidden = !stillBuffering;
    }, 800);
  }

  function getYouTubeTrailerId() {
    if (typeof data?.trailer !== "string") return "";
    try {
      const url = new URL(data.trailer.trim());
      const host = url.hostname.toLowerCase();
      const isYouTubeHost = host === "youtube.com"
        || host.endsWith(".youtube.com")
        || host === "youtu.be"
        || host.endsWith(".youtu.be")
        || host === "youtube-nocookie.com"
        || host.endsWith(".youtube-nocookie.com");
      if (url.protocol !== "https:" || !isYouTubeHost) return "";

      const pathParts = url.pathname.split("/").filter(Boolean);
      const videoId = host === "youtu.be" || host.endsWith(".youtu.be")
        ? pathParts[0]
        : url.pathname === "/watch"
          ? url.searchParams.get("v")
          : ["embed", "shorts", "live", "v"].includes(pathParts[0])
            ? pathParts[1]
            : "";
      return /^[A-Za-z0-9_-]{11}$/.test(videoId || "") ? videoId : "";
    } catch {
      return "";
    }
  }

  function openYouTubeTrailerPlayer() {
    const videoId = getYouTubeTrailerId();
    if (!videoId || !trailerModal || !trailerFrame) {
      console.warn("Traileren mangler en gyldig YouTube-lenke eller spiller.");
      return;
    }
    if (inlinePlaybackKind === "content") stopInlinePlayback();
    trailerFrame.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`;
    trailerFrame.title = `${data.tittel || "Trailer"} – trailer`;
    trailerModal.hidden = false;
    trailerModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("youtube-trailer-open");
    trailerCloseBtn?.focus();
  }

  function closeYouTubeTrailerPlayer(restoreFocus = true) {
    if (!trailerModal || trailerModal.hidden) return;
    trailerModal.hidden = true;
    trailerModal.setAttribute("aria-hidden", "true");
    trailerFrame?.removeAttribute("src");
    document.body.classList.remove("youtube-trailer-open");
    if (restoreFocus) mobileTrailerBtn?.focus();
  }

  async function startInlinePlayback(requestedSelection = null) {
    if (!mobilePlayBtn || mobilePlayBtn.disabled || erUtilgjengelig) return;

    const inlineEpisode = type === "serie" ? getInlineEpisode(requestedSelection) : null;
    const videoUrl = inlineEpisode?.videoUrl || getInlineVideoUrl();
    const trailerVideo = document.getElementById("trailerVideo");
    const heroEl = document.querySelector(".hero");
    if (!videoUrl || !trailerVideo || !heroEl) return;

    trailerVideo.pause();
    if (inlineProgressId) saveInlineProgress(false, true);
    clearInterval(inlineProgressTimer);
    inlineProgressTimer = null;
    inlineVideoElement = trailerVideo;
    inlinePlaybackKind = "content";
    inlineEpisodeData = inlineEpisode;
    inlineProgressId = inlineEpisode
      ? `serie-${navn}-s${inlineEpisode.sesong}-e${inlineEpisode.episode}`
      : `film-${navn}`;
    inlineProgressFinished = false;
    const savedProgress = inlineEpisode?.progress || getActiveProfile()?.fremdrift?.[inlineProgressId];
    const resumeAt = savedProgress?.status !== "ferdig" ? Number(savedProgress?.currentTime) : 0;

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

    setInlineVideoLoading(true);
    if (Number.isFinite(resumeAt) && resumeAt > 5) {
      trailerVideo.addEventListener("loadedmetadata", () => {
        const resumePosition = Math.min(resumeAt, Math.max(0, trailerVideo.duration - 1));
        trailerVideo.currentTime = resumePosition;
      }, { once: true });
    }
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
      setInlineVideoLoading(false);
      console.warn("Kunne ikke laste avspillingen på denne enheten.");
      stopInlinePlayback();
    }, { once: true });

    try {
      await trailerVideo.play();
      status = "påbegynt";
      oppdaterWatchKnapp();
      inlineProgressTimer = setInterval(() => saveInlineProgress(), 5000);
      saveInlineProgress();
      showInlineControls(true);
    } catch (error) {
      console.warn("Kunne ikke starte avspillingen på denne enheten.", error);
      stopInlinePlayback();
    }
  }

  function saveInlineProgress(forceComplete = false, syncToFirebase = false) {
    const video = inlineVideoElement;
    if (!video || !inlineProgressId) return;

    const profileIndex = heleProfilArrayet.findIndex(profile => profile?.navn === aktivProfil);
    const activeIndex = profileIndex >= 0 ? profileIndex : aktivProfilIndex;
    const profile = heleProfilArrayet[activeIndex];
    if (!profile) return;

    let updated = false;
    if (!inlineProgressFinished && Number.isFinite(video.duration) && video.duration > 0) {
      if (!profile.fremdrift) profile.fremdrift = {};
      if (!profile.historikk) profile.historikk = {};

      const percent = Number(((video.currentTime / video.duration) * 100).toFixed(1));
      const ferdig = forceComplete || percent > 96;
      if (ferdig) {
        delete profile.fremdrift[inlineProgressId];
        profile.historikk[navn] = "ferdig";
        localStorage.removeItem(`progress_${inlineProgressId}`);
        localStorage.removeItem(`progress_${navn}`);
        localStorage.removeItem(`${inlineProgressId}-lastPosition`);
        status = "ferdig";
        inlineProgressFinished = true;
        clearInterval(inlineProgressTimer);
        inlineProgressTimer = null;
        oppdaterWatchKnapp();
      } else {
        const episode = inlineEpisodeData
          ? data.sesonger?.[inlineEpisodeData.sesong]?.episoder?.[inlineEpisodeData.episode]
          : null;
        const sesong = inlineEpisodeData?.sesong;
        const episodeNr = inlineEpisodeData?.episode;
        const episodeTittel = episode?.tittel ? `: ${episode.tittel}` : "";
        const progressTitle = inlineEpisodeData
          ? `${data.tittel || ""} – S${String(sesong).padStart(2, "0")}E${String(episodeNr).padStart(2, "0")}${episodeTittel}`
          : data.tittel || "";

        profile.fremdrift[inlineProgressId] = {
          currentTime: video.currentTime,
          percent,
          status: "paabegynt",
          lastUpdated: Date.now(),
          sistOppdatert: new Date().toISOString(),
          tittel: progressTitle,
          id: inlineProgressId,
          navn,
          sesong: sesong ?? null,
          episode: episodeNr ?? null
        };
        profile.historikk[navn] = "påbegynt";
        status = "påbegynt";
      }
      updated = true;
    }

    if (updated || syncToFirebase) {
      localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(heleProfilArrayet));
    }
    if (syncToFirebase && currentUser) {
      const userDocRef = doc(db, "users", currentUser.uid);
      setDoc(userDocRef, { profiler: heleProfilArrayet }, { merge: true }).catch(error => {
        console.error("Kunne ikke lagre avspillingsfremdrift:", error);
      });
    }
  }

  function clearInlinePlaybackForNavigation() {
    closeYouTubeTrailerPlayer(false);
    setInlineVideoLoading(false);
    if (!inlineVideoElement || !inlinePlaybackKind) return;

    inlineVideoElement.pause();
    saveInlineProgress(false, true);

    clearTimeout(inlineControlsTimer);
    inlineControlsTimer = null;
    clearInterval(inlineProgressTimer);
    inlineProgressTimer = null;
    inlineVideoElement.controls = false;
    inlineVideoElement.removeAttribute("src");
    inlineVideoElement.load();
    inlinePlaybackKind = "";
    inlineProgressId = "";
    inlineEpisodeData = null;
    inlineProgressFinished = false;
  }

  function stopInlinePlayback() {
    const video = inlineVideoElement || document.getElementById("trailerVideo");
    const subtitleTrack = document.getElementById("inlineSubtitleTrack");
    const captionsButton = document.getElementById("inlineCaptionsBtn");
    const heroEl = document.querySelector(".hero");
    if (!video || !heroEl) return;

    setInlineVideoLoading(false);
    video.pause();
    saveInlineProgress(false, true);
    clearTimeout(inlineControlsTimer);
    inlineControlsTimer = null;
    clearInterval(inlineProgressTimer);
    inlineProgressTimer = null;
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
    if (mobilePlayBtn) mobilePlayBtn.hidden = !getInlineVideoUrl();
    inlinePlaybackKind = "";
    inlineProgressId = "";
    inlineEpisodeData = null;
    inlineProgressFinished = false;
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
    if (window.innerWidth <= 767) {
      ["loadstart", "waiting", "stalled"].forEach(eventName => {
        video.addEventListener(eventName, () => setInlineVideoLoading(true));
      });
      ["loadeddata", "canplay", "playing", "error"].forEach(eventName => {
        video.addEventListener(eventName, () => setInlineVideoLoading(false));
      });
    }
    video.addEventListener("click", () => showInlineControls(!video.paused));
    video.addEventListener("play", () => showInlineControls(true));
    video.addEventListener("pause", () => {
      setInlineVideoLoading(false);
      saveInlineProgress();
      showInlineControls(false);
    });
    video.addEventListener("ended", () => {
      setInlineVideoLoading(false);
      saveInlineProgress(true);
      showInlineControls(false);
    });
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

  async function handterShareClick() {
    const url = window.location.href;
    const shareData = {
      title: data?.tittel || "Watch Nordic",
      text: data?.tittel ? `Se ${data.tittel} på Watch Nordic` : "Se på Watch Nordic",
      url
    };

    if (typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.error("Kunne ikke dele lenken:", error);
        }
      }
      return;
    }

    try {
      if (!navigator.clipboard?.writeText) {
        window.prompt("Kopier lenken:", url);
        return;
      }
      await navigator.clipboard.writeText(url);
      const icon = mobileShareBtn?.querySelector("i");
      if (icon) icon.className = "fas fa-check";
      mobileShareBtn?.setAttribute("aria-label", "Lenke kopiert");
      mobileShareBtn?.setAttribute("title", "Lenke kopiert");
      setTimeout(() => {
        if (icon) icon.className = "fas fa-share-nodes";
        mobileShareBtn?.setAttribute("aria-label", "Del lenke");
        mobileShareBtn?.setAttribute("title", "Del lenke");
      }, 1800);
    } catch (error) {
      console.error("Kunne ikke kopiere lenken:", error);
      window.prompt("Kopier lenken:", url);
    }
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
          if (window.innerWidth <= 767) {
            setInlineEpisodeSelection(sesongNr, epNr);
            startInlinePlayback({ sesong: sesongNr, episode: epNr });
            return;
          }
          const returUrl = encodeURIComponent(window.location.href);
          window.spaNavigate(`./film-mal.html?navn=${encodeURIComponent(navn)}&sesong=${encodeURIComponent(sesongNr)}&episode=${encodeURIComponent(epNr)}&returUrl=${returUrl}`);
        });
      }
      episodeGallery.appendChild(epCard);
    });
  }

  function visMedieinformasjon(container) {
    container.querySelector(".media-facts")?.remove();

    const section = document.createElement("section");
    section.className = "media-facts";
    section.setAttribute("aria-label", "Informasjon om tittelen");

    const heading = document.createElement("h2");
    heading.textContent = "Informasjon";
    section.appendChild(heading);

    const facts = document.createElement("dl");
    const metadata = Array.isArray(data.metadata) ? data.metadata : [];
    const toText = value => {
      if (Array.isArray(value)) return value.filter(item => typeof item === "string" && item.trim()).join(", ");
      return typeof value === "string" ? value.trim() : "";
    };
    const audio = (Array.isArray(data.audioLanguages) ? data.audioLanguages : [])
      .map(language => typeof language === "string" ? language : language.label || language.code)
      .filter(Boolean);
    const languageText = toText(data.sprak)
      || audio.join(", ");
    const values = [
      ["Studio", toText(data.studio)],
      ["Utgivelsesår", toText(data.utgivelsesaar) || toText(metadata[0])],
      ["Lengde", toText(data.lengde) || toText(metadata[3])],
      ["Aldersgrense", toText(data.aldersgrense) || toText(metadata[1])],
      ["Opphavsregion", toText(data.opphavsregion)],
      ["Språk", languageText]
    ];

    values.forEach(([label, value]) => {
      const row = document.createElement("div");
      row.className = "media-fact";
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value || "Ikke oppgitt";

      row.append(term, description);
      facts.appendChild(row);
    });

    section.appendChild(facts);

    const cards = document.createElement("div");
    cards.className = "detail-info-cards";

    const titleCard = document.createElement("article");
    titleCard.className = "detail-info-card";
    const title = document.createElement("h4");
    title.textContent = data.tittel || "";
    const metadataText = document.createElement("p");
    metadataText.className = "detail-info-metadata";
    metadataText.textContent = metadata
      .filter(item => typeof item === "string" && item.trim())
      .join(" • ");
    const overview = document.createElement("p");
    overview.className = "detail-info-description";
    const fullDescription = data.beskrivelse || "";
    const descriptionWords = fullDescription.trim().split(/\s+/).filter(Boolean);
    const descriptionLimit = 18;
    if (descriptionWords.length > descriptionLimit) {
      overview.textContent = `${descriptionWords.slice(0, descriptionLimit).join(" ")}… `;
      const moreLabel = document.createElement("span");
      moreLabel.className = "more-btn detail-info-more";
      moreLabel.textContent = "Mer";
      overview.appendChild(moreLabel);
      titleCard.setAttribute("role", "button");
      titleCard.tabIndex = 0;
      titleCard.setAttribute("aria-label", `Les hele beskrivelsen av ${data.tittel || "filmen"}`);
      const openDescription = () => {
        titleCard.focus();
        visBeskrivelsePopup(fullDescription, data.tittel || "Beskrivelse", data);
      };
      titleCard.addEventListener("click", openDescription);
      titleCard.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openDescription();
        }
      });
    } else {
      overview.textContent = fullDescription;
    }
    titleCard.append(title, metadataText, overview);

    const devicesCard = document.createElement("article");
    devicesCard.className = "detail-info-card";
    const devicesHeading = document.createElement("h3");
    devicesHeading.textContent = "Kan sees på";
    const devices = document.createElement("ul");
    devices.className = "detail-supported-devices";
    [
      ["fas fa-mobile-screen-button", "Telefon"],
      ["fas fa-tablet-screen-button", "iPad"],
      ["fas fa-desktop", "PC"]
    ].forEach(([iconClass, label]) => {
      const item = document.createElement("li");
      const icon = document.createElement("i");
      icon.className = iconClass;
      icon.setAttribute("aria-hidden", "true");
      const deviceName = document.createElement("span");
      deviceName.textContent = label;
      item.append(icon, deviceName);
      devices.appendChild(item);
    });
    devicesCard.append(devicesHeading, devices);

    cards.append(titleCard, devicesCard);
    section.appendChild(cards);
    container.insertBefore(section, container.firstChild);
  }

  async function byggAnbefalingerEllerEpisoder() {
    const recommendationsDiv = document.querySelector(".recommendations");
    if (!recommendationsDiv || !data) return;

    if (type === "serie" && data.sesonger) {
      if (document.getElementById("seasonButtons")) {
        visMedieinformasjon(recommendationsDiv);
        return;
      }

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
      visMedieinformasjon(recommendationsDiv);

    } else {
      const gallery = document.getElementById("recommendationGallery");
      if (!gallery) return;
      if (gallery.children.length > 0 || gallery.dataset.laster === "true") {
        visMedieinformasjon(recommendationsDiv);
        return;
      }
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
      visMedieinformasjon(recommendationsDiv);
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
      const harTrailer = Boolean(getYouTubeTrailerId());
      if (mobileTrailerBtn) {
        mobileTrailerBtn.disabled = !harTrailer;
        mobileTrailerBtn.setAttribute("aria-label", harTrailer ? "Spill av trailer" : "Trailer ikke tilgjengelig");
        mobileTrailerBtn.setAttribute("title", harTrailer ? "Trailer" : "Trailer ikke tilgjengelig");
      }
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
