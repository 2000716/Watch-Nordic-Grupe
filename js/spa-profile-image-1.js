
import { auth, db } from "../firebase-oppsett.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs, setDoc } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { PROFILE_COLOR_PALETTE } from "./profile-choice-config.js";

const urlParams = new URLSearchParams(window.location.search);
const aktivProfilIndex = parseInt(urlParams.get('index')) || 0;

const sporEl = document.getElementById('karusell-spor');
const viewportEl = document.getElementById('viewport');
const pilVenstre = document.getElementById('pil-venstre');
const pilHoyre = document.getElementById('pil-hoyre');

let scrollPosisjon = 0;
let valgtBilde = null;
let valgtProfilvalg = null;
let profilvalg = [];
let profiler = [];
let docRef = null;

function erTryggBildeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.origin === window.location.origin;
  } catch {
    return false;
  }
}

// Les inn cache med en gang for å forhindre layout-hopp
const cachedProfiles = localStorage.getItem("watch_nordic_profiles_cache");
if (cachedProfiles) {
  try {
    profiler = JSON.parse(cachedProfiles);
    if (profiler[aktivProfilIndex]) {
      valgtBilde = profiler[aktivProfilIndex].bilde || null;
      valgtProfilvalg = {
        id: profiler[aktivProfilIndex].profilvalgId || "",
        bilde: profiler[aktivProfilIndex].bilde || "",
        logoUrl: profiler[aktivProfilIndex].logoUrl || "",
        farge: profiler[aktivProfilIndex].farge || ""
      };
    }
  } catch (e) {
    console.error("Feil ved lesing av cache:", e);
  }
}

function byggKarusell() {
  sporEl.innerHTML = "";

  if (profilvalg.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "Ingen profilbilder er lagt til ennå. Kontakt administratoren.";
    sporEl.appendChild(empty);
  }

  profilvalg.forEach(item => {
    const avatarItem = document.createElement('div');
    avatarItem.className = 'avatar-item';
    avatarItem.dataset.id = item.id;
    
    if (item.farge) {
      avatarItem.style.setProperty('--active-color', item.farge);
    }

    const wrap = document.createElement('div');
    wrap.className = 'avatar-bilde-wrap';

    const bg = document.createElement('div');
    bg.className = 'avatar-bg';

    const badge = document.createElement('div');
    badge.className = 'valgt-badget';
    badge.innerHTML = '<i class="fa-solid fa-check"></i>';

    const img = document.createElement('img');
    img.src = item.bilde;
    img.alt = item.navn;
    img.className = 'avatar-bilde';

    wrap.appendChild(bg);
    wrap.appendChild(badge);
    wrap.appendChild(img);

    if (item.logoUrl) {
      const logoWrap = document.createElement('div');
      logoWrap.className = 'film-logo-wrap';

      const logoImg = document.createElement('img');
      logoImg.src = item.logoUrl;
      logoImg.alt = "Logo";
      logoImg.className = "film-logo";

      logoWrap.appendChild(logoImg);
      wrap.appendChild(logoWrap);
    }

    avatarItem.appendChild(wrap);

    const navnEl = document.createElement('div');
    navnEl.className = 'karakter-navn';
    navnEl.textContent = item.navn;
    avatarItem.appendChild(navnEl);

    avatarItem.addEventListener('click', () => {
      valgtProfilvalg = item;
      valgtBilde = item.bilde;
      oppdaterValgMarkering();
    });

    sporEl.appendChild(avatarItem);
  });

  oppdaterValgMarkering();

  setTimeout(() => {
    fokuserePaaValgtProfil();
  }, 50);
}

function hentMaksScroll() {
  const style = window.getComputedStyle(viewportEl);
  const paddingLeft = parseFloat(style.paddingLeft) || 0;
  const paddingRight = parseFloat(style.paddingRight) || 0;
  
  const synthViewportWidth = viewportEl.clientWidth - paddingLeft - paddingRight;
  const totalBredde = sporEl.scrollWidth;
  const maks = -(totalBredde - synthViewportWidth);
  return maks > 0 ? 0 : maks;
}

function fokuserePaaValgtProfil() {
  if (!valgtBilde) return;

  const kortListe = Array.from(sporEl.querySelectorAll('.avatar-item'));
  const valgtIndex = kortListe.findIndex(el => el.dataset.id === valgtProfilvalg?.id);

  if (valgtIndex !== -1) {
    const kort = kortListe[0];
    if (!kort) return;

    const kortBredde = kort.offsetWidth;
    const gap = 50; 
    const totalKortBredde = kortBredde + gap;
    
    const style = window.getComputedStyle(viewportEl);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const synthViewportWidth = viewportEl.clientWidth - paddingLeft - paddingRight;

    let nyPosisjon = -(valgtIndex * totalKortBredde) + (synthViewportWidth / 2) - (kortBredde / 2);
    const maksScroll = hentMaksScroll();

    if (nyPosisjon < maksScroll) nyPosisjon = maksScroll;
    if (nyPosisjon > 0) nyPosisjon = 0;

    scrollPosisjon = nyPosisjon;
    sporEl.style.transform = `translateX(${scrollPosisjon}px)`;
    oppdaterPilSynlighet();
  }
}

