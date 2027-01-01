
  // ==================== HJELPEFUNKSJONER FOR SIKKERHET & PARSING ==================== //
  function sikkerJSONParse(str, fallback = null) {
    if (!str || typeof str !== "string") return fallback;
    try {
      return JSON.parse(str);
    } catch (e) {
      console.warn("Sikker JSON-parsing mislyktes:", e);
      return fallback;
    }
  }

  function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // ==================== CSS INJEKSJON FOR VIAPLAY-LÅSING ==================== //
  try {
    const style = document.createElement('style');
    const isCoarse = window.matchMedia("(pointer: coarse)").matches;
    style.textContent = `
      .image-gallery, .coming-movies-gallery, .top10-gallery, .continue-image-gallery {
        overflow-x: ${isCoarse ? 'auto' : 'hidden'} !important; 
        scroll-behavior: smooth !important;
        display: flex !important;
        ${isCoarse ? '-webkit-overflow-scrolling: touch !important;' : ''}
      }
    `;
    document.head.appendChild(style);
  } catch (err) {
    console.error("Kunne ikke injisere style-tag:", err);
  }

  // ==================== FIREBASE IMPORT & INITIALISERING ==================== //
  import { auth, db } from "../firebase-oppsett.js";
  import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
  import { doc, setDoc, onSnapshot, collection, getDocs } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

  let filmer = {};
  let serier = {};
  let gallerier = {};
  let menysider = {};
  let registrertBruker = null;
  let heleProfilArrayet = [];
  let unsubscribeProfileListener = null;
  let unsubscribeGalleryListener = null;
  let unsubscribePageListener = null;
  let unsubscribeMovieListener = null;
  let unsubscribeSeriesListener = null;
  let bannerTimer = null; // SIKKERHET: Unngår overlappende timere på resize
  let bannerRenderId = 0;
  let bannerLoaderTimer = null;

  function skjulBannerLoader() {
    if (bannerLoaderTimer) {
      clearTimeout(bannerLoaderTimer);
      bannerLoaderTimer = null;
    }

    document.querySelector('#spa-root > .spa-view[data-route="home"] #page-loader')
      ?.classList.remove("is-loading");
  }

  function ventPåBannerbilde(bilde, bildeUrl, renderId) {
    if (!bildeUrl || (bilde.complete && bilde.naturalWidth > 0)) return;

    const ferdig = () => {
      if (renderId === bannerRenderId) skjulBannerLoader();
    };
    bilde.addEventListener("load", ferdig, { once: true });
    bilde.addEventListener("error", ferdig, { once: true });

    bannerLoaderTimer = window.setTimeout(() => {
      if (renderId !== bannerRenderId || bilde.complete) return;
      document.querySelector('#spa-root > .spa-view[data-route="home"] #page-loader')
        ?.classList.add("is-loading");
    }, 250);
  }

  function oppdaterMenyProfilVisning(bildeUrl, profilNavn, farge) {
    try {
      const menyProfil = document.getElementById("menyProfilbilde");
      const profilmenyLink = document.getElementById("profilmenyLink");
      const navneEl = document.getElementById("profilNavn");
      const headerProfil = document.getElementById("headerProfilbilde");

      if (menyProfil && bildeUrl) {
        menyProfil.src = escapeHTML(bildeUrl);
        menyProfil.classList.toggle('png-karakter', String(bildeUrl).toLowerCase().endsWith('.png'));
      }

      if (navneEl && profilNavn) navneEl.textContent = profilNavn;
      if (profilmenyLink && farge) profilmenyLink.style.setProperty('--active-color', farge);
      if (headerProfil && bildeUrl) headerProfil.src = escapeHTML(bildeUrl);
    } catch (err) {
      console.error("Feil i oppdaterMenyProfilVisning:", err);
    }
  }

  // ==================== OMDIRIGERING & REALTIDS PROFIL-SYNC ==================== //
  if (auth) {
    onAuthStateChanged(auth, (user) => {
      try {
        if (!user) {
          if (unsubscribeProfileListener) unsubscribeProfileListener();
          const gjeldendeRoute = window.location.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0];
          if (gjeldendeRoute === "home") {
            window.spaNavigate("index.html", { replace: true });
          }
        } else {
          registrertBruker = user;

          const cachedeProfilerRaw = localStorage.getItem("watch_nordic_profiles_cache");
          if (cachedeProfilerRaw) {
            heleProfilArrayet = sikkerJSONParse(cachedeProfilerRaw, []);
            renderContinueWatching();
          }

          const userDocRef = doc(db, "users", user.uid);
          if (unsubscribeProfileListener) unsubscribeProfileListener();

          unsubscribeProfileListener = onSnapshot(userDocRef, (docSnap) => {
            try {
              if (docSnap.exists()) {
                const profiler = docSnap.data()?.profiler || [];
                heleProfilArrayet = Array.isArray(profiler) ? profiler : [];
                
                localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(heleProfilArrayet));

                const aktivProfilIndex = parseInt(localStorage.getItem("aktivProfilIndex"), 10) || 0;
                const gjeldendeProfil = heleProfilArrayet[aktivProfilIndex] || heleProfilArrayet[0];

                if (gjeldendeProfil) {
                  const bildeUrl = gjeldendeProfil.bilde || "";
                  const profilNavn = gjeldendeProfil.navn || "";
                  const farge = gjeldendeProfil.farge || "";
                  const nyIsKids = gjeldendeProfil.isKids === true;
                  const nyMaks = String(gjeldendeProfil.maksAldersgrense || "12");

                  oppdaterMenyProfilVisning(bildeUrl, profilNavn, farge);

                  if (bildeUrl) localStorage.setItem("profilbilde", bildeUrl);
                  if (profilNavn) {
                    localStorage.setItem("profilnavn", profilNavn);
                    localStorage.setItem("aktivProfil", profilNavn);
                  }

                  const gammelIsKids = localStorage.getItem("isKids") === "true";
                  const gammelMaks = localStorage.getItem("maksAldersgrense") || "12";

                  if (gammelIsKids !== nyIsKids || gammelMaks !== nyMaks) {
                    localStorage.setItem("isKids", nyIsKids ? "true" : "false");
                    localStorage.setItem("maksAldersgrense", nyMaks);
                    erInnloggetSomBarn = nyIsKids;
                    maksAldersgrense = nyMaks;
                    byggSiden();
                  }
                }

                renderContinueWatching();
              }
            } catch (snapErr) {
              console.error("Feil ved prosessering av docSnap:", snapErr);
            }
          }, (error) => {
            console.error("Feil ved realtidslytting på brukerprofiler:", error);
          });
        }
      } catch (authErr) {
        console.error("Kritisk feil i auth-state endring:", authErr);
      }
    });
  }

  // ==================== ALDERSFILTER & BARNE-PROFIL LOGIKK ==================== //
  let erInnloggetSomBarn = localStorage.getItem("isKids") === "true";
  let maksAldersgrense = localStorage.getItem("maksAldersgrense") || "12";

  function sjekkAldersgrense(item) {
    if (!item || !Array.isArray(item.metadata)) return false;
    const maksTall = (maksAldersgrense === "A" || maksAldersgrense === "Alle") ? 0 : (parseInt(maksAldersgrense, 10) || 0);
    let varensAlder = 0;
    
    item.metadata.forEach(meta => {
      if (typeof meta !== "string") return;
      const renTekst = meta.toLowerCase();
      if (renTekst.includes("18")) varensAlder = 18;
      else if (renTekst.includes("16")) varensAlder = 16;
      else if (renTekst.includes("15")) varensAlder = 15;
      else if (renTekst.includes("12")) varensAlder = 12;
      else if (renTekst.includes("9")) varensAlder = 9;
      else if (renTekst.includes("6")) varensAlder = 6;
    });
    return varensAlder <= maksTall;
  }

  function erEgnetForBarn(item) {
    if (!item || !Array.isArray(item.metadata)) return false;
    return item.metadata.some(meta => {
      if (typeof meta !== "string") return false;
      const m = meta.toLowerCase();
      return m.includes("barn") || m.includes("familie") || m.includes("animasjon") || m === "alle";
    });
  }

  window.gåTilKonto = function() {
    window.spaNavigate("konto.html");
  };

  const lagretBilde = localStorage.getItem("profilbilde");
  const lagretNavn = localStorage.getItem("profilnavn");
  if (lagretBilde) {
    oppdaterMenyProfilVisning(lagretBilde, lagretNavn);
  }

  // ==================== HERO-BANNER ==================== //
  function hentBannerInnhold() {
    let bannerInnhold = [];
    try {
      Object.keys(filmer || {}).forEach(key => {
        const item = filmer[key];
        if (item && item.publisert !== false && item.visIBanner !== false && (item.banner || item.bannerMobil)) {
          if (erInnloggetSomBarn && (!erEgnetForBarn(item) || !sjekkAldersgrense(item))) return;
          bannerInnhold.push({ ...item, key, type: "film" });
        }
      });
      Object.keys(serier || {}).forEach(key => {
        const item = serier[key];
        if (item && item.publisert !== false && item.visIBanner !== false && (item.banner || item.bannerMobil)) {
          if (erInnloggetSomBarn && (!erEgnetForBarn(item) || !sjekkAldersgrense(item))) return;
          bannerInnhold.push({ ...item, key, type: "serie" });
        }
      });
    } catch (e) {
      console.error("Feil i hentBannerInnhold:", e);
    }
    return bannerInnhold;
  }

  function oppdaterBanner() {
    try {
      const renderId = ++bannerRenderId;
      skjulBannerLoader();
      if (bannerTimer) clearTimeout(bannerTimer);

      const innhold = hentBannerInnhold();
      const heroSection = document.querySelector(".hero-banner");
      if (innhold.length === 0) {
        const video = document.getElementById("banner-video");
        if (video) {
          video.pause();
          video.onplaying = null;
          video.onended = null;
          video.onerror = null;
          video.removeAttribute("src");
          video.load();
          video.style.display = "none";
        }
        if (heroSection) heroSection.style.display = "none";
        return;
      }

      if (heroSection) heroSection.style.display = "";

      const film = innhold[new Date().getHours() % innhold.length];
      if (!film) return;

      const erMobil = window.innerWidth <= 768;

      const bilde = document.getElementById("banner-bilde");
      const video = document.getElementById("banner-video");
      const logo = document.getElementById("banner-logo");
      const beskrivelse = document.getElementById("banner-beskrivelse");
      const metadata = document.getElementById("banner-metadata");
      const seNa = document.getElementById("banner-se-na");
      const addBtn = document.getElementById("banner-add");

      if (bilde) {
        const bildeUrl = erMobil
          ? (film.bannerMobil || film.banner)
          : (film.banner || film.bannerMobil);
        bilde.onerror = () => {
          if (renderId === bannerRenderId) bilde.style.display = "none";
        };
        bilde.src = bildeUrl;
        bilde.style.display = "block";
        ventPåBannerbilde(bilde, bildeUrl, renderId);
      }

      if (video) {
        video.pause();
        video.onplaying = null;
        video.onended = null;
        video.onerror = null;
        video.removeAttribute("src");
        video.load();
        video.style.display = "none";
        video.muted = true;
      }

      let titleElement = document.getElementById("banner-title");
      if (!titleElement && logo && logo.parentNode) {
        titleElement = document.createElement("h1");
        titleElement.id = "banner-title";
        titleElement.className = "banner-title";
        logo.parentNode.insertBefore(titleElement, logo.nextSibling);
      }

      if (logo) {
        if (film.logo) {
          logo.onerror = () => {
            if (renderId !== bannerRenderId) return;
            logo.style.display = "none";
            if (titleElement) {
              titleElement.textContent = film.tittel || "";
              titleElement.style.display = "block";
            }
          };
          logo.src = film.logo;
          logo.alt = film.tittel || "Film- eller serielogo";
          logo.style.display = "block";
          if (titleElement) titleElement.style.display = "none";
        } else {
          logo.onerror = null;
          logo.style.display = "none";
          if (titleElement) {
            titleElement.textContent = film.tittel || "";
            titleElement.style.display = "block";
          }
        }
      }

      if (beskrivelse) beskrivelse.textContent = film.beskrivelse || "";
      if (metadata) metadata.textContent = Array.isArray(film.metadata) ? film.metadata.join(" • ") : "";

      if (seNa) {
        seNa.onclick = () => { window.spaNavigate(`film.html?navn=${encodeURIComponent(film.key)}`); };
      }

      if (addBtn && film.key) {
        const key = `${film.type}:${film.key}`;
        const getActiveProfile = () => {
          const index = parseInt(localStorage.getItem("aktivProfilIndex"), 10) || 0;
          const name = localStorage.getItem("aktivProfil");
          return heleProfilArrayet[index] || heleProfilArrayet.find(profile => profile.navn === name);
        };
        const updateButton = isAdded => {
          addBtn.innerHTML = isAdded ? '<i class="fas fa-check"></i>' : '<i class="fas fa-plus"></i>';
          addBtn.setAttribute("aria-label", isAdded ? "Fjern fra Min liste" : "Legg til i Min liste");
        };
        const activeProfile = getActiveProfile();
        updateButton(Array.isArray(activeProfile?.minListe) && activeProfile.minListe.includes(key));

        addBtn.onclick = async () => {
          const activeProfile = getActiveProfile();
          const profileIndex = heleProfilArrayet.indexOf(activeProfile);
          if (!registrertBruker || !activeProfile || profileIndex < 0) {
            console.error("Kan ikke oppdatere Min liste uten en aktiv brukerprofil.");
            return;
          }

          addBtn.disabled = true;
          try {
            const currentList = Array.isArray(activeProfile.minListe) ? activeProfile.minListe : [];
            const nextList = currentList.includes(key)
              ? currentList.filter(item => item !== key)
              : [...currentList, key];
            const updatedProfiles = heleProfilArrayet.map((profile, index) => (
              index === profileIndex ? { ...profile, minListe: nextList } : profile
            ));

            await setDoc(doc(db, "users", registrertBruker.uid), { profiler: updatedProfiles }, { merge: true });
            heleProfilArrayet = updatedProfiles;
            localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(updatedProfiles));
            updateButton(nextList.includes(key));
          } catch (error) {
            console.error("Kunne ikke lagre Min liste i Firebase:", error);
          } finally {
            addBtn.disabled = false;
          }
        };
      }

    } catch (err) {
      console.error("Feil i oppdaterBanner:", err);
    }
  }

  window.addEventListener("resize", oppdaterBanner);

  function ryddeBannerVedNavigasjon() {
    bannerRenderId++;
    skjulBannerLoader();
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }

    const video = document.getElementById("banner-video");
    if (video) {
      video.pause();
      video.onplaying = null;
      video.onended = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      video.style.display = "none";
    }
  }

  window.addEventListener("spa:leave", ryddeBannerVedNavigasjon);

  // ==================== GALLERIPILER LOGIKK ==================== //
  function oppdaterAlleGalleripiler() {
    try {
      document.querySelectorAll(".gallery-wrapper, .continue-gallery-wrapper").forEach(wrapper => {
        const gallery = wrapper.querySelector(".image-gallery, .coming-movies-gallery, .top10-gallery, .continue-image-gallery");
        const left = wrapper.querySelector(".scroll-button.left");
        const right = wrapper.querySelector(".scroll-button.right");
        const fadeL = wrapper.querySelector(".fade-left");
        const fadeR = wrapper.querySelector(".fade-right");
        if (!gallery) return;

        const max = gallery.scrollWidth - gallery.clientWidth;
        const pos = gallery.scrollLeft;
        
        const kanScrolle = max > 5;
        const erHeltTilVenstre = pos <= 2;
        const erHeltTilHoyre = Math.ceil(pos) >= max - 2;

        const skjulVenstre = !kanScrolle || erHeltTilVenstre;
        if (left) {
          left.classList.toggle("hidden", skjulVenstre);
          left.disabled = skjulVenstre;
        }
        if (fadeL) fadeL.classList.toggle("fade-hidden", skjulVenstre);

        const skjulHoyre = !kanScrolle || erHeltTilHoyre;
        if (right) {
          right.classList.toggle("hidden", skjulHoyre);
          right.disabled = skjulHoyre;
        }
        if (fadeR) fadeR.classList.toggle("fade-hidden", skjulHoyre);
      });
    } catch (err) {
      console.error("Feil ved oppdatering av galleripiler:", err);
    }
  }

  function initGalleripiler() {
    document.querySelectorAll(".gallery-wrapper, .continue-gallery-wrapper").forEach(wrapper => {
      const gallery = wrapper.querySelector(".image-gallery, .coming-movies-gallery, .top10-gallery, .continue-image-gallery");
      const left = wrapper.querySelector(".scroll-button.left");
      const right = wrapper.querySelector(".scroll-button.right");
      if (!gallery) return;

      if (left && !left.dataset.bound) {
        left.dataset.bound = "true";
        left.addEventListener("click", () => {
          const steg = gallery.clientWidth > 0 ? gallery.clientWidth * 0.90 : 400;
          gallery.scrollBy({ left: -steg, behavior: "smooth" });
          setTimeout(oppdaterAlleGalleripiler, 400);
        });
      }

      if (right && !right.dataset.bound) {
        right.dataset.bound = "true";
        right.addEventListener("click", () => {
          const steg = gallery.clientWidth > 0 ? gallery.clientWidth * 0.90 : 400;
          gallery.scrollBy({ left: steg, behavior: "smooth" });
          setTimeout(oppdaterAlleGalleripiler, 400);
        });
      }

      if (!gallery.dataset.bound) {
        gallery.dataset.bound = "true";
        gallery.addEventListener("scroll", oppdaterAlleGalleripiler, { passive: true });
      }
    });
  }

  window.addEventListener("resize", oppdaterAlleGalleripiler);

  // ==================== DYNAMISK GALLERI GENERATOR ==================== //
  function createGalleryItem(itemKey, item, contentType = null) {
    const link = document.createElement("a");
    const resolvedType = contentType || (serier?.[itemKey] === item ? "serier" : "filmer");
    link.href = `${resolvedType === "serier" ? "serie" : "film"}.html?navn=${encodeURIComponent(itemKey)}`;
    link.classList.add("gallery-item");
    
    if (!item) return link;

    const erMobil = window.innerWidth <= 768;
    const bildeKilde = erMobil 
      ? (item.posterVertikal || item.poster || item.bilde || "")
      : (item.poster || item.bilde || "");

    const tittelTekst = escapeHTML(item.tittel || 'Mangler tittel');
    const metaTekst = escapeHTML((Array.isArray(item.metadata) ? item.metadata : []).join(" • "));

    link.innerHTML = `
      ${bildeKilde ? `<img src="${escapeHTML(bildeKilde)}" alt="${tittelTekst}" loading="lazy">` : `<div style="width:100%; height:100%; background:#1a2629; display:flex; align-items:center; justify-content:center; padding:10px; text-align:center; font-size:12px; color:#fff;">${tittelTekst}</div>`}
      <div class="image-overlay">
        <div class="overlay-content">
          <div class="overlay-title">${tittelTekst}</div>
          <div class="overlay-meta" style="display: none;">${metaTekst}</div>
        </div>
      </div>
    `;
    
    link.setAttribute('data-metadata', metaTekst);
    
    return link;
  }

  // ==================== HJELPEFUNKSJON FOR SEKSJONER & TITTEL ==================== //
  function sjekkOgSkjulSeksjon(seksjonId, galleryId) {
    const seksjon = document.getElementById(seksjonId);
    const gallery = document.getElementById(galleryId);
    if (!seksjon) return;

    if (!gallery || gallery.children.length === 0) {
      seksjon.style.display = "none";
    } else {
      seksjon.style.display = "block";
    }
  }

  // ==================== RENDERING FUNKSJONER ==================== //
  function renderNyligLagtTil(seksjonId, galleryId, limit = 5) {
    const gallery = document.getElementById(galleryId);
    if (!gallery) return;
    gallery.innerHTML = "";
    const currentDate = new Date();
    let altInnhold = [];

    Object.keys(filmer || {}).forEach(key => {
      const film = filmer[key];
      if (!film) return;
      if (film.publisert === false) return;
      if (film.expireDate && new Date(film.expireDate) <= currentDate) return;
      if (erInnloggetSomBarn && (!erEgnetForBarn(film) || !sjekkAldersgrense(film))) return;
      if (!film.publishDate || new Date(film.publishDate) <= currentDate) {
        altInnhold.push({ key, data: film });
      }
    });

    Object.keys(serier || {}).forEach(key => {
      const serie = serier[key];
      if (!serie) return;
      if (serie.publisert === false) return;
      if (serie.expireDate && new Date(serie.expireDate) <= currentDate) return;
      if (erInnloggetSomBarn && (!erEgnetForBarn(serie) || !sjekkAldersgrense(serie))) return;
      if (!serie.publishDate || new Date(serie.publishDate) <= currentDate) {
        altInnhold.push({ key, data: serie });
      }
    });

    altInnhold.sort((a, b) => new Date(b.data.publishDate || 0) - new Date(a.data.publishDate || 0));
    altInnhold.slice(0, limit).forEach(item => {
      gallery.appendChild(createGalleryItem(item.key, item.data));
    });

    sjekkOgSkjulSeksjon(seksjonId, galleryId);
  }

  function renderFilmGallery(seksjonId, galleryId, filterFunction, limit = null) {
    const gallery = document.getElementById(galleryId);
    if (!gallery) return;
    gallery.innerHTML = "";
    const currentDate = new Date();
    let filmKeys = Object.keys(filmer || {}).filter(key => {
      const film = filmer[key];
      if (!film || film.publisert === false) return false;
      if (!film.publishDate) return true;
      return new Date(film.publishDate) <= currentDate;
    });

    if (filterFunction) filmKeys = filmKeys.filter(filterFunction);
    filmKeys.sort((a, b) => new Date(filmer[b]?.publishDate || 0) - new Date(filmer[a]?.publishDate || 0));
    if (limit) filmKeys = filmKeys.slice(0, limit);

    filmKeys.forEach(key => {
      gallery.appendChild(createGalleryItem(key, filmer[key]));
    });

    sjekkOgSkjulSeksjon(seksjonId, galleryId);
  }

  function renderSeries(seksjonId, galleryId) {
    const gallery = document.getElementById(galleryId);
    if (!gallery) return;
    gallery.innerHTML = "";

    let serieKeys = Object.keys(serier || {}).filter(key => {
      const serie = serier[key];
      if (!serie || serie.publisert === false) return false;
      if (erInnloggetSomBarn && (!erEgnetForBarn(serie) || !sjekkAldersgrense(serie))) return false;
      return true;
    });

    serieKeys.sort((a, b) => new Date(serier[b]?.publishDate || 0) - new Date(serier[a]?.publishDate || 0));

    serieKeys.forEach((key) => {
      gallery.appendChild(createGalleryItem(key, serier[key], "serier"));
    });

    sjekkOgSkjulSeksjon(seksjonId, galleryId);
  }

  function renderTop10(seksjonId, galleryId) {
    const gallery = document.getElementById(galleryId);
    if (!gallery) return;
    gallery.innerHTML = "";
    let filmKeys = Object.keys(filmer || {}).filter(key => {
      const film = filmer[key];
      if (!film || film.publisert === false) return false;
      if (!film.publishDate) return true;
      return new Date(film.publishDate) <= new Date();
    });

    if (erInnloggetSomBarn) {
      filmKeys = filmKeys.filter(key => erEgnetForBarn(filmer[key]) && sjekkAldersgrense(filmer[key]));
    }

    const today = new Date();
    const seed = today.getFullYear() * 1000 + today.getMonth() * 50 + today.getDate();
    function seededRandom(s) {
      const x = Math.sin(s++) * 10000;
      return x - Math.floor(x);
    }

    filmKeys.sort((a, b) => seededRandom(seed + a.length) - seededRandom(seed + b.length));
    filmKeys.forEach((key, index) => {
      const film = filmer[key];
      if (!film) return;
      const wrapper = document.createElement("a");
      wrapper.href = `film.html?navn=${encodeURIComponent(key)}`;
      wrapper.classList.add("top10-item");

      const bildeKilde = film.posterVertikal || film.poster || "";

      const img = document.createElement("img");
      if (bildeKilde) {
        img.src = escapeHTML(bildeKilde);
        img.loading = "lazy";
      }
      img.alt = escapeHTML(film.tittel || "Topp 10");

      const number = document.createElement("div");
      number.classList.add("top10-number");
      number.textContent = index + 1;

      wrapper.appendChild(img);
      wrapper.appendChild(number);
      gallery.appendChild(wrapper);
    });

    sjekkOgSkjulSeksjon(seksjonId, galleryId);
  }

  function renderDokumentarSerier(seksjonId, galleryId) {
    const gallery = document.getElementById(galleryId);
    if (!gallery) return;
    gallery.innerHTML = "";

    let serieKeys = Object.keys(serier || {}).filter(key => {
      const serie = serier[key];
      if (!serie || serie.publisert === false) return false;
      if (erInnloggetSomBarn && (!erEgnetForBarn(serie) || !sjekkAldersgrense(serie))) return false;
      return Array.isArray(serie.metadata) && serie.metadata.some(meta => typeof meta === "string" && meta.toLowerCase().includes("dokumentar"));
    });

    serieKeys.sort((a, b) => new Date(serier[b]?.publishDate || 0) - new Date(serier[a]?.publishDate || 0));

    serieKeys.forEach((key) => {
      gallery.appendChild(createGalleryItem(key, serier[key], "serier"));
    });

    sjekkOgSkjulSeksjon(seksjonId, galleryId);
  }

  function galleriensInnhold(galleri) {
    if (!Array.isArray(galleri.innhold)) return [];
    const nå = Date.now();
    return galleri.innhold.map(reference => {
      if (!reference || !["filmer", "serier"].includes(reference.type) || typeof reference.id !== "string") return null;
      const source = reference.type === "filmer" ? filmer : serier;
      const item = source[reference.id];
      if (!item || item.publisert === false) return null;
      const publishDate = item.publishDate ? new Date(item.publishDate).getTime() : 0;
      const expireDate = item.expireDate ? new Date(item.expireDate).getTime() : 0;
      if ((publishDate && publishDate > nå) || (expireDate && expireDate <= nå)) return null;
      if (erInnloggetSomBarn && (!erEgnetForBarn(item) || !sjekkAldersgrense(item))) return null;
      return { id: reference.id, type: reference.type, item };
    }).filter(Boolean);
  }

  function hentPosterForFormat(item, posterFormat) {
    if (posterFormat === "horizontal") {
      return item.bannerMobil || item.bakgrunnMobil || item.banner || item.bakgrunn || item.poster || item.bilde || "";
    }
    if (posterFormat === "vertical") {
      return item.posterVertikal || item.poster || item.bilde || "";
    }
    return window.innerWidth <= 768
      ? (item.posterVertikal || item.poster || item.bakgrunn || item.bilde || "")
      : (item.poster || item.bakgrunn || item.posterVertikal || item.bilde || "");
  }

  function lagTopp10Kort(id, item, type, plassering, posterFormat = "auto") {
    const card = createGalleryItem(id, item, type);
    card.classList.remove("gallery-item");
    card.classList.add("top10-item", "managed-top10-item");
    card.querySelector(".image-overlay")?.remove();
    const image = card.querySelector("img");
    const poster = hentPosterForFormat(item, posterFormat);
    if (image && poster) image.src = poster;

    const number = document.createElement("div");
    number.className = "top10-number";
    number.textContent = plassering;
    card.appendChild(number);
    return card;
  }

  function lagAdministrertGalleri(galleri, galleriId) {
    const innhold = galleriensInnhold(galleri);
    if (innhold.length === 0) return null;
    const gyldigeFormater = ["carousel", "grid", "top10", "featured"];
    const gyldigeStorrelser = ["compact", "standard", "large"];
    const visningsformat = gyldigeFormater.includes(galleri.visningsformat) ? galleri.visningsformat : "carousel";
    const kortstorrelse = gyldigeStorrelser.includes(galleri.kortstorrelse) ? galleri.kortstorrelse : "standard";
    const posterFormat = ["auto", "vertical", "horizontal"].includes(galleri.posterFormat) ? galleri.posterFormat : "auto";
    const kolonner = Number.isInteger(Number(galleri.kolonner)) && Number(galleri.kolonner) >= 1 && Number(galleri.kolonner) <= 8
      ? Number(galleri.kolonner)
      : 4;

    const section = document.createElement("section");
    section.className = "gallery-section managed-gallery-section";
    section.classList.add(`managed-gallery-${visningsformat}`);
    section.dataset.galleryId = galleriId;
    section.dataset.galleryType = galleri.type || "alle";
    section.dataset.cardSize = kortstorrelse;
    section.dataset.posterFormat = posterFormat;
    section.dataset.columns = String(kolonner);
    section.style.setProperty("--managed-gallery-columns", String(kolonner));
    section.id = `managed-gallery-${galleriId}`;

    const heading = document.createElement("h2");
    heading.textContent = galleri.tittel || galleri.sjanger || "Galleri";
    section.appendChild(heading);

    const wrapper = document.createElement("div");
    wrapper.className = "gallery-wrapper";
    wrapper.innerHTML = `
      <div class="fade-left"></div>
      <button class="scroll-button left" type="button" aria-label="Rull til venstre">❮</button>
      <div class="image-gallery"></div>
      <button class="scroll-button right" type="button" aria-label="Rull til høyre">❯</button>
      <div class="fade-right"></div>
    `;
    const gallery = wrapper.querySelector(".image-gallery");
    if (visningsformat === "top10") gallery.classList.add("top10-gallery");
    const galleriElementer = innhold;
    galleriElementer.forEach(({ id, item, type }, index) => {
      if (visningsformat === "top10") {
        gallery.appendChild(lagTopp10Kort(id, item, type, index + 1, posterFormat));
        return;
      }

      const card = createGalleryItem(id, item, type);
      const image = card.querySelector("img");
      const valgtPoster = hentPosterForFormat(item, posterFormat);
      if (image && visningsformat === "featured") {
        const banner = window.innerWidth <= 768
          ? (item.bannerMobil || item.banner || item.bakgrunnMobil || item.bakgrunn)
          : (item.banner || item.bakgrunn || item.poster);
        if (banner) image.src = banner;
        card.classList.add("managed-featured-card");
      } else if (image && visningsformat === "grid") {
        if (valgtPoster) image.src = valgtPoster;
      } else if (image && valgtPoster) {
        image.src = valgtPoster;
      }
      gallery.appendChild(card);
    });

    section.appendChild(wrapper);
    return section;
  }

  function visAdministrerteSider() {
    const main = document.getElementById("hovedinnhold");
    if (!main) return;

    main.querySelectorAll(".managed-gallery-section").forEach(section => section.remove());
    document.querySelectorAll(".nav-links a[data-managed-page]").forEach(link => link.remove());

    const aktiveGallerier = Object.entries(gallerier)
      .filter(([, galleri]) => galleri && galleri.aktiv !== false)
      .sort((a, b) => (Number(a[1].rekkefolge) || 0) - (Number(b[1].rekkefolge) || 0)
        || String(a[1].tittel || "").localeCompare(String(b[1].tittel || ""), "no"));
    const aktiveSider = Object.entries(menysider)
      .filter(([, side]) => side && side.aktiv !== false && side.galleriId);
    const valgtSideId = new URLSearchParams(window.location.search).get("side");
    const valgtSide = aktiveSider.find(([id]) => id === valgtSideId)?.[1];
    let valgtSeksjon = null;
    const harTopp10Galleri = aktiveGallerier.some(([, galleri]) => galleri.visningsformat === "top10");

    aktiveGallerier.forEach(([id, galleri]) => {
      const section = lagAdministrertGalleri(galleri, id);
      if (!section) return;
      main.appendChild(section);
      if (valgtSide?.galleriId === id) valgtSeksjon = section;
    });

    if (!harTopp10Galleri) {
      const fallbackEntries = Object.entries(filmer || {})
        .filter(([, item]) => {
          if (!item || item.publisert === false) return false;
          if (item.publishDate && new Date(item.publishDate).getTime() > Date.now()) return false;
          if (item.expireDate && new Date(item.expireDate).getTime() <= Date.now()) return false;
          if (erInnloggetSomBarn && (!erEgnetForBarn(item) || !sjekkAldersgrense(item))) return false;
          return true;
        })
        .sort(([idA], [idB]) => {
          const today = new Date();
          const seed = today.getFullYear() * 1000 + today.getMonth() * 50 + today.getDate();
          const seededRandom = (value) => {
            const x = Math.sin(value) * 10000;
            return x - Math.floor(x);
          };
          return seededRandom(seed + idA.length) - seededRandom(seed + idB.length);
        });

      if (fallbackEntries.length > 0) {
        const section = document.createElement("section");
        section.className = "gallery-section managed-gallery-section managed-gallery-top10";
        section.dataset.galleryId = "topp-10";
        section.dataset.galleryType = "filmer";
        section.dataset.cardSize = "standard";
        section.dataset.columns = "10";
        section.id = "managed-gallery-topp-10";

        const heading = document.createElement("h2");
        heading.textContent = "Topp 10";
        section.appendChild(heading);

        const wrapper = document.createElement("div");
        wrapper.className = "gallery-wrapper";
        wrapper.innerHTML = `
          <div class="fade-left"></div>
          <button class="scroll-button left" type="button" aria-label="Rull til venstre">❮</button>
          <div class="image-gallery top10-gallery"></div>
          <button class="scroll-button right" type="button" aria-label="Rull til høyre">❯</button>
          <div class="fade-right"></div>
        `;
        const gallery = wrapper.querySelector(".image-gallery");
        fallbackEntries.forEach(([id, item], index) => {
          gallery.appendChild(lagTopp10Kort(id, item, "filmer", index + 1));
        });
        section.appendChild(wrapper);
        main.appendChild(section);
      }
    }

    const nav = document.querySelector(".nav-links");
    if (nav) {
      aktiveSider.forEach(([id, side]) => {
        const link = document.createElement("a");
        link.href = `index.html?side=${encodeURIComponent(id)}#/home`;
        link.dataset.managedPage = id;
        link.textContent = side.tittel || id;
        if (id === valgtSideId) link.setAttribute("aria-current", "page");
        nav.appendChild(link);
      });
    }

    const pageIsAvailable = Boolean(valgtSide && valgtSeksjon);
    main.querySelectorAll(":scope > section").forEach(section => {
      section.classList.remove("managed-page-hidden");
      if (pageIsAvailable && section !== valgtSeksjon) section.classList.add("managed-page-hidden");
    });
    document.title = pageIsAvailable
      ? `${valgtSide.tittel || "Side"} | Watch Nordic™`
      : "Forsiden | Watch Nordic™";
    initGalleripiler();
    oppdaterAlleGalleripiler();
  }

