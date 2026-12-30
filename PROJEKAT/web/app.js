// The page doesn't know where the API is: it comes from the address, ?api=http://...
const API_URL = new URLSearchParams(location.search).get("api");
const SERBIA_CENTER = [44.0165, 21.0059];


// REFERENCE NA POSTOJECE HTML ELEMENTE - dohvatamo preko querySelector()
const status = document.querySelector("#status");
const townInput = document.querySelector("#town");
const townSuggestions = document.querySelector("#town-suggestions");
const searchForm = document.querySelector("#search");
const searchContainer = document.querySelector("#search-container");

const sidebar = document.querySelector("#sidebar");
const radiusSelect = document.querySelector("#radius");
// lista unutar samog side bar-a
const chargerList = document.querySelector("#charger-list"); 
const nearbyStatus = document.querySelector("#nearby-status");
const closeSidebarButton = document.querySelector("#close-sidebar");

// kada zelimo da uzmemo verifikovane punjace
const verifiedOnly = document.querySelector("#verified-only");

// hocemo da vidimo vise informacija
const detailsDialog = document.querySelector("#details-dialog");
const detailsContent = document.querySelector("#details-content");
const closeDetailsButton = document.querySelector("#close-details");

// elementi za slanje prijave
const reportForm = document.querySelector("#report-form");
const reportType = document.querySelector("#report-type");
const reportDescription = document.querySelector("#report-description");
const submitReportButton = document.querySelector("#submit-report");
const reportStatus = document.querySelector("#report-status");

// elementi za prikaz prijave
const reportsSection = document.querySelector("#reports-section");
const reportsList = document.querySelector("#reports-list");


let towns = [];
let currentChargers = [];

let selectedPoint = null; // koordinate mesta na koje smo kliknuli
let selectedMarker = null; // nas marker na poziciji selectedPoint
let searchCircle = null; // krug oko tog markera
let chargersPromise = null;
let fetchCooldown = 0;
let detailsId = 0; // brojimo otvaranja detalja
let searchId = 0; // bitno je za scenario kada kliknemo negde i cekamo da nam se to obradi zbog await
                  // onda mozemo da klikcemo dalje i u medjuvremenu moze da stigne odgovor od ranije
                  // ovim se ogradjujemo da uvek prikazujemo poslednji zahtev

// The map of Serbia, with OpenStreetMap tiles. The markers go into one group, so they are easy to clear.
const map = L.map("map").setView(SERBIA_CENTER, 7); //znaci da je sumirana 7 puta i da ima taj centar
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

// pravimo legendu u donjem desnom uglu mape.
const legend = L.control({
    position: "bottomright"
});

legend.onAdd = function () {

    const div = L.DomUtil.create("div", "legend");
    //sadrzaj same legende
    div.innerHTML = `
        <strong>Broj priključaka</strong>

        <div>
            <span class="legend-dot red"></span>
            Manje od 3
        </div>

        <div>
            <span class="legend-dot orange"></span>
            Od 3 do 5
        </div>

        <div>
            <span class="legend-dot green"></span>
            6 ili vise
        </div>

        <div>
            <span class="legend-dot gray"></span>
            Nepoznato
        </div>
    `;

    L.DomEvent.disableClickPropagation(div);

    return div;
};

// Dodajemo legendu na mapu.
legend.addTo(map);

const markers = new L.MarkerClusterGroup({
  //spoji sve koji su do 60 piksela udaljeni
  maxClusterRadius: 60,
  zoomToBoundsOnClick: true,
  // ako klikom ne mozemo da razdvojimo
  //markere onda cemo da ih razdvojimo ako zajednicke tacke
  spiderfyOnMaxZoom: true,
  // prikazuje se poligon koji obuhvata markere iz grupe
  showCoverageOnHover: true
}).addTo(map);

// TODO: the popup for one charger: naziv, adresa, grad i poštanski broj, broj priključaka, verifikovan, ID.
//       Write "N/A" when a value is missing. Use textContent, not innerHTML: the text comes from OCM.
// const popupFor = (charger) => { ... };