function flyttKarusell(retning) {
  const kort = sporEl.querySelector('.avatar-item');
  if (!kort) return;

  const stegBredde = kort.offsetWidth + 50; 
  const maksScroll = hentMaksScroll();

  scrollPosisjon -= retning * stegBredde;

  if (scrollPosisjon < maksScroll) scrollPosisjon = maksScroll;
  if (scrollPosisjon > 0) scrollPosisjon = 0;

  sporEl.style.transform = `translateX(${scrollPosisjon}px)`;
  oppdaterPilSynlighet();
}

function oppdaterPilSynlighet() {
  const maksScroll = hentMaksScroll();
  
  pilVenstre.disabled = scrollPosisjon >= -2;
  pilHoyre.disabled = scrollPosisjon <= (maksScroll + 2);
}

function oppdaterValgMarkering() {
  document.querySelectorAll('.avatar-item').forEach(el => {
    const isSelected = el.dataset.id === valgtProfilvalg?.id;
    el.classList.toggle('selected', isSelected);
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') flyttKarusell(-1);
  if (e.key === 'ArrowRight') flyttKarusell(1);
  if (e.key === 'Enter') tilbakeTilKonto();
});

let startX = 0;

viewportEl.addEventListener('touchstart', (e) => {
  startX = e.touches[0].clientX;
}, { passive: true });

viewportEl.addEventListener('touchend', (e) => {
  const diffX = startX - e.changedTouches[0].clientX;
  if (Math.abs(diffX) > 40) {
    flyttKarusell(diffX > 0 ? 1 : -1);
  }
}, { passive: true });

window.addEventListener('resize', () => {
  fokuserePaaValgtProfil();
});

onAuthStateChanged(auth, async (user) => {
  if (user) {
    docRef = doc(db, "users", user.uid);
    try {
      const optionsSnapshot = await getDocs(collection(db, "profilvalg"));
      profilvalg = optionsSnapshot.docs
        .map(item => ({ id: item.id, ...item.data() }))
        .filter(item => typeof item.navn === "string" && item.navn.trim()
          && erTryggBildeUrl(item.bilde)
          && PROFILE_COLOR_PALETTE.some(color => color.value === item.farge)
          && (!item.logoUrl || erTryggBildeUrl(item.logoUrl)))
        .sort((a, b) => a.navn.localeCompare(b.navn, "no"));
      await hentProfilbildeFraDb();
      byggKarusell();
    } catch (error) {
      console.error("Kunne ikke laste profilvalg:", error);
      sporEl.textContent = "Kunne ikke laste profilbilder. Prøv igjen senere.";
    }
  } else {
    window.spaNavigate("Innlogging.html");
  }
});

async function hentProfilbildeFraDb() {
  try {
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      profiler = docSnap.data().profiler || [];
      localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(profiler));
      if (profiler[aktivProfilIndex]) {
        const activeProfile = profiler[aktivProfilIndex];
        valgtBilde = activeProfile.bilde || null;
        valgtProfilvalg = profilvalg.find(item => item.id === activeProfile.profilvalgId)
          || profilvalg.find(item => item.bilde === activeProfile.bilde)
          || null;
        oppdaterValgMarkering();
        fokuserePaaValgtProfil();
      }
    }
  } catch (err) {
    console.error("Feil ved henting fra DB:", err);
  }
}

async function tilbakeTilKonto() {
  if (profiler[aktivProfilIndex] && valgtProfilvalg) {
    profiler[aktivProfilIndex].bilde = valgtProfilvalg.bilde;
    profiler[aktivProfilIndex].logoUrl = valgtProfilvalg.logoUrl || "";
    profiler[aktivProfilIndex].farge = valgtProfilvalg.farge;
    profiler[aktivProfilIndex].profilvalgId = valgtProfilvalg.id;
    localStorage.setItem("watch_nordic_profiles_cache", JSON.stringify(profiler));

    const activeProfileIndex = Number.parseInt(localStorage.getItem("aktivProfilIndex") || "0", 10) || 0;
    if (activeProfileIndex === aktivProfilIndex) {
      localStorage.setItem("profilbilde", valgtProfilvalg.bilde);
      localStorage.setItem("profilfarge", valgtProfilvalg.farge);
      window.dispatchEvent(new Event("watchnordic:profile-updated"));
    }

    if (docRef) {
      try {
        await setDoc(docRef, { profiler: profiler }, { merge: true });
      } catch (err) {
        console.error("Feil ved lagring til Firestore:", err);
        alert("Kunne ikke lagre profilvalget. Kontroller tilkoblingen og prøv igjen.");
        return;
      }
    }
  }
  window.spaNavigate(`konto.html?index=${aktivProfilIndex}`);
}

window.flyttKarusell = flyttKarusell;
window.tilbakeTilKonto = tilbakeTilKonto;