// ==================== OPTIMALISERT FORTSETT Å SE ==================== //
function renderContinueWatching() {
  try {
    const section = document.getElementById("fortsett-section");
    const gallery = document.getElementById("fortsett-galleri");
    if (!section || !gallery) return;

    gallery.innerHTML = "";

    const cacheData = localStorage.getItem("watch_nordic_profiles_cache");
    if (cacheData) {
      heleProfilArrayet = sikkerJSONParse(cacheData, []);
    }

    const aktivIndex = parseInt(localStorage.getItem("aktivProfilIndex"), 10) || 0;
    const aktivNavn = localStorage.getItem("aktivProfil");
    const profil = heleProfilArrayet[aktivIndex] || heleProfilArrayet.find(p => p && p.navn === aktivNavn);

    if (!profil || !profil.fremdrift || typeof profil.fremdrift !== "object" || Object.keys(profil.fremdrift).length === 0) {
      section.style.display = "none";
      return;
    }

    // Hjelpefunksjon for å hente sist oppdaterte tidsstempel for et element
    const hentTid = (data) => {
      if (!data || typeof data !== "object") return 0;
      if (typeof data.lastUpdated === "number") return data.lastUpdated;
      if (typeof data.timestamp === "number") return data.timestamp;
      const ISOtid = data.sistOppdatert || data.sistSett || data.lastUpdated;
      if (ISOtid) {
        const parsed = new Date(ISOtid).getTime();
        return isNaN(parsed) ? 0 : parsed;
      }
      return 0;
    };

    // Sikre bakoverkompatibilitet hvis skjultFortsett tidligere var et Array
    if (!profil.skjultFortsett || typeof profil.skjultFortsett !== "object") {
      profil.skjultFortsett = {};
    } else if (Array.isArray(profil.skjultFortsett)) {
      const gammelArray = profil.skjultFortsett;
      profil.skjultFortsett = {};
      gammelArray.forEach(id => {
        profil.skjultFortsett[id] = hentTid(profil.fremdrift[id]) || 1;
      });
    }

    let fantInnhold = false;

    const sorterteFilmIder = Object.keys(profil.fremdrift).sort((a, b) => {
      const dataA = profil.fremdrift[a];
      const dataB = profil.fremdrift[b];
      return hentTid(dataB) - hentTid(dataA);
    });

    sorterteFilmIder.forEach((filmId) => {
      const dbData = profil.fremdrift[filmId];
      const progressVerdi = typeof dbData === "object" && dbData !== null ? (dbData.percent || 0) : Number(dbData || 0);
      const erFerdig = typeof dbData === "object" && dbData !== null && dbData.status === "ferdig";

      // Sjekk om tittelen er skjult
      const skjultTid = profil.skjultFortsett[filmId] || 0;
      const sistOppdatertTid = hentTid(dbData);

      if (skjultTid > 0) {
        // Hvis brukeren har sett videre ETTER at den ble skjult, vis den igjen!
        if (sistOppdatertTid > skjultTid) {
          delete profil.skjultFortsett[filmId];
          localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(heleProfilArrayet));
        } else {
          // Fortsatt skjult og ikke spilt av på nytt -> hopp over
          return;
        }
      }

      if (progressVerdi > 96 || erFerdig) return;

      let metadataMatch = null;
      let urlParamNavn = "";
      let spillType = "film";
      let sesongNr = "";
      let episodeNr = "";

      if (filmId.startsWith("film-")) {
        urlParamNavn = filmId.replace("film-", "");
        if (filmer[urlParamNavn]) {
          metadataMatch = filmer[urlParamNavn];
          spillType = "film";
        }
      } else if (filmId.startsWith("serie-")) {
        const serieMatch = filmId.match(/^serie-(.+)-s(\d+)-e(\d+)$/);
        if (serieMatch) {
          urlParamNavn = serieMatch[1];
          sesongNr = serieMatch[2];
          episodeNr = serieMatch[3];
        } else {
          const deler = filmId.split("-");
          urlParamNavn = deler[1];
          sesongNr = deler[2] ? deler[2].replace("s", "") : "1";
          episodeNr = deler[3] ? deler[3].replace("e", "") : "1";
        }

        if (serier[urlParamNavn]) {
          metadataMatch = serier[urlParamNavn];
          spillType = "serie";
        }
      }

      if (!metadataMatch) return;
      if (metadataMatch.publisert === false) return;

      if (erInnloggetSomBarn) {
        if (!erEgnetForBarn(metadataMatch) || !sjekkAldersgrense(metadataMatch)) return;
      }

      fantInnhold = true;

      const bigPlayerHref = spillType === "serie"
        ? `film-mal.html?navn=${encodeURIComponent(urlParamNavn)}&sesong=${encodeURIComponent(sesongNr)}&episode=${encodeURIComponent(episodeNr)}&returUrl=${encodeURIComponent("Hovedside.html")}`
        : `film-mal.html?navn=${encodeURIComponent(urlParamNavn)}&returUrl=${encodeURIComponent("Hovedside.html")}`;
      const detailPlayerHref = spillType === "serie"
        ? `film.html?navn=${encodeURIComponent(urlParamNavn)}&autoPlayInline=1&resumeSeason=${encodeURIComponent(sesongNr)}&resumeEpisode=${encodeURIComponent(episodeNr)}`
        : `film.html?navn=${encodeURIComponent(urlParamNavn)}&autoPlayInline=1`;
      const hrefUrl = window.innerWidth <= 767 ? detailPlayerHref : bigPlayerHref;

      let bildeKilde = metadataMatch.poster || metadataMatch.bilde || "";
      if (spillType === "serie" && metadataMatch.sesonger && metadataMatch.sesonger[sesongNr]) {
        const sesongData = metadataMatch.sesonger[sesongNr];
        const episoder = Array.isArray(sesongData)
          ? sesongData
          : (sesongData && typeof sesongData === "object" ? Object.values(sesongData) : []);
        const epInfo = episoder.find(e => String(e?.episode ?? e?.episodeNr ?? "") === String(episodeNr));
        if (epInfo && epInfo.bilde) {
          bildeKilde = epInfo.bilde;
        }
      }

      const card = document.createElement("div");
      card.classList.add("continue-item");
      const link = document.createElement("a");
      link.href = hrefUrl;
      link.classList.add("continue-link");

      const episodeTekst = spillType === "serie" && sesongNr && episodeNr
        ? ` • S${sesongNr}E${episodeNr}` 
        : "";

      const tittelClean = escapeHTML(metadataMatch.tittel || "");

      link.innerHTML = `
        <div class="continue-media-wrap">
          ${bildeKilde 
            ? `<img src="${escapeHTML(bildeKilde)}" alt="${tittelClean}" loading="lazy">` 
            : `<div style="width:100%; height:100%; background:#1a2629; display:flex; align-items:center; justify-content:center; padding:10px; text-align:center; font-size:12px; color:#fff;">${tittelClean || 'Mangler bilde'}</div>`
          }
          <div class="progress-bar" style="--progress: ${Math.min(100, Math.max(0, progressVerdi))}%;"></div>
        </div>
        <span class="continue-title">${tittelClean}${escapeHTML(episodeTekst)}</span>
      `;

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "delete-progress-btn";
      deleteBtn.type = "button";
      deleteBtn.title = "Skjul fra Fortsett å se";
      deleteBtn.setAttribute("aria-label", `Skjul ${tittelClean || "tittel"} fra Fortsett å se`);
      deleteBtn.innerHTML = '<i class="fas fa-trash-alt"></i>';
      card.append(link, deleteBtn);

      deleteBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (deleteBtn.disabled) return;
        deleteBtn.disabled = true;

        if (!profil.skjultFortsett || typeof profil.skjultFortsett !== "object" || Array.isArray(profil.skjultFortsett)) {
          profil.skjultFortsett = {};
        }

        // Sett nøyaktig tidsstempel for når knappen ble trykket
        profil.skjultFortsett[filmId] = Date.now();

        localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(heleProfilArrayet));

        if (registrertBruker) {
          try {
            const userDocRef = doc(db, "users", registrertBruker.uid);
            await setDoc(userDocRef, {
              profiler: heleProfilArrayet
            }, { merge: true });
          } catch (err) {
            console.error("Feil ved skjuling av tittel i Firebase:", err);
            deleteBtn.disabled = false;
            deleteBtn.title = "Kunne ikke lagre skjuling. Prøv igjen.";
            deleteBtn.setAttribute("aria-label", "Kunne ikke lagre skjuling. Prøv igjen.");
            return;
          }
        }

        card.style.transition = "all 0.3s ease";
        card.style.transform = "scale(0.8)";
        card.style.opacity = "0";
        setTimeout(() => {
          card.remove();
          if (gallery.children.length === 0) {
            section.style.display = "none";
          } else {
            oppdaterAlleGalleripiler();
          }
        }, 300);
      });

      gallery.appendChild(card);
    });

    if (fantInnhold) {
      section.style.display = "block";
      initGalleripiler();
      oppdaterAlleGalleripiler();
    } else {
      section.style.display = "none";
    }
  } catch (err) {
    console.error("Feil i renderContinueWatching:", err);
  }
}
  // ==================== FIRESTORE DATAHENTING MED CACHE ==================== //
  function startManagedContentListeners() {
    if (unsubscribeGalleryListener && unsubscribePageListener) return;
    if (unsubscribeGalleryListener) unsubscribeGalleryListener();
    if (unsubscribePageListener) unsubscribePageListener();
    if (unsubscribeMovieListener) unsubscribeMovieListener();
    if (unsubscribeSeriesListener) unsubscribeSeriesListener();

    unsubscribeGalleryListener = onSnapshot(collection(db, "gallerier"), snapshot => {
      gallerier = Object.fromEntries(snapshot.docs.map(item => [item.id, item.data()]));
      localStorage.setItem("watch_nordic_gallerier_cache", JSON.stringify(gallerier));
      if (window.location.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0] === "home") byggSiden();
    }, error => {
      console.error("Kunne ikke synkronisere gallerier i sanntid:", error);
    });

    unsubscribePageListener = onSnapshot(collection(db, "menysider"), snapshot => {
      menysider = Object.fromEntries(snapshot.docs.map(item => [item.id, item.data()]));
      localStorage.setItem("watch_nordic_menysider_cache", JSON.stringify(menysider));
      if (window.location.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0] === "home") byggSiden();
    }, error => {
      console.error("Kunne ikke synkronisere menysider i sanntid:", error);
    });

    unsubscribeMovieListener = onSnapshot(collection(db, "filmer"), snapshot => {
      filmer = Object.fromEntries(snapshot.docs.map(item => [item.id, item.data()]));
      localStorage.setItem("watch_nordic_filmer_cache", JSON.stringify(filmer));
      if (window.location.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0] === "home") byggSiden();
    }, error => {
      console.error("Kunne ikke synkronisere filmer i sanntid:", error);
    });

    unsubscribeSeriesListener = onSnapshot(collection(db, "serier"), snapshot => {
      serier = Object.fromEntries(snapshot.docs.map(item => [item.id, item.data()]));
      localStorage.setItem("watch_nordic_serier_cache", JSON.stringify(serier));
      if (window.location.hash.replace(/^#\/?/, "").split(/[?&]/, 1)[0] === "home") byggSiden();
    }, error => {
      console.error("Kunne ikke synkronisere serier i sanntid:", error);
    });
  }

  async function hentDataFraFirestore() {
    startManagedContentListeners();
    const cacheKeyFilmer = "watch_nordic_filmer_cache";
    const cacheKeySerier = "watch_nordic_serier_cache";
    const cacheKeyGallerier = "watch_nordic_gallerier_cache";
    const cacheKeyMenysider = "watch_nordic_menysider_cache";

    const lagredeFilmer = localStorage.getItem(cacheKeyFilmer);
    const lagredeSerier = localStorage.getItem(cacheKeySerier);

    if (lagredeFilmer && lagredeSerier) {
      filmer = sikkerJSONParse(lagredeFilmer, {});
      serier = sikkerJSONParse(lagredeSerier, {});
      gallerier = sikkerJSONParse(localStorage.getItem(cacheKeyGallerier), {});
      menysider = sikkerJSONParse(localStorage.getItem(cacheKeyMenysider), {});
      byggSiden();
    }

    try {
      const [filmerSnap, serierSnap] = await Promise.all([
        getDocs(collection(db, "filmer")),
        getDocs(collection(db, "serier"))
      ]);

      const nyeFilmer = {};
      filmerSnap.forEach(docSnap => { nyeFilmer[docSnap.id] = docSnap.data(); });

      const nyeSerier = {};
      serierSnap.forEach(docSnap => { nyeSerier[docSnap.id] = docSnap.data(); });

      localStorage.setItem(cacheKeyFilmer, JSON.stringify(nyeFilmer));
      localStorage.setItem(cacheKeySerier, JSON.stringify(nyeSerier));

      filmer = nyeFilmer;
      serier = nyeSerier;

      const [galleriResultat, sideResultat] = await Promise.allSettled([
        getDocs(collection(db, "gallerier")),
        getDocs(collection(db, "menysider"))
      ]);
      if (galleriResultat.status === "fulfilled") {
        gallerier = Object.fromEntries(galleriResultat.value.docs.map(item => [item.id, item.data()]));
        localStorage.setItem(cacheKeyGallerier, JSON.stringify(gallerier));
      } else {
        console.error("Kunne ikke hente gallerier fra Firestore:", galleriResultat.reason);
      }
      if (sideResultat.status === "fulfilled") {
        menysider = Object.fromEntries(sideResultat.value.docs.map(item => [item.id, item.data()]));
        localStorage.setItem(cacheKeyMenysider, JSON.stringify(menysider));
      } else {
        console.error("Kunne ikke hente menysider fra Firestore:", sideResultat.reason);
      }
      
      byggSiden();
    } catch (feil) {
      console.error("Feil ved henting av data fra Firestore:", feil);
    }
  }

  function byggSiden() {
    try {
      renderNyligLagtTil("nytt-innhold-section", "nytt-innhold-galleri", 5);
      renderContinueWatching();
      oppdaterBanner();
      visAdministrerteSider();
      initGalleripiler();
      oppdaterAlleGalleripiler();
      window.dispatchEvent(new Event("spa:home-rendered"));
    } catch (err) {
      console.error("Feil i byggSiden:", err);
    }
  }

  let firstHomeRouteChange = true;
  window.addEventListener("spa:routechange", event => {
    if (event.detail?.route !== "home") return;
    if (firstHomeRouteChange) {
      firstHomeRouteChange = false;
    } else {
      hentDataFraFirestore();
    }
    erInnloggetSomBarn = localStorage.getItem("isKids") === "true";
    maksAldersgrense = localStorage.getItem("maksAldersgrense") || "12";
    byggSiden();
  });

  // Start henting av data
  hentDataFraFirestore();

  // ==================== NAV SCROLL EFFECT ==================== //
  let ticking = false;
  function oppdaterNavScroll() {
    if (!ticking) {
      window.requestAnimationFrame(() => {
        const navbar = document.querySelector("nav") || document.querySelector("header");
        if (navbar) {
          if (window.scrollY > 50) {
            navbar.classList.add("scrolled");
          } else {
            navbar.classList.remove("scrolled");
          }
        }
        ticking = false;
      });
      ticking = true;
    }
  }

  window.addEventListener("scroll", oppdaterNavScroll, { passive: true });
