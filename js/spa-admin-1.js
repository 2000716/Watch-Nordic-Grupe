
    import { db, auth } from "../firebase-oppsett.js";
    import { signInWithEmailAndPassword, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
    import { addDoc, collection, getDocs, doc, getDoc, setDoc, deleteDoc, query, where } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
    import { PROFILE_COLOR_PALETTE } from "./profile-choice-config.js";

    let tmdbSearchController = null;
    let archiveSearchController = null;
    let archiveSelectedButton = null;
    let adminFilmer = [];
    let adminSerier = [];
    let redigererGalleriId = null;
    let gallerietsInnhold = [];
    let redigererProfilvalgId = null;
    let profilvalg = [];

    // Hjelpefunksjon for å unngå XSS-injeksjoner i innerHTML
    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function visMelding(tekst, type = "success") {
        const notif = document.getElementById("globalNotif");
        if (!notif) return;
        notif.className = `app-notification ${type}`;
        notif.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-circle'}"></i> ${escapeHtml(tekst)}`;
        notif.style.display = "block";
        setTimeout(() => { notif.style.display = "none"; }, 4000);
    }

    function visInnloggingsfeil(tekst) {
        const errorMsg = document.getElementById("loginErrorMsg");
        if (!errorMsg) return;
        errorMsg.textContent = tekst;
        errorMsg.style.display = "block";
    }

    const profileChoiceColorSelect = document.getElementById("profileChoiceColor");
    PROFILE_COLOR_PALETTE.forEach(color => {
        const option = document.createElement("option");
        option.value = color.value;
        option.textContent = `${color.name} (${color.value})`;
        profileChoiceColorSelect?.appendChild(option);
    });

    function gyldigBildeUrl(value) {
        try {
            const url = new URL(value);
            return url.protocol === "https:" || url.origin === window.location.origin;
        } catch {
            return false;
        }
    }

    function visProfilvalg() {
        const list = document.getElementById("profileChoiceList");
        if (!list) return;
        list.replaceChildren();

        profilvalg.forEach(item => {
            const row = document.createElement("div");
            row.className = "management-list-item profile-choice-list-item";
            const identity = document.createElement("div");
            identity.className = "profile-choice-identity";
            const image = document.createElement("img");
            image.src = item.bilde;
            image.alt = "";
            identity.appendChild(image);
            if (item.logoUrl) {
                const logo = document.createElement("img");
                logo.className = "profile-choice-logo";
                logo.src = item.logoUrl;
                logo.alt = "Logo";
                identity.appendChild(logo);
            }

            const details = document.createElement("div");
            details.className = "profile-choice-details";
            const name = document.createElement("strong");
            name.textContent = item.navn;
            const color = document.createElement("span");
            color.className = "profile-choice-color";
            color.style.setProperty("--profile-choice-color", item.farge);
            color.textContent = item.farge;
            details.append(name, color);
            identity.appendChild(details);

            const actions = document.createElement("span");
            const edit = document.createElement("button");
            edit.type = "button";
            edit.dataset.editProfileChoice = item.id;
            edit.textContent = "Rediger";
            const remove = document.createElement("button");
            remove.type = "button";
            remove.dataset.deleteProfileChoice = item.id;
            remove.textContent = "Slett";
            actions.append(edit, remove);
            row.append(identity, actions);
            list.appendChild(row);
        });

        if (profilvalg.length === 0) {
            const empty = document.createElement("p");
            empty.textContent = "Ingen profilvalg er lagt til ennå.";
            list.appendChild(empty);
        }
    }

    async function lastInnProfilvalg() {
        const snapshot = await getDocs(collection(db, "profilvalg"));
        profilvalg = snapshot.docs
            .map(item => ({ id: item.id, ...item.data() }))
            .filter(item => typeof item.navn === "string" && item.navn.trim() && gyldigBildeUrl(item.bilde)
                && PROFILE_COLOR_PALETTE.some(color => color.value === item.farge)
                && (!item.logoUrl || gyldigBildeUrl(item.logoUrl)))
            .sort((a, b) => a.navn.localeCompare(b.navn, "no"));
        visProfilvalg();
    }

    function nullstillProfilvalgskjema() {
        redigererProfilvalgId = null;
        document.getElementById("profileChoiceForm")?.reset();
        document.getElementById("profileChoiceColor").value = PROFILE_COLOR_PALETTE[0].value;
        document.getElementById("profileChoiceFormHeading").textContent = "Legg til profilvalg";
        const saveButton = document.getElementById("saveProfileChoiceBtn");
        saveButton.innerHTML = '<i class="fas fa-plus"></i> Legg til profilvalg';
        document.getElementById("cancelProfileChoiceEditBtn").classList.add("hidden");
    }

    async function lagreProfilvalg(event) {
        event.preventDefault();
        const navn = document.getElementById("profileChoiceName").value.trim();
        const bilde = document.getElementById("profileChoiceImage").value.trim();
        const logoUrl = document.getElementById("profileChoiceLogo").value.trim();
        const farge = document.getElementById("profileChoiceColor").value;
        if (!navn || !gyldigBildeUrl(bilde) || (logoUrl && !gyldigBildeUrl(logoUrl))
            || !PROFILE_COLOR_PALETTE.some(color => color.value === farge)) {
            visMelding("Fyll inn et navn, gyldige bilde-URL-er og en farge fra paletten.", "error");
            return;
        }

        try {
            const data = { navn, bilde, logoUrl, farge };
            let id = redigererProfilvalgId;
            if (id) {
                await setDoc(doc(db, "profilvalg", id), data, { merge: true });
            } else {
                id = (await addDoc(collection(db, "profilvalg"), data)).id;
            }
            profilvalg = [...profilvalg.filter(item => item.id !== id), { id, ...data }]
                .sort((a, b) => a.navn.localeCompare(b.navn, "no"));
            visProfilvalg();
            nullstillProfilvalgskjema();
            visMelding("Profilvalget ble lagret.", "success");
        } catch (err) {
            console.error("Kunne ikke lagre profilvalg:", err);
            visMelding("Kunne ikke lagre profilvalget: " + err.message, "error");
        }
    }

    document.getElementById("profileChoiceForm")?.addEventListener("submit", lagreProfilvalg);
    document.getElementById("cancelProfileChoiceEditBtn")?.addEventListener("click", nullstillProfilvalgskjema);
    document.getElementById("profileChoiceList")?.addEventListener("click", async event => {
        const editButton = event.target.closest("[data-edit-profile-choice]");
        if (editButton) {
            const item = profilvalg.find(choice => choice.id === editButton.dataset.editProfileChoice);
            if (!item) return;
            redigererProfilvalgId = item.id;
            document.getElementById("profileChoiceName").value = item.navn;
            document.getElementById("profileChoiceImage").value = item.bilde;
            document.getElementById("profileChoiceLogo").value = item.logoUrl || "";
            document.getElementById("profileChoiceColor").value = item.farge;
            document.getElementById("profileChoiceFormHeading").textContent = "Rediger profilvalg";
            document.getElementById("saveProfileChoiceBtn").innerHTML = '<i class="fas fa-save"></i> Lagre endringer';
            document.getElementById("cancelProfileChoiceEditBtn").classList.remove("hidden");
            return;
        }

        const deleteButton = event.target.closest("[data-delete-profile-choice]");
        if (!deleteButton || !confirm("Vil du slette dette profilvalget?")) return;
        try {
            await deleteDoc(doc(db, "profilvalg", deleteButton.dataset.deleteProfileChoice));
            profilvalg = profilvalg.filter(item => item.id !== deleteButton.dataset.deleteProfileChoice);
            visProfilvalg();
            if (redigererProfilvalgId === deleteButton.dataset.deleteProfileChoice) nullstillProfilvalgskjema();
            visMelding("Profilvalget ble slettet.", "success");
        } catch (err) {
            console.error("Kunne ikke slette profilvalg:", err);
            visMelding("Kunne ikke slette profilvalget: " + err.message, "error");
        }
    });

    // --- AUTOMATISK INNSJEKKING VED OPPDATERING (PERSISTENS) ---
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            try {
                const ansattSnap = await getDoc(doc(db, "ansatte", user.uid));
                if (!ansattSnap.exists()) {
                    visLoginSkjema();
                    visInnloggingsfeil("Kontoen har ikke tilgang til adminpanelet.");
                    return;
                }

                document.getElementById("loginSection")?.classList.add("hidden");
                document.getElementById("adminSection")?.classList.remove("hidden");
                await lastInnAltData();
            } catch (err) {
                console.error("Kunne ikke bekrefte admin-tilgang eller laste admin-data:", err);
                if (document.getElementById("adminSection")?.classList.contains("hidden")) {
                    visLoginSkjema();
                    visInnloggingsfeil("Kunne ikke kontrollere admin-tilgang. Kontroller tilkoblingen og prøv igjen.");
                } else {
                    visMelding("Kunne ikke laste admin-data: " + err.message, "error");
                }
            }
        } else {
            visLoginSkjema();
        }
    });

    function visLoginSkjema() {
        tmdbSearchController?.abort();
        archiveSearchController?.abort();
        if (archiveSelectedButton) archiveSelectedButton.disabled = false;
        archiveSelectedButton = null;
        const apiKeyInput = document.getElementById("tmdbApiKey");
        if (apiKeyInput) apiKeyInput.value = "";
        document.getElementById("loginSection")?.classList.remove("hidden");
        document.getElementById("adminSection")?.classList.add("hidden");
    }

    async function simulerInnlogging() {
        const emailInput = document.getElementById("emailInput");
        const passwordInput = document.getElementById("passwordInput");
        const errorMsg = document.getElementById("loginErrorMsg");

        if (!emailInput || !passwordInput) return;

        const email = emailInput.value.trim();
        const password = passwordInput.value;
        if (errorMsg) errorMsg.style.display = "none";

        try {
            await signInWithEmailAndPassword(auth, email, password);
        } catch (err) {
            console.error("Innlogging til admin mislyktes:", err);
            const message = err.code === "auth/network-request-failed"
                ? "Kunne ikke koble til innloggingstjenesten. Kontroller nettverket og prøv igjen."
                : "Feil ved innlogging. Kontroller e-postadressen og passordet.";
            if (errorMsg) visInnloggingsfeil(message);
        }
    }

    window.simulerInnlogging = simulerInnlogging;

    document.getElementById("loginBtn")?.addEventListener("click", simulerInnlogging);
    document.getElementById("refreshAdminDataBtn")?.addEventListener("click", async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            await window.lastInnAltData(true);
            visMelding("Adminoversikten er oppdatert.", "success");
        } catch (err) {
            console.error("Kunne ikke oppdatere adminoversikten:", err);
            visMelding("Feil ved oppdatering: " + err.message, "error");
        } finally {
            button.disabled = false;
        }
    });

    window.byttTab = function(tab) {
        const tabs = ['oversikt', 'filmer', 'serier', 'gallerier', 'profilvalg', 'oppsett', 'leggTil'];
        tabs.forEach(t => {
            const contentEl = document.getElementById(`tab${t.charAt(0).toUpperCase() + t.slice(1)}`);
            const btnEl = document.getElementById(`tabBtn${t.charAt(0).toUpperCase() + t.slice(1)}`);
            if (t === tab) {
                contentEl?.classList.remove("hidden");
                btnEl?.classList.add("active");
            } else {
                contentEl?.classList.add("hidden");
                btnEl?.classList.remove("active");
            }
        });

        if (tab === 'leggTil' && !document.getElementById("inpId")?.getAttribute("data-redigerer")) {
            nullstillSkjema();
        }
        if (tab === 'oppsett' || tab === 'gallerier') lastInnKataloger(adminFilmer, adminSerier);
        if (tab === 'profilvalg') lastInnProfilvalg().catch(err => {
            console.error("Kunne ikke laste profilvalg:", err);
            visMelding("Kunne ikke laste profilvalg: " + err.message, "error");
        });
    }

    window.byttInnholdsType = function() {
        const type = document.getElementById("inpType").value;
        const filmFelt = document.getElementById("filmSpesifikkeFelt");
        const serieFelt = document.getElementById("serieSpesifikkeFelt");

        if (type === "serier") {
            filmFelt?.classList.add("hidden");
            serieFelt?.classList.remove("hidden");
        } else {
            filmFelt?.classList.remove("hidden");
            serieFelt?.classList.add("hidden");
        }
    }

    function oppdaterBlenderLisens() {
        const inpLisens = document.getElementById("inpLisens");
        const inpBlenderFilm = document.getElementById("inpBlenderFilm");
        if (!inpLisens || !inpBlenderFilm) return;

        if (inpBlenderFilm.checked) {
            inpLisens.value = "Creative Commons-lisens";
            inpLisens.readOnly = true;
        } else {
            inpLisens.readOnly = false;
        }
    }

    function innholdErPublisert(item) {
        return item.publisert !== false;
    }

    function innholdHarBanner(item) {
        return item.visIBanner === true
            || (item.visIBanner === undefined && Boolean(item.banner || item.bannerMobil));
    }

    function lagInnholdsbryter(field, checked, tittel) {
        const label = field === "publisert"
            ? (checked ? "Publisert" : "Upublisert")
            : (checked ? "Vises i banner" : "Ikke i banner");
        const ariaLabel = field === "publisert" ? `Publisering: ${tittel}` : `Hovedbanner: ${tittel}`;
        return `<label class="admin-switch"><input type="checkbox" data-content-setting="${field}" aria-label="${escapeHtml(ariaLabel)}" ${checked ? "checked" : ""}><span class="admin-switch-track"></span><span class="admin-switch-state">${label}</span></label>`;
    }

    async function lagreInnholdsstatus(event) {
        const input = event.target.closest("input[data-content-setting]");
        if (!input) return;

        const row = input.closest("tr[data-content-id]");
        const id = row?.dataset.contentId;
        const collectionName = row?.dataset.contentCollection;
        const field = input.dataset.contentSetting;
        const items = collectionName === "filmer" ? adminFilmer : collectionName === "serier" ? adminSerier : null;
        const item = items?.find(content => content.id === id);
        if (!id || !item || !["publisert", "visIBanner"].includes(field)) return;

        const previousValue = field === "publisert" ? innholdErPublisert(item) : innholdHarBanner(item);
        const nextValue = input.checked;
        if (field === "visIBanner" && nextValue && !item.banner && !item.bannerMobil) {
            input.checked = previousValue;
            visMelding("Legg til et bannerbilde i innstillingene for tittelen før du slår på banneret.", "error");
            return;
        }

        input.disabled = true;
        try {
            await setDoc(doc(db, collectionName, id), { [field]: nextValue }, { merge: true });
            if (collectionName === "filmer") {
                adminFilmer = adminFilmer.map(content => content.id === id ? { ...content, [field]: nextValue } : content);
            } else {
                adminSerier = adminSerier.map(content => content.id === id ? { ...content, [field]: nextValue } : content);
            }
            sessionStorage.removeItem("adminCache");
            sessionStorage.removeItem("adminCacheTid");

            const state = input.closest(".admin-switch")?.querySelector(".admin-switch-state");
            if (state) {
                state.textContent = field === "publisert"
                    ? (nextValue ? "Publisert" : "Upublisert")
                    : (nextValue ? "Vises i banner" : "Ikke i banner");
            }
            visMelding(`${item.tittel || id} ble ${field === "publisert" ? (nextValue ? "publisert" : "avpublisert") : (nextValue ? "lagt til i banneret" : "fjernet fra banneret")}.`, "success");
        } catch (err) {
            input.checked = previousValue;
            console.error("Kunne ikke oppdatere innholdsstatus:", err);
            visMelding("Kunne ikke lagre endringen: " + err.message, "error");
        } finally {
            input.disabled = false;
        }
    }

    ["filmTableBody", "serieTableBody"].forEach(tableId => {
        document.getElementById(tableId)?.addEventListener("change", lagreInnholdsstatus);
    });

    window.genererIDogAutomater = function() {
        if (!document.getElementById("inpId").getAttribute("data-redigerer")) {
            const tittel = document.getElementById("inpTittel").value;
            const id = tittel.toLowerCase().replace(/[^a-z0-9]/g, "-").replace(/-+/g, "-");
            document.getElementById("inpId").value = id;
            document.getElementById("inpSubtitleUrl").value = id ? `${id}.VTT` : "";
        }
    };

    function lagSlug(tekst) {
        return tekst.trim().toLowerCase()
            .replace(/æ/g, "ae")
            .replace(/[øö]/g, "o")
            .replace(/[åä]/g, "a")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
    }

    function leggTilValg(select, id, label) {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = label;
        select.appendChild(option);
    }

    function tegnKatalogListe(container, records, type) {
        if (!container) return;
        container.replaceChildren();

        records.forEach(record => {
            const row = document.createElement("div");
            row.className = "management-list-item";
            const label = document.createElement("span");
            label.textContent = record.tittel || record.id;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.dataset.deleteKind = type;
            remove.dataset.deleteId = record.id;
            remove.textContent = "Slett";
            row.append(label, remove);
            container.appendChild(row);
        });

        if (records.length === 0) {
            const empty = document.createElement("p");
            empty.textContent = "Ingen oppføringer ennå.";
            container.appendChild(empty);
        }
    }

    function oppdaterGalleriTittelVelger() {
        const select = document.getElementById("galleryItemSelect");
        const type = document.getElementById("galleryType")?.value || "alle";
        if (!select) return;

        select.replaceChildren(new Option("Velg en tittel", ""));
        const titler = [
            ...adminFilmer.map(item => ({ ...item, id: item.id, type: "filmer" })),
            ...adminSerier.map(item => ({ ...item, id: item.id, type: "serier" }))
        ].filter(item => type === "alle" || item.type === type)
            .sort((a, b) => (a.tittel || a.id).localeCompare(b.tittel || b.id, "no"));

        titler.forEach(item => {
            const option = new Option(`${item.tittel || item.id} (${item.type === "filmer" ? "Film" : "Serie"})`, `${item.type}:${item.id}`);
            select.appendChild(option);
        });
    }

    function tegnGalleriInnhold() {
        const container = document.getElementById("galleryItemsEditor");
        if (!container) return;
        container.replaceChildren();

        gallerietsInnhold.forEach((entry, index) => {
            const kilder = entry.type === "filmer" ? adminFilmer : adminSerier;
            const item = kilder.find(title => title.id === entry.id);
            const row = document.createElement("div");
            row.className = "management-list-item";
            const label = document.createElement("span");
            label.textContent = `${index + 1}. ${item?.tittel || entry.id} (${entry.type === "filmer" ? "Film" : "Serie"})`;

            const actions = document.createElement("span");
            [["up", "↑"], ["down", "↓"], ["remove", "Fjern"]].forEach(([action, text]) => {
                const button = document.createElement("button");
                button.type = "button";
                button.dataset.galleryItemAction = action;
                button.dataset.galleryItemIndex = String(index);
                button.textContent = text;
                if ((action === "up" && index === 0) || (action === "down" && index === gallerietsInnhold.length - 1)) {
                    button.disabled = true;
                }
                actions.appendChild(button);
            });
            row.append(label, actions);
            container.appendChild(row);
        });

        if (gallerietsInnhold.length === 0) {
            const empty = document.createElement("p");
            empty.textContent = "Ingen titler lagt til ennå.";
            container.appendChild(empty);
        }
    }

    function tegnGalleriListe(container, records) {
        if (!container) return;
        container.replaceChildren();
        records.forEach(record => {
            const row = document.createElement("div");
            row.className = "management-list-item";
            const label = document.createElement("span");
            label.textContent = `${record.tittel || record.id} · Rekkefølge ${Number(record.rekkefolge) || 0}`;
            const actions = document.createElement("span");
            const edit = document.createElement("button");
            edit.type = "button";
            edit.dataset.editGallery = record.id;
            edit.textContent = "Rediger";
            const remove = document.createElement("button");
            remove.type = "button";
            remove.dataset.deleteKind = "galleri";
            remove.dataset.deleteId = record.id;
            remove.textContent = "Slett";
            actions.append(edit, remove);
            row.append(label, actions);
            container.appendChild(row);
        });
        if (records.length === 0) {
            const empty = document.createElement("p");
            empty.textContent = "Ingen gallerier ennå.";
            container.appendChild(empty);
        }
    }

    async function lastInnKataloger(filmerData, serierData) {
        try {
            const [sjangerSnap, galleriSnap, sideSnap] = await Promise.all([
                getDocs(collection(db, "sjangere")),
                getDocs(collection(db, "gallerier")),
                getDocs(collection(db, "menysider"))
            ]);

            const sjangere = new Map();
            sjangerSnap.forEach(item => {
                const data = item.data();
                if (data.tittel) sjangere.set(item.id, data.tittel);
            });
            [...(filmerData || adminFilmer), ...(serierData || adminSerier)].forEach(item => {
                const sjanger = Array.isArray(item.metadata) ? item.metadata[2] : "";
                if (sjanger) {
                    const id = lagSlug(sjanger);
                    if (id && !sjangere.has(id)) sjangere.set(id, sjanger);
                }
            });

            const gallerier = galleriSnap.docs.map(item => ({ id: item.id, ...item.data() }))
                .sort((a, b) => (Number(a.rekkefolge) || 0) - (Number(b.rekkefolge) || 0) || (a.tittel || "").localeCompare(b.tittel || "", "no"));
            const sider = sideSnap.docs.map(item => ({ id: item.id, ...item.data() }))
                .sort((a, b) => (a.tittel || "").localeCompare(b.tittel || "", "no"));
            const sorterteSjangere = [...sjangere.entries()]
                .map(([id, tittel]) => ({ id, tittel }))
                .sort((a, b) => a.tittel.localeCompare(b.tittel, "no"));

            const pageGallerySelect = document.getElementById("menuPageGallery");
            const manageGallerySelect = document.getElementById("galleryManageSelect");
            const selectedGalleryId = redigererGalleriId || manageGallerySelect?.value || "";
            const genreDatalist = document.getElementById("availableGenres");
            pageGallerySelect?.replaceChildren(new Option("Velg galleri", ""));
            manageGallerySelect?.replaceChildren(new Option("Velg et eksisterende galleri", ""));
            genreDatalist?.replaceChildren();

            sorterteSjangere.forEach(item => {
                if (genreDatalist) {
                    const option = document.createElement("option");
                    option.value = item.tittel;
                    genreDatalist.appendChild(option);
                }
            });
            gallerier.forEach(item => {
                if (pageGallerySelect) leggTilValg(pageGallerySelect, item.id, item.tittel || item.id);
                if (manageGallerySelect) leggTilValg(manageGallerySelect, item.id, item.tittel || item.id);
            });
            if (manageGallerySelect) manageGallerySelect.value = selectedGalleryId;

            tegnKatalogListe(document.getElementById("genreList"), sorterteSjangere, "sjanger");
            tegnGalleriListe(document.getElementById("galleryList"), gallerier);
            tegnKatalogListe(document.getElementById("menuPageList"), sider, "menyside");
            oppdaterGalleriTittelVelger();
        } catch (err) {
            console.error("Kunne ikke laste plattforminnhold:", err);
            visMelding("Kunne ikke laste sjangere, gallerier og menysider: " + err.message, "error");
        }
    }

    async function slettKatalogoppforing(kind, id) {
        const labels = { sjanger: "sjangeren", galleri: "galleriet", menyside: "menysiden" };
        if (!id || !labels[kind] || !confirm(`Vil du slette ${labels[kind]}?`)) return;

        try {
            if (kind === "galleri") {
                const linkedPages = await getDocs(query(collection(db, "menysider"), where("galleriId", "==", id)));
                await Promise.all(linkedPages.docs.map(page => deleteDoc(page.ref)));
                await deleteDoc(doc(db, "gallerier", id));
            } else {
                const collectionName = kind === "sjanger" ? "sjangere" : "menysider";
                await deleteDoc(doc(db, collectionName, id));
            }
            if (kind === "galleri" && redigererGalleriId === id) {
                document.getElementById("cancelGalleryEditBtn")?.click();
            }
            sessionStorage.removeItem("adminCache");
            localStorage.removeItem("watch_nordic_gallerier_cache");
            localStorage.removeItem("watch_nordic_menysider_cache");
            visMelding("Oppføringen ble slettet.", "success");
            await lastInnKataloger(adminFilmer, adminSerier);
        } catch (err) {
            console.error("Kunne ikke slette plattforminnhold:", err);
            visMelding("Feil ved sletting: " + err.message, "error");
        }
    }

    document.getElementById("tabOppsett")?.addEventListener("click", event => {
        const button = event.target.closest("[data-delete-kind]");
        if (!button || button.dataset.deleteKind === "galleri") return;
        slettKatalogoppforing(button.dataset.deleteKind, button.dataset.deleteId);
    });

    document.getElementById("tabGallerier")?.addEventListener("click", event => {
        const editButton = event.target.closest("[data-edit-gallery]");
        if (editButton) {
            window.redigerGalleri(editButton.dataset.editGallery);
            return;
        }
        const button = event.target.closest('[data-delete-kind="galleri"]');
        if (button) slettKatalogoppforing("galleri", button.dataset.deleteId);
    });

    window.redigerGalleri = async function(id) {
        try {
            const snapshot = await getDoc(doc(db, "gallerier", id));
            if (!snapshot.exists()) {
                visMelding("Galleriet finnes ikke lenger. Last listen på nytt.", "error");
                await lastInnKataloger(adminFilmer, adminSerier);
                return;
            }
            const galleri = snapshot.data();
            redigererGalleriId = id;
            gallerietsInnhold = Array.isArray(galleri.innhold)
                ? galleri.innhold.filter(item => item && ["filmer", "serier"].includes(item.type) && typeof item.id === "string")
                : [];
            document.getElementById("galleryTitle").value = galleri.tittel || "";
            document.getElementById("galleryType").value = galleri.type || "alle";
            document.getElementById("galleryLayout").value = galleri.visningsformat || "carousel";
            document.getElementById("galleryCardSize").value = galleri.kortstorrelse || "standard";
            document.getElementById("galleryPosterFormat").value = galleri.posterFormat || "auto";
            document.getElementById("galleryColumns").value = Number(galleri.kolonner) || 4;
            document.getElementById("galleryOrder").value = Number(galleri.rekkefolge) || 0;
            document.getElementById("galleryManageSelect").value = id;
            document.getElementById("galleryFormHeading").textContent = `Rediger galleri: ${galleri.tittel || id}`;
            document.getElementById("saveGalleryBtn").innerHTML = '<i class="fas fa-save"></i> Lagre galleri';
            document.getElementById("cancelGalleryEditBtn").classList.remove("hidden");
            oppdaterGalleriTittelVelger();
            tegnGalleriInnhold();
            document.getElementById("galleryTitle").scrollIntoView({ behavior: "smooth", block: "center" });
        } catch (err) {
            console.error("Kunne ikke åpne galleri for redigering:", err);
            visMelding("Feil ved åpning av galleri: " + err.message, "error");
        }
    };

    document.getElementById("galleryManageSelect")?.addEventListener("change", event => {
        const id = event.currentTarget.value;
        if (id) window.redigerGalleri(id);
    });

    document.getElementById("galleryType")?.addEventListener("change", oppdaterGalleriTittelVelger);
    document.getElementById("cancelGalleryEditBtn")?.addEventListener("click", () => {
        redigererGalleriId = null;
        gallerietsInnhold = [];
        document.getElementById("galleryManageSelect").value = "";
        document.getElementById("galleryTitle").value = "";
        document.getElementById("galleryType").value = "alle";
        document.getElementById("galleryLayout").value = "carousel";
        document.getElementById("galleryCardSize").value = "standard";
        document.getElementById("galleryPosterFormat").value = "auto";
        document.getElementById("galleryColumns").value = "4";
        document.getElementById("galleryOrder").value = "0";
        document.getElementById("galleryFormHeading").textContent = "Opprett galleri";
        document.getElementById("saveGalleryBtn").innerHTML = '<i class="fas fa-plus"></i> Opprett galleri';
        document.getElementById("cancelGalleryEditBtn").classList.add("hidden");
        oppdaterGalleriTittelVelger();
        tegnGalleriInnhold();
    });
    document.getElementById("addGalleryItemBtn")?.addEventListener("click", () => {
        const value = document.getElementById("galleryItemSelect")?.value || "";
        const separator = value.indexOf(":");
        if (separator < 1) {
            visMelding("Velg en film eller serie først.", "error");
            return;
        }
        const entry = { type: value.slice(0, separator), id: value.slice(separator + 1) };
        if (!["filmer", "serier"].includes(entry.type) || !entry.id) return;
        if (gallerietsInnhold.some(item => item.type === entry.type && item.id === entry.id)) {
            visMelding("Denne tittelen er allerede i galleriet.", "error");
            return;
        }
        gallerietsInnhold.push(entry);
        tegnGalleriInnhold();
    });
    document.getElementById("galleryItemsEditor")?.addEventListener("click", event => {
        const button = event.target.closest("[data-gallery-item-action]");
        if (!button) return;
        const index = Number(button.dataset.galleryItemIndex);
        const action = button.dataset.galleryItemAction;
        if (!Number.isInteger(index) || !gallerietsInnhold[index]) return;
        if (action === "remove") {
            gallerietsInnhold.splice(index, 1);
        } else if (action === "up" && index > 0) {
            [gallerietsInnhold[index - 1], gallerietsInnhold[index]] = [gallerietsInnhold[index], gallerietsInnhold[index - 1]];
        } else if (action === "down" && index < gallerietsInnhold.length - 1) {
            [gallerietsInnhold[index + 1], gallerietsInnhold[index]] = [gallerietsInnhold[index], gallerietsInnhold[index + 1]];
        }
        tegnGalleriInnhold();
    });

    window.opprettSjanger = async function() {
        const field = document.getElementById("genreName");
        const tittel = field?.value.trim() || "";
        const id = lagSlug(tittel);
        if (!tittel || !id) {
            visMelding("Skriv inn et gyldig sjangernavn.", "error");
            return;
        }
        try {
            const reference = doc(db, "sjangere", id);
            if ((await getDoc(reference)).exists()) {
                visMelding("Denne sjangeren finnes allerede.", "error");
                return;
            }
            await setDoc(reference, { tittel });
            field.value = "";
            visMelding(`Sjangeren «${tittel}» ble opprettet.`, "success");
            await lastInnKataloger();
        } catch (err) {
            console.error("Kunne ikke opprette sjanger:", err);
            visMelding("Feil ved oppretting av sjanger: " + err.message, "error");
        }
    };

    window.opprettGalleri = async function() {
        const tittel = document.getElementById("galleryTitle").value.trim();
        const type = document.getElementById("galleryType").value;
        const visningsformat = document.getElementById("galleryLayout").value;
        const kortstorrelse = document.getElementById("galleryCardSize").value;
        const posterFormat = document.getElementById("galleryPosterFormat").value;
        const kolonner = Number(document.getElementById("galleryColumns").value);
        const rekkefolge = Number(document.getElementById("galleryOrder").value);
        const id = redigererGalleriId || lagSlug(tittel);
        if (!tittel || !id
            || !["alle", "filmer", "serier"].includes(type)
            || !["carousel", "grid", "top10", "featured"].includes(visningsformat)
            || !["compact", "standard", "large"].includes(kortstorrelse)
            || !["auto", "vertical", "horizontal"].includes(posterFormat)
            || !Number.isInteger(kolonner) || kolonner < 1 || kolonner > 8
            || !Number.isInteger(rekkefolge) || rekkefolge < 0) {
            visMelding("Kontroller tittel, innholdstype, visningsformat, størrelse og rekkefølge.", "error");
            return;
        }
        if (gallerietsInnhold.length === 0) {
            visMelding("Legg til minst én film eller serie i galleriet.", "error");
            return;
        }
        if (type !== "alle" && gallerietsInnhold.some(item => item.type !== type)) {
            visMelding("Alle titlene må samsvare med valgt innholdstype.", "error");
            return;
        }
        try {
            const reference = doc(db, "gallerier", id);
            if (!redigererGalleriId && (await getDoc(reference)).exists()) {
                visMelding("Et galleri med dette navnet finnes allerede.", "error");
                return;
            }
            await setDoc(reference, {
                tittel,
                type,
                visningsformat,
                kortstorrelse,
                posterFormat,
                kolonner,
                innhold: gallerietsInnhold,
                rekkefolge,
                aktiv: true
            }, { merge: true });
            localStorage.removeItem("watch_nordic_gallerier_cache");
            const varRedigering = Boolean(redigererGalleriId);
            redigererGalleriId = null;
            gallerietsInnhold = [];
            document.getElementById("galleryManageSelect").value = "";
            document.getElementById("galleryTitle").value = "";
            document.getElementById("galleryType").value = "alle";
            document.getElementById("galleryLayout").value = "carousel";
            document.getElementById("galleryCardSize").value = "standard";
            document.getElementById("galleryPosterFormat").value = "auto";
            document.getElementById("galleryColumns").value = "4";
            document.getElementById("galleryOrder").value = "0";
            document.getElementById("galleryFormHeading").textContent = "Opprett galleri";
            document.getElementById("saveGalleryBtn").innerHTML = '<i class="fas fa-plus"></i> Opprett galleri';
            document.getElementById("cancelGalleryEditBtn").classList.add("hidden");
            oppdaterGalleriTittelVelger();
            tegnGalleriInnhold();
            visMelding(`Galleriet «${tittel}» ble ${varRedigering ? "oppdatert" : "opprettet"}.`, "success");
            await lastInnKataloger(adminFilmer, adminSerier);
        } catch (err) {
            console.error("Kunne ikke lagre galleri:", err);
            visMelding("Feil ved lagring av galleri: " + err.message, "error");
        }
    };

    window.opprettMenyside = async function() {
        const tittel = document.getElementById("menuPageTitle").value.trim();
        const galleriId = document.getElementById("menuPageGallery").value;
        const id = lagSlug(tittel);
        if (!tittel || !id || !galleriId) {
            visMelding("Skriv inn et navn og velg et galleri for menysiden.", "error");
            return;
        }
        try {
            const reference = doc(db, "menysider", id);
            if ((await getDoc(reference)).exists()) {
                visMelding("En menyside med dette navnet finnes allerede.", "error");
                return;
            }
            if (!(await getDoc(doc(db, "gallerier", galleriId))).exists()) {
                visMelding("Det valgte galleriet finnes ikke lenger. Last listen på nytt.", "error");
                await lastInnKataloger();
                return;
            }
            await setDoc(reference, { tittel, galleriId, aktiv: true });
            localStorage.removeItem("watch_nordic_menysider_cache");
            document.getElementById("menuPageTitle").value = "";
            visMelding(`Menysiden «${tittel}» ble opprettet.`, "success");
            await lastInnKataloger();
        } catch (err) {
            console.error("Kunne ikke opprette menyside:", err);
            visMelding("Feil ved oppretting av menyside: " + err.message, "error");
        }
    };

    window.leggTilSesong = function(dataSesong = null) {
        const container = document.getElementById("sesongContainer");
        const sesongNr = container.children.length + 1;
        
        const div = document.createElement("div");
        div.className = "sesong-item";
        div.style.cssText = "background: #050F11; padding: 15px; border-radius: 6px; margin-bottom: 10px; border: 1px solid var(--border-color);";
        div.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>Sesong ${sesongNr}</strong>
                <button type="button" onclick="this.parentElement.parentElement.remove()" style="background:#FF5252; color:#fff; padding:4px 8px; font-size:11px;">Fjern sesong</button>
            </div>
            <input type="text" class="sesong-beskrivelse" placeholder="Beskrivelse for sesongen..." value="${escapeHtml(dataSesong ? dataSesong.beskrivelse : '')}" style="margin-top:10px;">
            <div class="episoder-container" style="margin-top:10px;"></div>
            <button type="button" onclick="leggTilEpisodTilSesong(this)" style="background:#0D2328; color:var(--text-main); border:1px solid var(--border-color); font-size:12px; margin-top:5px;"><i class="fas fa-plus"></i> Legg til episode</button>
        `;
        container.appendChild(div);

        if (dataSesong && dataSesong.episoder) {
            const epiContainer = div.querySelector(".episoder-container");
            Object.values(dataSesong.episoder).forEach(epi => {
                leggTilEpisodTilSesong(epiContainer, epi);
            });
        }
    }

    window.leggTilEpisodTilSesong = function(target, epiData = null) {
        let epiContainer = (target.nodeName === 'BUTTON') ? target.previousElementSibling : target;
        const epiNr = epiContainer.children.length + 1;

        let formattedDate = "";
        if (epiData && epiData.publishDate) {
            formattedDate = epiData.publishDate.slice(0, 16);
        }

        const div = document.createElement("div");
        div.className = "episode-item";
        div.style.cssText = "background: #0D2328; padding: 15px; border-radius: 6px; margin-top: 10px; border: 1px solid var(--border-color);";
        div.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <strong style="font-size:13px; color:var(--primary);">Episode ${epiNr}</strong>
                <button type="button" onclick="this.parentElement.parentElement.remove()" style="background:#FF5252; color:#fff; padding:3px 6px; font-size:10px;">Fjern episode</button>
            </div>
            <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 10px;">
                <input type="text" class="epi-tittel" placeholder="Episode tittel..." value="${escapeHtml(epiData ? epiData.tittel : '')}" style="margin:0 0 10px 0;">
                <input type="text" class="epi-varighet" placeholder="Varighet..." value="${escapeHtml(epiData ? epiData.varighet : '')}" style="margin:0 0 10px 0;">
            </div>
            <textarea class="epi-beskrivelse" placeholder="Episodebeskrivelse..." style="margin:0 0 10px 0; height:60px;">${escapeHtml(epiData ? epiData.beskrivelse : '')}</textarea>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <input type="text" class="epi-video" placeholder="Video URL (.mp4)" value="${escapeHtml(epiData ? epiData.videoUrl : '')}" style="margin:0 0 10px 0;">
                <input type="text" class="epi-thumb" placeholder="Thumbnail URL" value="${escapeHtml(epiData ? epiData.thumbnail : '')}" style="margin:0 0 10px 0;">
            </div>
            <div>
                <label style="font-size:11px; margin-top:0;">Publiseringsdato:</label>
                <input type="datetime-local" class="epi-pubdate" value="${formattedDate}" style="margin:2px 0 0 0;">
            </div>
        `;
        epiContainer.appendChild(div);
    }

    function forberedSkjemaDatoer() {
        const now = new Date();
        const future = new Date();
        future.setFullYear(now.getFullYear() + 2);
        if(!document.getElementById("inpPublishDate").value) {
            document.getElementById("inpPublishDate").value = now.toISOString().slice(0, 16);
            document.getElementById("inpExpireDate").value = future.toISOString().slice(0, 16);
        }
    }

    window.nullstillSkjema = function() {
        document.getElementById("skjemaTittelHeading").textContent = "Legg til ny tittel";
        document.getElementById("skjemaUnderTekst").textContent = "Fyll ut skjemaet. Nye titler lagres som upubliserte og publiseres fra innholdslisten.";
        
        const inpId = document.getElementById("inpId");
        inpId.removeAttribute("data-redigerer");
        inpId.removeAttribute("readonly");
        inpId.style.background = "#050F11";
        inpId.style.color = "#ffffff";

        const inputs = document.querySelectorAll("#tabLeggTil input, #tabLeggTil textarea, #tabLeggTil select");
        inputs.forEach(input => {
            if(input.id !== 'inpType') input.value = "";
        });
        document.getElementById("inpVisIBanner").checked = false;
        document.getElementById("inpBlenderFilm").checked = false;
        document.getElementById("inpLisens").readOnly = false;
        document.getElementById("sesongContainer").innerHTML = "";
        forberedSkjemaDatoer();
        byttInnholdsType();
    }

    window.lastInnAltData = async function(tvingOppdatering = false) {
        const filmBody = document.getElementById("filmTableBody");
        const serieBody = document.getElementById("serieTableBody");

        let filmerData = [];
        let serierData = [];
        let brukereData = [];
        let brukCache = false;

        const cachedData = sessionStorage.getItem("adminCache");
        const cacheTid = sessionStorage.getItem("adminCacheTid");
        const erCacheGyldig = cacheTid && (new Date().getTime() - cacheTid < 15 * 60 * 1000);

        if (!tvingOppdatering && erCacheGyldig && cachedData) {
            try {
                const parsed = JSON.parse(cachedData);
                if (!parsed || !Array.isArray(parsed.filmer) || !Array.isArray(parsed.serier) || !Array.isArray(parsed.brukere)) {
                    throw new Error("Admin-bufferen har ugyldig format.");
                }
                filmerData = parsed.filmer;
                serierData = parsed.serier;
                brukereData = parsed.brukere;
                brukCache = true;
            } catch (err) {
                console.warn("Admin-bufferen kunne ikke brukes; henter ferske data:", err);
                sessionStorage.removeItem("adminCache");
                sessionStorage.removeItem("adminCacheTid");
            }
        }

        if (!brukCache) {
            const [filmSnap, serieSnap, brukereSnap] = await Promise.all([
                getDocs(collection(db, "filmer")),
                getDocs(collection(db, "serier")),
                getDocs(collection(db, "users"))
            ]);

            filmSnap.forEach(d => filmerData.push({ id: d.id, ...d.data() }));
            serieSnap.forEach(d => serierData.push({ id: d.id, ...d.data() }));
            brukereSnap.forEach(d => brukereData.push(d.data()));

            sessionStorage.setItem("adminCache", JSON.stringify({ filmer: filmerData, serier: serierData, brukere: brukereData }));
            sessionStorage.setItem("adminCacheTid", new Date().getTime());
        }

        if (filmBody) filmBody.innerHTML = "";
        if (serieBody) serieBody.innerHTML = "";
        adminFilmer = filmerData;
        adminSerier = serierData;
        filmerData.forEach(item => leggTilTabellRad("filmer", item.id, item));
        serierData.forEach(item => leggTilTabellRad("serier", item.id, item));

        document.getElementById("statTotaltInnhold").textContent = filmerData.length + serierData.length;
        document.getElementById("statAbonnenter").textContent = brukereData.length;
        await lastInnKataloger(filmerData, serierData);

        let aktiveSiste24t = 0;
        const nå = Date.now();
        const enDognSiden = nå - (24 * 60 * 60 * 1000);
        const enUkeSiden = nå - (7 * 24 * 60 * 60 * 1000);
        const dagerNavn = ["Søn", "Man", "Tir", "Ons", "Tor", "Fre", "Lør"];
        const dagerTeller = { "Man": 0, "Tir": 0, "Ons": 0, "Tor": 0, "Fre": 0, "Lør": 0, "Søn": 0 };

        brukereData.forEach((data) => {
            const aktivTidStr = data.sistAktiv || data.sistInnlogget;
            if (aktivTidStr) {
                const aktivDato = new Date(aktivTidStr);
                const tidMs = aktivDato.getTime();
                if (!Number.isFinite(tidMs)) return;
                if (tidMs > enDognSiden && tidMs <= nå) aktiveSiste24t++;
                if (tidMs < enUkeSiden || tidMs > nå) return;
                const dagTekst = dagerNavn[aktivDato.getDay()];
                if (dagerTeller[dagTekst] !== undefined) dagerTeller[dagTekst]++;
            }
        });

        document.getElementById("statInnlogget").textContent = aktiveSiste24t;
        oppdaterSoyleDiagram(dagerTeller);
        await lastInnProfilvalg();
    }

    function oppdaterSoyleDiagram(dagerTeller) {
        const chartContainer = document.getElementById("chartBarsContainer");
        if (!chartContainer) return;
        chartContainer.innerHTML = "";
        const ukesRekkefolge = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"];
        const verdier = Object.values(dagerTeller);
        const maksVerdi = Math.max(...verdier, 1);

        ukesRekkefolge.forEach(dag => {
            const antall = dagerTeller[dag] || 0;
            const prosent = Math.round((antall / maksVerdi) * 100);
            const tilpassetProsent = antall > 0 ? Math.max(prosent, 12) : 5;

            const wrap = document.createElement("div");
            wrap.className = "chart-bar-wrap";
            wrap.innerHTML = `
                <div style="font-size: 10px; color: var(--text-muted); margin-bottom: 4px;">${antall}</div>
                <div class="chart-bar" style="height: ${tilpassetProsent}%;"></div>
                <span class="chart-label">${escapeHtml(dag)}</span>
            `;
            chartContainer.appendChild(wrap);
        });
    }

    function leggTilTabellRad(samling, id, data) {
        const tr = document.createElement("tr");
        tr.className = "clickable-row";
        tr.id = `rad-${samling}-${id}`;
        tr.dataset.contentId = id;
        tr.dataset.contentCollection = samling;
        const tittel = data.tittel || id;
        
        if (samling === "filmer") {
            const sjangerInfo = (Array.isArray(data.metadata) && data.metadata[2]) ? data.metadata[2] : "-";
            tr.innerHTML = `
                <td>${escapeHtml(id)}</td>
                <td><strong>${escapeHtml(tittel)}</strong></td>
                <td>${escapeHtml(sjangerInfo)}</td>
                <td class="content-setting-cell">${lagInnholdsbryter("publisert", innholdErPublisert(data), tittel)}</td>
                <td class="content-setting-cell">${lagInnholdsbryter("visIBanner", innholdHarBanner(data), tittel)}</td>
                <td>
                    <button class="btn-slett" data-samling="${samling}" data-id="${id}" style="background:#FF5252; color:#fff; padding:6px 12px; font-size:13px;" onclick="event.stopPropagation();"><i class="fas fa-trash"></i> Slett</button>
                </td>
            `;
            document.getElementById("filmTableBody")?.appendChild(tr);
        } else {
            const antSesonger = data.sesonger ? Object.keys(data.sesonger).length : 0;
            tr.innerHTML = `
                <td>${escapeHtml(id)}</td>
                <td><strong>${escapeHtml(tittel)}</strong></td>
                <td>${antSesonger} sesong(er)</td>
                <td class="content-setting-cell">${lagInnholdsbryter("publisert", innholdErPublisert(data), tittel)}</td>
                <td class="content-setting-cell">${lagInnholdsbryter("visIBanner", innholdHarBanner(data), tittel)}</td>
                <td>
                    <button class="btn-slett" data-samling="${samling}" data-id="${id}" style="background:#FF5252; color:#fff; padding:6px 12px; font-size:13px;" onclick="event.stopPropagation();"><i class="fas fa-trash"></i> Slett</button>
                </td>
            `;
            document.getElementById("serieTableBody")?.appendChild(tr);
        }

        tr.addEventListener("click", event => {
            if (event.target.closest(".admin-switch")) return;
            const latestData = samling === "filmer"
                ? adminFilmer.find(film => film.id === id) || data
                : adminSerier.find(serie => serie.id === id) || data;
            window.apneRedigering(samling, id, latestData);
        });

        tr.querySelector(".btn-slett").addEventListener("click", async function() {
            if(confirm(`Er du sikker på at du vil slette "${tittel}"?`)) {
                try {
                    await deleteDoc(doc(db, samling, id));
                    tr.remove();
                    if (samling === "filmer") adminFilmer = adminFilmer.filter(item => item.id !== id);
                    else adminSerier = adminSerier.filter(item => item.id !== id);
                    sessionStorage.removeItem("adminCache");
                    sessionStorage.removeItem("adminCacheTid");

                    await lastInnKataloger(adminFilmer, adminSerier);
                    visMelding("Tittelen ble slettet.", "success");
                } catch(err) {
                    visMelding("Feil ved sletting: " + err.message, "error");
                }
            }
        });
    }

    window.apneRedigering = function(samling, id, data) {
        byttTab('leggTil');
        document.getElementById("skjemaTittelHeading").textContent = `Redigerer: ${data.tittel || id}`;
        document.getElementById("skjemaUnderTekst").textContent = `Endre oppsettet for denne tittelen nedenfor. ID kan ikke endres.`;
        
        const inpId = document.getElementById("inpId");
        inpId.value = id;
        inpId.setAttribute("data-redigerer", "true");
        inpId.setAttribute("readonly", "true");
        inpId.style.background = "#050F11";
        inpId.style.color = "#777";

        document.getElementById("inpType").value = samling;
        byttInnholdsType();

        document.getElementById("inpTittel").value = data.tittel || "";
        document.getElementById("inpRating").value = data.rating || "";
        document.getElementById("inpBeskrivelse").value = data.beskrivelse || "";
        document.getElementById("inpVisIBanner").checked = innholdHarBanner(data);
        document.getElementById("inpRegissor").value = data.regissor || "";
        document.getElementById("inpSkuespillere").value = data.skuespillere || "";
        document.getElementById("inpMedvirkende").value = JSON.stringify(data.medvirkende || []);
        document.getElementById("inpStudio").value = Array.isArray(data.studio) ? data.studio.join(", ") : (data.studio || "");
        document.getElementById("inpOpphavsregion").value = Array.isArray(data.opphavsregion) ? data.opphavsregion.join(", ") : (data.opphavsregion || "");
        document.getElementById("inpSprak").value = Array.isArray(data.sprak) ? data.sprak.join(", ") : (data.sprak || "");
        document.getElementById("inpLisens").value = data.lisens || "";
        const erBlenderFilm = samling === "filmer" && (
            String(data.kilde || "").includes("blender.org") ||
            String(data.lisens || "").toLowerCase().includes("blender")
        );
        document.getElementById("inpBlenderFilm").checked = erBlenderFilm;
        oppdaterBlenderLisens();

        document.getElementById("metaAar").value = data.utgivelsesaar || "";
        document.getElementById("metaAldersgrense").value = data.aldersgrense || "";
        document.getElementById("metaVarighet").value = data.lengde || "";
        if (data.metadata && Array.isArray(data.metadata)) {
            document.getElementById("metaAar").value = data.utgivelsesaar || data.metadata[0] || "";
            document.getElementById("metaAldersgrense").value = data.aldersgrense || data.metadata[1] || "";
            document.getElementById("metaSjanger").value = data.metadata[2] || "";
            document.getElementById("metaVarighet").value = data.lengde || data.metadata[3] || "";
        }

        document.getElementById("inpBakgrunn").value = data.bakgrunn || "";
        document.getElementById("inpBakgrunnMobil").value = data.bakgrunnMobil || "";
        document.getElementById("inpBanner").value = data.banner || "";
        document.getElementById("inpBannerMobil").value = data.bannerMobil || "";
        document.getElementById("inpPoster").value = data.poster || "";
        document.getElementById("inpPosterVertikal").value = data.posterVertikal || "";
        document.getElementById("inpLogo").value = data.logo || "";
        document.getElementById("inpTrailer").value = data.trailer || "";

        if (data.publishDate) {
            document.getElementById("inpPublishDate").value = new Date(data.publishDate).toISOString().slice(0, 16);
        }
        if (data.expireDate) {
            document.getElementById("inpExpireDate").value = new Date(data.expireDate).toISOString().slice(0, 16);
        }

        if (samling === "filmer") {
            document.getElementById("inpVideoUrl").value = data.videoUrl || "";
            document.getElementById("inpSubtitleUrl").value = data.subtitleUrl || "";
        } else if (samling === "serier" && data.sesonger) {
            document.getElementById("sesongContainer").innerHTML = "";
            Object.values(data.sesonger).forEach(ses => {
                leggTilSesong(ses);
            });
        }
    }

    window.lagreInnhold = async function() {
        const id = document.getElementById("inpId").value.trim();
        const samling = document.getElementById("inpType").value;
        const tittel = document.getElementById("inpTittel").value.trim();

        if (!id || !tittel) {
            visMelding("Tittel må fylles ut!", "error");
            return;
        }

        const metadataArray = [
            document.getElementById("metaAar").value.trim(),
            document.getElementById("metaAldersgrense").value.trim(),
            document.getElementById("metaSjanger").value.trim(),
            document.getElementById("metaVarighet").value.trim()
        ].filter(Boolean);

        const pubDateVal = document.getElementById("inpPublishDate").value;
        const expDateVal = document.getElementById("inpExpireDate").value;
        let medvirkende;
        try {
            medvirkende = JSON.parse(document.getElementById("inpMedvirkende").value || "[]");
            if (!Array.isArray(medvirkende)) throw new Error("Ugyldig medvirkende-data.");
        } catch {
            visMelding("Kunne ikke lagre TMDB-medvirkende. Hent metadata på nytt.", "error");
            return;
        }

        let obj = {
            tittel: tittel,
            rating: document.getElementById("inpRating").value.trim(),
            bakgrunn: document.getElementById("inpBakgrunn").value.trim(),
            bakgrunnMobil: document.getElementById("inpBakgrunnMobil").value.trim(),
            banner: document.getElementById("inpBanner").value.trim(),
            bannerMobil: document.getElementById("inpBannerMobil").value.trim(),
            logo: document.getElementById("inpLogo").value.trim(),
            trailer: document.getElementById("inpTrailer").value.trim(),
            visIBanner: document.getElementById("inpVisIBanner").checked,
            poster: document.getElementById("inpPoster").value.trim(),
            posterVertikal: document.getElementById("inpPosterVertikal").value.trim(),
            beskrivelse: document.getElementById("inpBeskrivelse").value.trim(),
            metadata: metadataArray,
            utgivelsesaar: document.getElementById("metaAar").value.trim(),
            aldersgrense: document.getElementById("metaAldersgrense").value.trim(),
            lengde: document.getElementById("metaVarighet").value.trim(),
            skuespillere: document.getElementById("inpSkuespillere").value.trim(),
            regissor: document.getElementById("inpRegissor").value.trim(),
            medvirkende,
            studio: document.getElementById("inpStudio").value.trim(),
            opphavsregion: document.getElementById("inpOpphavsregion").value.trim(),
            sprak: document.getElementById("inpSprak").value.trim(),
            lisens: document.getElementById("inpLisens").value.trim(),
            audioLanguages: [{ code: "en", label: "Engelsk" }],
            subtitleLanguages: [{ code: "no", label: "Norsk" }],
            publishDate: pubDateVal ? new Date(pubDateVal).toISOString() : new Date().toISOString(),
            expireDate: expDateVal ? new Date(expDateVal).toISOString() : null
        };

        const eksisterendeInnhold = (samling === "filmer" ? adminFilmer : adminSerier).find(item => item.id === id);
        obj.publisert = document.getElementById("inpId").hasAttribute("data-redigerer")
            ? (eksisterendeInnhold ? innholdErPublisert(eksisterendeInnhold) : true)
            : false;
        if (samling === "filmer" && document.getElementById("inpBlenderFilm").checked) {
            obj.kilde = "https://studio.blender.org/";
        } else if (eksisterendeInnhold?.kilde) {
            obj.kilde = eksisterendeInnhold.kilde;
        }
        if (obj.visIBanner && !obj.banner && !obj.bannerMobil) {
            visMelding("Legg til et bannerbilde før du slår på hovedbanneret.", "error");
            return;
        }

        if (samling === "filmer") {
            obj.videoUrl = document.getElementById("inpVideoUrl").value.trim();
            obj.subtitleUrl = document.getElementById("inpSubtitleUrl").value.trim();
            obj.watchUrl = `film-mal.html?id=${id}`;
            obj.tilbakeUrl = `film.html?navn=${id}`;
        } else {
            obj.tilbakeUrl = `serie.html?navn=${id}`;
            obj.sesonger = {};
            const sesongDivs = document.querySelectorAll("#sesongContainer .sesong-item");
            sesongDivs.forEach((sesDiv, sIndex) => {
                const sNummer = sIndex + 1;
                const sBesk = sesDiv.querySelector(".sesong-beskrivelse").value;
                const episoder = {};

                sesDiv.querySelectorAll(".episode-item").forEach((epiDiv, eIndex) => {
                    const eNummer = eIndex + 1;
                    const epiPubDate = epiDiv.querySelector(".epi-pubdate").value;
                    episoder[eNummer] = {
                        episodeNummer: eNummer,
                        tittel: epiDiv.querySelector(".epi-tittel").value.trim(),
                        beskrivelse: epiDiv.querySelector(".epi-beskrivelse").value.trim(),
                        varighet: epiDiv.querySelector(".epi-varighet").value.trim(),
                        thumbnail: epiDiv.querySelector(".epi-thumb").value.trim(),
                        publishDate: epiPubDate ? new Date(epiPubDate).toISOString().slice(0, 19) : "",
                        videoUrl: epiDiv.querySelector(".epi-video").value.trim()
                    };
                });

                obj.sesonger[sNummer] = {
                    sesongNummer: sNummer,
                    beskrivelse: sBesk,
                    episoder: episoder
                };
            });
        }

        try {
            // MERGE: true forhindrer utilsiktet sletting av uoppgitte felter i Firestore
            await setDoc(doc(db, samling, id), obj, { merge: true });
            
            sessionStorage.removeItem("adminCache");
            visMelding(`"${tittel}" ble oppdatert og lagret!`, "success");
            
            lastInnAltData(true);
            byttTab(samling);
            nullstillSkjema();
        } catch (err) {
            visMelding("Feil ved lagring: " + err.message, "error");
        }
    }

    window.filterTabell = function(type) {
        const query = document.getElementById(type === 'filmer' ? 'sokFilmer' : 'sokSerier').value.toLowerCase();
        const rows = document.querySelectorAll(type === 'filmer' ? '#filmTableBody tr' : '#serieTableBody tr');
        rows.forEach(row => {
            row.style.display = row.innerText.toLowerCase().includes(query) ? "" : "none";
        });
    }

    async function fetchTmdb(path, apiKey, params, signal) {
        const url = new URL(`https://api.themoviedb.org/3${path}`);
        url.search = new URLSearchParams({ ...params, api_key: apiKey }).toString();

        const response = await fetch(url, { signal });
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.status_message || `TMDB returnerte HTTP ${response.status}.`);
        }
        return data;
    }

    function setTmdbStatus(message, isError = false) {
        const status = document.getElementById("tmdbSearchStatus");
        if (!status) return;
        status.textContent = message;
        status.classList.toggle("error", isError);
    }

    function renderTmdbResults(results, selectedType, apiKey) {
        const container = document.getElementById("tmdbSearchResults");
        if (!container) return;
        container.replaceChildren();

        const matches = results.filter(result =>
            result.media_type === "movie" ||
            result.media_type === "tv" ||
            selectedType === "movie" ||
            selectedType === "tv"
        );

        if (matches.length === 0) {
            setTmdbStatus("Ingen filmer eller serier ble funnet.");
            return;
        }

        matches.slice(0, 20).forEach(result => {
            const mediaType = result.media_type || selectedType;
            const title = result.title || result.name || "Uten tittel";
            const year = (result.release_date || result.first_air_date || "").slice(0, 4);
            const button = document.createElement("button");
            button.type = "button";
            button.className = "tmdb-result";

            if (result.poster_path) {
                const poster = document.createElement("img");
                poster.src = `https://image.tmdb.org/t/p/w185${result.poster_path}`;
                poster.alt = "";
                poster.loading = "lazy";
                button.appendChild(poster);
            }

            const details = document.createElement("span");
            const name = document.createElement("strong");
            name.textContent = title;
            const meta = document.createElement("small");
            meta.textContent = `${mediaType === "tv" ? "Serie" : "Film"}${year ? ` · ${year}` : ""}`;
            details.append(name, meta);
            button.appendChild(details);

            button.addEventListener("click", () => loadTmdbDetails(result, mediaType, apiKey));
            container.appendChild(button);
        });

        setTmdbStatus(`Fant ${matches.length} treff. Velg en tittel for å fylle ut skjemaet.`);
    }

    async function searchTmdb() {
        const apiKey = document.getElementById("tmdbApiKey")?.value.trim();
        const searchTerm = document.getElementById("tmdbQuery")?.value.trim();
        const selectedType = document.getElementById("tmdbMediaType")?.value || "multi";
        const searchButton = document.getElementById("tmdbSearchButton");
        const resultsContainer = document.getElementById("tmdbSearchResults");

        if (!apiKey || !searchTerm) {
            setTmdbStatus("Skriv inn både API-nøkkel og søketekst.", true);
            return;
        }

        tmdbSearchController?.abort();
        const controller = new AbortController();
        tmdbSearchController = controller;
        if (searchButton) searchButton.disabled = true;
        resultsContainer?.replaceChildren();
        setTmdbStatus("Søker i TMDB …");

        try {
            const endpoint = selectedType === "multi" ? "/search/multi" : `/search/${selectedType}`;
            const data = await fetchTmdb(endpoint, apiKey, {
                query: searchTerm,
                language: "nb-NO",
                include_adult: "false"
            }, controller.signal);
            if (tmdbSearchController !== controller) return;
            renderTmdbResults(data.results || [], selectedType, apiKey);
        } catch (error) {
            if (error.name === "AbortError") return;
            console.error("TMDB-søk feilet:", error);
            setTmdbStatus(`Kunne ikke søke i TMDB: ${error.message}`, true);
        } finally {
            if (tmdbSearchController === controller) {
                tmdbSearchController = null;
                if (searchButton) searchButton.disabled = false;
            }
        }
    }

    async function loadTmdbDetails(result, mediaType, apiKey) {
        tmdbSearchController?.abort();
        const controller = new AbortController();
        tmdbSearchController = controller;
        setTmdbStatus("Henter metadata fra TMDB …");

        try {
            const details = await fetchTmdb(`/${mediaType}/${result.id}`, apiKey, {
                language: "nb-NO",
                append_to_response: "credits,videos,release_dates,content_ratings"
            }, controller.signal);
            if (tmdbSearchController !== controller) return;
            populateContentForm(details, mediaType);
            setTmdbStatus(`Metadata for «${details.title || details.name}» er lagt inn i skjemaet.`);
        } catch (error) {
            if (error.name === "AbortError") return;
            console.error("Kunne ikke hente TMDB-detaljer:", error);
            setTmdbStatus(`Kunne ikke hente tittelens metadata: ${error.message}`, true);
        } finally {
            if (tmdbSearchController === controller) tmdbSearchController = null;
        }
    }

    function populateContentForm(details, mediaType) {
        const idInput = document.getElementById("inpId");
        if (idInput?.hasAttribute("data-redigerer")) window.nullstillSkjema();
        window.byttTab("leggTil");

        document.getElementById("inpType").value = mediaType === "tv" ? "serier" : "filmer";
        window.byttInnholdsType();
        document.getElementById("inpTittel").value = details.title || details.name || "";
        document.getElementById("inpRating").value = details.vote_average ? details.vote_average.toFixed(1) : "";
        document.getElementById("inpBeskrivelse").value = details.overview || "";
        window.genererIDogAutomater();

        const releaseDate = details.release_date || details.first_air_date || "";
        document.getElementById("metaAar").value = releaseDate.slice(0, 4);
        document.getElementById("inpStudio").value = (details.production_companies || [])
            .map(company => company.name)
            .filter(Boolean)
            .join(", ");
        document.getElementById("inpOpphavsregion").value = (details.production_countries || [])
            .map(country => country.name)
            .filter(Boolean)
            .join(", ") || (details.origin_country || []).join(", ");
        document.getElementById("inpSprak").value = (details.spoken_languages || [])
            .map(language => language.name)
            .filter(Boolean)
            .join(", ");
        document.getElementById("metaAldersgrense").value = mediaType === "tv"
            ? details.content_ratings?.results?.find(item => item.iso_3166_1 === "NO")?.rating || ""
            : details.release_dates?.results?.find(item => item.iso_3166_1 === "NO")
                ?.release_dates?.find(item => item.certification)?.certification || "";
        document.getElementById("metaSjanger").value = details.genres?.[0]?.name || "";

        const runtime = details.runtime || details.episode_run_time?.[0];
        document.getElementById("metaVarighet").value = runtime
            ? (runtime < 60 ? `${runtime} min` : `${Math.floor(runtime / 60)} t ${runtime % 60} min`)
            : "";

        const crew = details.credits?.crew || [];
        const creators = mediaType === "tv"
            ? (details.created_by || []).map(person => person.name)
            : crew.filter(person => person.job === "Director").map(person => person.name);
        document.getElementById("inpRegissor").value = creators.join(", ");
        const cast = (details.credits?.cast || []).slice(0, 8);
        document.getElementById("inpSkuespillere").value = cast
            .map(person => person.name)
            .join(", ");
        const creatorPeople = mediaType === "tv"
            ? (details.created_by || [])
            : crew.filter(person => person.job === "Director");
        document.getElementById("inpMedvirkende").value = JSON.stringify([
            ...cast.map(person => ({
                name: person.name,
                role: "Skuespiller",
                profile_path: person.profile_path || ""
            })),
            ...creatorPeople.map(person => ({
                name: person.name,
                role: mediaType === "tv" ? "Skaper" : "Regissør",
                profile_path: person.profile_path || ""
            }))
        ]);

        const poster = details.poster_path ? `https://image.tmdb.org/t/p/original${details.poster_path}` : "";
        const backdrop = details.backdrop_path ? `https://image.tmdb.org/t/p/original${details.backdrop_path}` : "";
        document.getElementById("inpPoster").value = poster;
        document.getElementById("inpPosterVertikal").value = poster;
        document.getElementById("inpBakgrunn").value = backdrop;
        document.getElementById("inpBakgrunnMobil").value = backdrop;
        document.getElementById("inpBanner").value = backdrop;
        document.getElementById("inpBannerMobil").value = backdrop;

        const trailer = details.videos?.results?.find(video =>
            video.site === "YouTube" && video.type === "Trailer"
        );
        document.getElementById("inpTrailer").value = trailer
            ? `https://www.youtube.com/watch?v=${trailer.key}`
            : "";
    }

    document.getElementById("tmdbSearchForm")?.addEventListener("submit", event => {
        event.preventDefault();
        searchTmdb();
    });

    async function fetchInternetArchive(url, signal) {
        const response = await fetch(url, { signal });
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || `Internet Archive returnerte HTTP ${response.status}.`);
        }
        return data;
    }

    function setArchiveStatus(message, isError = false) {
        const status = document.getElementById("archiveSearchStatus");
        if (!status) return;
        status.textContent = message;
        status.classList.toggle("error", isError);
    }

    function renderArchiveResults(results) {
        const container = document.getElementById("archiveSearchResults");
        if (!container) return;
        container.replaceChildren();

        if (results.length === 0) {
            setArchiveStatus("Ingen filmer ble funnet.");
            return;
        }

        results.forEach(result => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "tmdb-result";

            const details = document.createElement("span");
            const name = document.createElement("strong");
            name.textContent = result.title || result.identifier;
            const meta = document.createElement("small");
            meta.textContent = `Film${result.year ? ` · ${result.year}` : ""}`;
            details.append(name, meta);
            button.appendChild(details);

            button.addEventListener("click", () => loadArchiveMovie(result, button));
            container.appendChild(button);
        });

        setArchiveStatus(`Fant ${results.length} filmer. Velg en tittel for å finne MP4-lenken.`);
    }

    async function searchInternetArchive() {
        const searchTerm = document.getElementById("archiveQuery")?.value.trim();
        const searchButton = document.getElementById("archiveSearchButton");
        const resultsContainer = document.getElementById("archiveSearchResults");
        if (!searchTerm) {
            setArchiveStatus("Skriv inn en filmtittel.", true);
            return;
        }

        archiveSearchController?.abort();
        if (archiveSelectedButton) archiveSelectedButton.disabled = false;
        archiveSelectedButton = null;
        const controller = new AbortController();
        archiveSearchController = controller;
        if (searchButton) searchButton.disabled = true;
        resultsContainer?.replaceChildren();
        setArchiveStatus("Søker etter filmer i Internet Archive …");

        try {
            const query = `mediatype:movies AND title:"${searchTerm.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
            const url = new URL("https://archive.org/advancedsearch.php");
            url.searchParams.set("q", query);
            ["identifier", "title", "year"].forEach(field => url.searchParams.append("fl[]", field));
            url.searchParams.set("rows", "20");
            url.searchParams.set("page", "1");
            url.searchParams.set("output", "json");

            const data = await fetchInternetArchive(url, controller.signal);
            if (archiveSearchController !== controller) return;
            renderArchiveResults(data.response?.docs || []);
        } catch (error) {
            if (error.name === "AbortError") return;
            console.error("Internet Archive-søk feilet:", error);
            setArchiveStatus(`Kunne ikke søke i Internet Archive: ${error.message}`, true);
        } finally {
            if (archiveSearchController === controller) {
                archiveSearchController = null;
                if (searchButton) searchButton.disabled = false;
            }
        }
    }

    async function loadArchiveMovie(result, selectedButton) {
        archiveSearchController?.abort();
        if (archiveSelectedButton) archiveSelectedButton.disabled = false;
        archiveSelectedButton = selectedButton;
        const controller = new AbortController();
        archiveSearchController = controller;
        selectedButton.disabled = true;
        setArchiveStatus(`Henter MP4-fil for «${result.title || result.identifier}» …`);

        try {
            const data = await fetchInternetArchive(
                `https://archive.org/metadata/${encodeURIComponent(result.identifier)}`,
                controller.signal
            );
            if (archiveSearchController !== controller) return;

            const mp4Files = (data.files || []).filter(file =>
                typeof file.name === "string" &&
                /\.mp4$/i.test(file.name) &&
                file.private !== true &&
                file.private !== "true"
            );
            mp4Files.sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0));
            const mp4File = mp4Files[0];
            if (!mp4File) {
                setArchiveStatus("Denne filmen har ingen tilgjengelig MP4-fil i Internet Archive.", true);
                return;
            }

            const encodedFilePath = mp4File.name.split("/").map(encodeURIComponent).join("/");
            const idInput = document.getElementById("inpId");
            const typeInput = document.getElementById("inpType");
            if (idInput?.hasAttribute("data-redigerer") && typeInput.value !== "filmer") {
                setArchiveStatus("Internet Archive-lenker kan bare legges til når du redigerer en film.", true);
                return;
            }
            if (!idInput?.hasAttribute("data-redigerer")) {
                typeInput.value = "filmer";
            }
            window.byttInnholdsType();
            document.getElementById("inpVideoUrl").value =
                `https://archive.org/download/${encodeURIComponent(result.identifier)}/${encodedFilePath}`;
            setArchiveStatus(`MP4-lenken for «${result.title || result.identifier}» er lagt inn i Video URL.`);
        } catch (error) {
            if (error.name === "AbortError") return;
            console.error("Kunne ikke hente MP4 fra Internet Archive:", error);
            setArchiveStatus(`Kunne ikke hente filmfilen: ${error.message}`, true);
        } finally {
            if (archiveSearchController === controller) {
                archiveSearchController = null;
                selectedButton.disabled = false;
                archiveSelectedButton = null;
            }
        }
    }

    document.getElementById("archiveSearchForm")?.addEventListener("submit", event => {
        event.preventDefault();
        searchInternetArchive();
    });

    document.getElementById("inpBlenderFilm")?.addEventListener("change", oppdaterBlenderLisens);