const orNA = (value) => (value === undefined || value === null || value === "" ? "N/A" : value);


// uictamo vise informacija o punjacima
async function loadChargerDetails(chargerId) {

    // svako otvaranje dobija novi broj
    const currentDetailsId = ++detailsId;

    // sakrivamo sekciju dok ne ucitamo podatke
    reportsSection.hidden = true;

    // resetujemo formu od prethodnog punjaca
    reportForm.reset();

    // brisemo prethodnu poruku o slanju prijave
    reportStatus.textContent = "";
    reportStatus.className = "";

    // omogucavamo dugme za slanje
    submitReportButton.disabled = false;

    const content = document.createElement("div");

    content.textContent = "Učitavanje detalja...";

    detailsContent.replaceChildren(content);

    // dialog se prikazuje, to je ugradjena JavaScrpit metoda za dialog
    detailsDialog.showModal();

    try {

        if (!API_URL) {
            throw new Error("Nedostaje adresa API-ja.");
        }
        //pozivamo lambdu
        const response = await fetch(
            `${API_URL}/charger-details?${new URLSearchParams({ chargerId: chargerId })}`
        );

        const charger = await response.json();

        // preskacemo odgovor ako smo zatvorili ili promenili detalje
        if (currentDetailsId !== detailsId || !detailsDialog.open) {
            return;
        }

        if (!response.ok) {
            throw new Error(
                charger.error || "Greška prilikom učitavanja detalja."
            );
        }

        showChargerDetails(charger, content);

        // prikazujemo poslednje prijave
        showReports(charger.recentReports || []);

        // prikazujemo sekciju za prijavljivanje kvara i slicno
        reportsSection.hidden = false;

        // povezujemo formu sa trenutnim punjacem
        reportForm.onsubmit = function(event) {

            event.preventDefault();

            submitReport(chargerId);
        };

    } catch (error) {

        if (currentDetailsId !== detailsId || !detailsDialog.open) {
            return;
        }

        content.textContent = `Greška: ${error.message}`;

        console.error(error);
    }
}
// samo prikazivanje vise informacija za punjace
function showChargerDetails(charger, content) {

    content.replaceChildren();

    const title = document.createElement("h2");

    title.textContent = orNA(charger.title);

    content.append(title);

    const rows = [
        ["Adresa", orNA(charger.addressLine1)],
        ["Grad", orNA(charger.townRaw || charger.town)],
        ["Operater", orNA(charger.operator)],
        ["Status", orNA(charger.status)],
        ["Cena korišćenja", orNA(charger.usageCost)],
        ["Broj priključaka", orNA(charger.numberOfPoints)],
        ["ID punjača", orNA(charger.chargerId)]
    ];

    for (const [label, value] of rows) {

        const row = document.createElement("div");

        row.className = "details-row";

        const name = document.createElement("strong");

        name.textContent = label;

        const data = document.createElement("span");

        data.textContent = value;

        row.append(name, data);

        content.append(row);
    }

    const connectionsTitle = document.createElement("h3");

    connectionsTitle.textContent = "Konektori";

    content.append(connectionsTitle);

    const connections = charger.connections || [];

    if (connections.length === 0) {

        const message = document.createElement("p");

        message.textContent = "Nema podataka o konektorima.";

        content.append(message);

        return;
    }

    for (const connection of connections) {

        const card = document.createElement("div");

        card.className = "connection-card";

        const type = document.createElement("strong");

        type.textContent = orNA(connection.type);

        const power = document.createElement("div");

        power.textContent = connection.powerKW == null
            ? "Snaga: N/A"
            : `Snaga: ${connection.powerKW} kW`;

        const quantity = document.createElement("div");

        quantity.textContent = `Količina: ${orNA(connection.quantity)}`;

        card.append(type, power, quantity);

        content.append(card);
    }
}

// funkcija za prikaz prijava
function showReports(reports) {

    // brisemo prethodno prikazane prijave
    reportsList.replaceChildren();

    // Ako punjac nema prijava
    if (reports.length === 0) {

        const message = document.createElement("p");

        message.className = "no-reports";

        message.textContent = "Nema prijava u poslednja 72 sata.";

        reportsList.append(message);

        return;
    }

    // prolazimo kroz prijave redom
    for (const report of reports) {

        // Pravimo karticu za jednu prijavu
        const reportItem = document.createElement("div");

        // Postavljamo odgovarajucu boju preko CSS klase
        reportItem.className = "report-card " + report.reportType;

        // Zaglavlje kartice sadrzi stanje i vreme
        const header = document.createElement("div");

        header.className = "report-header";

        // Stanje punjaca
        const type = document.createElement("span");

        type.className = "report-type";

        if (report.reportType === "working") {
            type.textContent = "Ispravan";
        }
        else if (report.reportType === "broken") {
            type.textContent = "Neispravan";
        }
        else if (report.reportType === "occupied") {
            type.textContent = "Zauzet";
        }

        // Vreme kreiranja prijave
        const time = document.createElement("span");

        time.className = "report-time";

        const date = new Date(report.createdAtMs);

        // ugradjena javaScrpit metoda za formatiranje datuma i vremena prema izabranom regionu i jeziku
        time.textContent = date.toLocaleString("sr-Latn-RS");

        // Dodajemo stanje i vreme u zaglavlje
        header.append(type, time);

        // Dodajemo zaglavlje u karticu
        reportItem.append(header);

        // Ako postoji opis, prikazujemo i njega
        if (report.description) {

            const description = document.createElement("p");

            description.className = "report-description";

            description.textContent = report.description;

            reportItem.append(description);
        }

        // Dodajemo karticu u listu prijava
        reportsList.append(reportItem);
    }
}


// funkcija za slanje prijave
async function submitReport(chargerId) {

    // pamtimo broj otvaranja bez povecavanja brojaca
    const currentDetailsId = detailsId;

    // Formiramo objekat koji saljemo backendu
    const report = {
        chargerId: chargerId,
        reportType: reportType.value,
        description: reportDescription.value.trim()
    };

    // Onemogucavamo visestruko slanje prijave
    submitReportButton.disabled = true;

    // Obavestavamo korisnika da je slanje u toku
    reportStatus.className = "";
    reportStatus.textContent = "Slanje prijave...";

    try {

        // saljemo POST zahtev API Gateway-u
        const response = await fetch(`${API_URL}/reports`, {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(report)
        });

        // Ucitavamo odgovor servera
        const data = await response.json();

        // Ako smo otvorili drugi prozor, ignorisemo odgovor
        if (currentDetailsId !== detailsId || !detailsDialog.open) {
            return;
        }

        // Proveravamo da li je zahtev uspesan
        if (!response.ok) {
            throw new Error(data.error || "Slanje prijave nije uspelo.");
        }

        // Prikazujemo poruku o uspesnom slanju
        reportStatus.className = "success";

        reportStatus.textContent = data.message;

        // Praznimo formu
        reportForm.reset();

    } catch (error) {

        if (currentDetailsId === detailsId && detailsDialog.open) {

            reportStatus.className = "error";

            reportStatus.textContent = "Greška: " + error.message;
        }

    } finally {

        // Ponovo omogucavamo dugme za slanje
        if (currentDetailsId === detailsId && detailsDialog.open) {
            submitReportButton.disabled = false;
        }
    }
}

const popupFor = (charger) => {
    const popup = document.createElement("div");
    const rows = [
        ["Naziv", orNA(charger.title)],
        ["Adresa", orNA(charger.addressLine1)],
        ["Grad", orNA(charger.townRaw || charger.town)],
        ["Poštanski broj", orNA(charger.postcode)],
        ["Broj priključaka", orNA(charger.numberOfPoints)],
        ["Verifikovan", charger.isRecentlyVerified == null
            ? "N/A"
            : charger.isRecentlyVerified ? "Da" : "Ne"],
        ["ID punjača", orNA(charger.chargerId)],
    ];

    for (const [label, value] of rows) {
        const row = document.createElement("div");
        row.textContent = `${label}: ${value}`;
        popup.append(row);
    }

    const detailsButton = document.createElement("button");

    detailsButton.type = "button";

    detailsButton.className = "details-button";

    detailsButton.textContent = "Više informacija";

    // ako punjac nema ID onda ne mozemo da kliknemo na vise Informacija
    detailsButton.disabled = !charger.chargerId;

    detailsButton.addEventListener("click", () => {
        loadChargerDetails(charger.chargerId);
    });

    popup.append(detailsButton);

    return popup;
};

// TODO: one marker per charger, L.marker([latitude, longitude]).bindPopup(...).addTo(markers),
//       zoom the map to them (map.fitBounds) and write "Prikazano N punjača" into status.
// const showChargers = (data) => { ... };

const getMarkerColor = (numberOfPoints) => {

    if (numberOfPoints == null) {
        return "gray";
    }

    if (numberOfPoints < 3) {
        return "red";
    }

    if (numberOfPoints <= 5) {
        return "orange";
    }

    return "green";
};

function createMarkerIcon(charger) {

    const color = getMarkerColor(charger.numberOfPoints);

    return L.divIcon({

        // css klase naseg marker.
        className: `charger-marker ${color}`,

        //sieina i visina ikonice u pikselima
        iconSize: [24, 24],

        // koji deo ikonice se nalazi na koordinatama samo punjaca
        iconAnchor: [12, 24],

        // gde ce se otvoriti prozorcic sa informacijama
        popupAnchor: [0, -24]
    });
}

function hasValidCoordinates(charger) {
    return Number.isFinite(charger.latitude) &&
        Number.isFinite(charger.longitude) &&
        Math.abs(charger.latitude) <= 90 &&
        Math.abs(charger.longitude) <= 180;
}

function filterVerifiedChargers(chargers) {
    // ako smo cekirali da hocemo samo verifikovane
    if (verifiedOnly.checked) {
        return chargers.filter(
            charger => charger.isRecentlyVerified === true
        );
    }

    // ako nismo cekirali vracamo sve
    return chargers
}

function showChargers(data, adjustZoom = true) {
    markers.clearLayers();

    currentChargers = data.chargers;

    const chargers = filterVerifiedChargers(data.chargers)
    const validChargers = chargers.filter(hasValidCoordinates);

    for (const charger of validChargers) {

        // ovde je razlika sto smo dodali da pravimo marker koji ima odgovarajucu boju
        L.marker(
            [charger.latitude, charger.longitude],
            {
                icon: createMarkerIcon(charger)
            }
        )
        //opis punjaca
        .bindPopup(popupFor(charger))
        // dodajemo marker u grupu markera
        .addTo(markers);
    }

    if (adjustZoom && validChargers.length > 0) {
        
        // podesavanje zuma i centra mapre
        map.fitBounds(
            validChargers.map((charger) => [
                charger.latitude,
                charger.longitude
            ]),
            {
                padding: [40, 40],
                maxZoom: 16
            }
        );
    }

    // Ispisujemo broj prikazanih punjača.
    status.textContent = `Prikazano ${validChargers.length} punjača`;
};

// pozivamo je kada se klikne pretrazi ili enter u polju za grad
// 
const loadChargers = async (town) => {

    //azuriramo lokalni broj pretrage
    const currentSearchId = ++searchId; 

    // trenutno nemamo nikakav filter nad punjacima 
    // nismo kliknuli nista niti pretrazili
    currentChargers = []
    //ako, kada pozovvemo showChargers ne dobijemo odgovor vec gresku
    // u tom slucau zelimo da nam se obrisu prethondi markeri
    markers.clearLayers();


    status.textContent = "Učitavanje...";

    try {
        //ako nismo uneli grad nego hocemo da prikazemo sve
        if (!town) {
            // preuzimamo sa S3 punjace iz chargers.json
            const chargers = await getAllChargers();
            if (currentSearchId === searchId) {
                showChargers({ chargers });
            }
            return;
        }

        // ako smo uneli grad, saljemo zahtev API Gateway-u
        // na osnovu serverless-a zna koju lambdu treba da pokrene
        const response = await fetch(`${API_URL}/chargers?${new URLSearchParams({ town: town })}`);
        // iz json-a u javaScript objekat
        const data = await response.json();
        
        // ako je korisnik u medjuvremenu pokrenuo novu pretragu
        if (currentSearchId !== searchId) {
            return;
        }

        if (!response.ok) {
            throw new Error(data.error || "Greška prilikom učitavanja punjača.");
        }

        showChargers(data);

    } catch (error) {
        if (currentSearchId === searchId) {
            throw error;
        }
    }
};

async function loadTowns() {
    const response = await fetch("towns.json");

    if (!response.ok) {
        throw new Error("Greška prilikom učitavanja gradova.");
    }

    towns = await response.json();

    if (document.activeElement === townInput) {
        showTownSuggestions();
    }
}

const CYRILLIC_TO_LATIN = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d",
    "ђ": "dj", "е": "e", "ж": "z", "з": "z", "и": "i",
    "ј": "j", "к": "k", "л": "l", "љ": "lj", "м": "m",
    "н": "n", "њ": "nj", "о": "o", "п": "p", "р": "r",
    "с": "s", "т": "t", "ћ": "c", "у": "u", "ф": "f",
    "х": "h", "ц": "c", "ч": "c", "џ": "dz", "ш": "s",
    "đ": "dj"
};

function normalizeTown(text) {
    return text
        .trim()
        .toLowerCase()
        .split("")
        .map((char) => CYRILLIC_TO_LATIN[char] || char)
        .join("")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");
}

function formatTownName(town) {
    return town
        .split(" ")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
}

function hideTownSuggestions() {
    townSuggestions.hidden = true;
    townSuggestions.replaceChildren();
}

function showTownSuggestions() {
    const input = normalizeTown(townInput.value);

    const filteredTowns = towns.filter((town) =>
        normalizeTown(town).startsWith(input)
    );

    townSuggestions.replaceChildren();

    if (filteredTowns.length === 0) {
        townSuggestions.hidden = true;
        return;
    }

    for (const town of filteredTowns) {
        const option = document.createElement("button");

        option.type = "button";
        option.className = "town-option";
        option.textContent = formatTownName(town);

        option.addEventListener("click", () => {
            townInput.value = formatTownName(town);
            hideTownSuggestions();
            searchForm.requestSubmit();
        });

        townSuggestions.append(option);
    }

    townSuggestions.hidden = false;
}

// funkcija koja uzima sve punjace iz chargers.json file-a
// sa s3 bucket-a
// to smo radili da ne bismo morali da pokrecemo scan cele dynamodb
// tabele, sto bi bilo skupo
// ovako cemo za klikove po mapi da trazimo podatke i json file-a
// koji ce da se azurira na svakih 30 min sto smo definisali u serverless
async function fetchChargersFile() {
    const response = await fetch("chargers.json");

    if (!response.ok) {
        throw new Error("Greška prilikom učitavanja chargers.json.");
    }

    const chargers = await response.json();

    if (!Array.isArray(chargers)) {
        throw new Error("Neispravan format fajla chargers.json.");
    }

    return chargers;
}

// ovde kada pozovemo getAllChargers prvo proverimo koliko je vremena proslo od proslog fetch-a
// ako je proslo ispod 30 min korsiti stare podatke i obrnuto
// tj kratko receno kesiramo podatke kada to ima smisla odnosno kada imamo sveze/nove podatke
function getAllChargers() {
    if (!chargersPromise || Date.now() >= fetchCooldown) {
        fetchCooldown = Date.now() + 30 * 60 * 1000;
        chargersPromise = fetchChargersFile().catch((error) => {
            chargersPromise = null;
            throw error;
        });
    }

    return chargersPromise;
}

function clearLocation() {

    if (selectedMarker) {
        map.removeLayer(selectedMarker);
        selectedMarker = null;
    }

    if (searchCircle) {
        map.removeLayer(searchCircle);
        searchCircle = null;
    }

    selectedPoint = null;
}

function closeNearbySearch() {

    if (sidebar.hidden) {
        return;
    }

    searchId++;

    currentChargers = []
    clearLocation();

    map.closePopup();
    markers.clearLayers();

    chargerList.replaceChildren();

    sidebar.hidden = true;
    radiusSelect.value = "";

    nearbyStatus.textContent = "";
    status.textContent = "";

    map.invalidateSize();
}

//cistimo sta je ranije bilo 
// sklanjamo sve iz polja za unos grada 
// sklanjamo prethodne markere i popup prozorcice
// uklanjamo prethodni krug i izabranu lokaciju
// jer korisnik moze vise puta da klikne na mapu 
// da nemamo to, onda bi svakim klikom samo punili mapu sa markerima
function selectLocation(point) {

    searchId++;

    currentChargers = []

    townInput.value = "";
    townInput.blur();

    hideTownSuggestions();

    map.closePopup();
    markers.clearLayers();

    clearLocation();

    chargerList.replaceChildren();

    status.textContent = "";

    sidebar.hidden = false;

    radiusSelect.value = "";

    nearbyStatus.textContent = "Izaberite poluprečnik pretrage.";

    map.invalidateSize();

    selectedPoint = point;
    
    //pravimo plavu tačku poluprečnika 7 piksela
    selectedMarker = L.circleMarker(selectedPoint, {
        radius: 7,
        color: "white",
        weight: 2,
        fillColor: "#2563eb",
        fillOpacity: 1,
        interactive: false
    }).addTo(map);

    map.panTo(selectedPoint);
}

function drawCircle(radius) {

    if (searchCircle) {
        map.removeLayer(searchCircle);
    }

    searchCircle = L.circle(selectedPoint, {
        radius: radius,
        color: "#2563eb",
        weight: 2,
        fillColor: "#2563eb",
        fillOpacity: 0.12,
        interactive: false
    }).addTo(map);

    selectedMarker.bringToFront();

    //automatski podesava zum i centar mape
    map.fitBounds(searchCircle.getBounds(), {
        padding: [30, 30]
    });
}

function findNearbyChargers(chargers, center, radius) {

    const nearbyChargers = [];

    for (const charger of chargers) {

        if (!hasValidCoordinates(charger)) {
            continue;
        }

        const chargerLocation = [
            charger.latitude,
            charger.longitude
        ];

        const distance = map.distance(center, chargerLocation);

        if (distance <= radius) {

            nearbyChargers.push({
                ...charger,
                distance: distance
            });
        }
    }

    nearbyChargers.sort((a, b) => a.distance - b.distance);

    return nearbyChargers;
}

function showNearbyChargers(chargers) {

    markers.clearLayers();
    
    chargerList.replaceChildren();

    currentChargers = chargers;
    chargers = filterVerifiedChargers(currentChargers)

    nearbyStatus.textContent = `Pronađeno ${chargers.length} punjača`;

    if (chargers.length === 0) {
        if(verifiedOnly.checked && currentChargers.length > 0)
                nearbyStatus.textContent = "Nema verifikovanih punjača u izabranom krugu.";
            else
                nearbyStatus.textContent = "Nema punjača u izabranom krugu.";
        return;
    }

    for (const charger of chargers) {

        const marker = L.marker(
            [charger.latitude, charger.longitude],
            {
                icon: createMarkerIcon(charger)
            }
        )
        .bindPopup(popupFor(charger)) // vezujemo popup prozorcic sa informacijama
                                      // o punjacu za marker
        .addTo(markers);  //dodajemo marker kod ostalih markera

        const item = document.createElement("button");

        item.type = "button";
        item.className = "charger-item";

        const dot = document.createElement("span");

        dot.className = `legend-dot ${getMarkerColor(charger.numberOfPoints)}`;

        const info = document.createElement("div");

        info.className = "charger-info";

        const title = document.createElement("span");

        title.className = "charger-title";
        title.textContent = charger.title || charger.addressLine1 || "Nepoznat punjač";

        const distance = document.createElement("span");

        distance.className = "charger-distance";
        distance.textContent = `${(charger.distance / 1000).toFixed(2)} km`;

        info.append(title, distance);

        item.append(dot, info);

        item.addEventListener("click", () => {

            markers.zoomToShowLayer(marker, () => {

                if (markers.hasLayer(marker)) {
                    marker.openPopup();
                }

            });

        });

        chargerList.append(item);
    }
}

async function searchNearby() {

    if (!selectedPoint) {
        return;
    }

    const currentSearchId = ++searchId;

    currentChargers = []

    const radius = Number(radiusSelect.value);

    markers.clearLayers();
    chargerList.replaceChildren();
    map.closePopup();

    if (!radius) {

        if (searchCircle) {
            map.removeLayer(searchCircle);
            searchCircle = null;
        }

        nearbyStatus.textContent = "Izaberite poluprečnik pretrage.";

        return;
    }

    drawCircle(radius);

    nearbyStatus.textContent = "Učitavanje punjača...";

    try {

        const chargers = await getAllChargers();

        if (currentSearchId !== searchId) {
            return;
        }

        const nearbyChargers = findNearbyChargers(
            chargers,
            selectedPoint,
            radius
        );

        showNearbyChargers(nearbyChargers);

    } catch (error) {

        if (currentSearchId !== searchId) {
            return;
        }

        nearbyStatus.textContent = `Greška: ${error.message}`;

        console.error(error);
    }
}

// ----------------------------------------------------------------------------
//-----------------------------------------------------------------------------

// zatvaramo prozor za vise detalja kada kliknemo na dugme closeDetailsButton
closeDetailsButton.addEventListener("click", () => {
    // close() je ugradjena javaScript metoda HTML elementa <dialog>
    detailsDialog.close();
});


verifiedOnly.addEventListener("change", () => {

    // ako nismo nikako izabrali punjace
    if(currentChargers.length === 0)
        return;

    map.closePopup();

    if (selectedPoint && radiusSelect.value) {
        showNearbyChargers(currentChargers);
    }else{
        // necemo da se zumiramo nazad na prethodnu pretragu ako smo
        //  sami rucno ublizali neku tacku na mapi
        showChargers({chargers: currentChargers }, false)
    }
})



map.on("click", (event) => {

    selectLocation(event.latlng);

});

radiusSelect.addEventListener("change", searchNearby);

closeSidebarButton.addEventListener("click", closeNearbySearch);

townInput.addEventListener("input", showTownSuggestions);

townInput.addEventListener("focus", () => {

    closeNearbySearch();

    showTownSuggestions();

});

townInput.addEventListener("click", () => {

    if (townSuggestions.hidden) {
        showTownSuggestions();
    }saba

});

townInput.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        hideTownSuggestions();
    }
});

document.addEventListener("click", (event) => {
    if (!searchContainer.contains(event.target)) {
        hideTownSuggestions();
    }
});

searchForm.addEventListener("submit", (event) => {
    event.preventDefault();

    hideTownSuggestions();

    closeNearbySearch();

    const town = townInput.value.trim();

    if (town && !API_URL) {
        status.textContent = "Dodaj ?api=<URL iz npm run url> na kraj adrese stranice.";
        return;
    }

    loadChargers(town).catch((error) => {
        status.textContent = `Greška: ${error.message}. Detalji su u konzoli browsera.`;
        console.error(error);
    });
});

loadTowns().catch((error) => {
    console.error(error);
    status.textContent = "Predlozi gradova trenutno nisu dostupni.";
});

if (!API_URL) {
    status.textContent = "Dodaj ?api=<URL iz npm run url> na kraj adrese stranice.";
}
