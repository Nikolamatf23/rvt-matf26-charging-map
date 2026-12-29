import unicodedata
from geopy.distance import geodesic


CYRILLIC_TO_LATIN = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "ђ": "dj", "е": "e", "ж": "z",
    "з": "z", "и": "i", "ј": "j", "к": "k", "л": "l", "љ": "lj", "м": "m", "н": "n",
    "њ": "nj", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "ћ": "c", "у": "u",
    "ф": "f", "х": "h", "ц": "c", "ч": "c", "џ": "dz", "ш": "s", "đ": "dj",
}

# Words OCM adds around a town name: "Novi Sad Municipality", "Градска општина Гроцка".
NOISE_WORDS = ("urban municipality", "municipality", "gradska opstina")

TOWN_ALIASES = {
    "belgrade": "beograd",
    "belgrad": "beograd",
    "novi beograd": "beograd",
    "zemun": "beograd",
    "palilula": "beograd",
    "cukarica": "beograd",
    "stari grad": "beograd",
    "borca": "beograd",
    "vracar": "beograd",
    "vozdovac": "beograd",
    "zvezdara": "beograd",
    "rakovica": "beograd",
    "savski venac": "beograd"
}
# centar grada i poluprecnik za koji cemo prihvatati punjace
CITIES = {
    "beograd":    (44.8176, 20.4633, 30),
    "novi sad":   (45.2671, 19.8335, 20),
    "nis":        (43.3209, 21.8958, 15),
    "kragujevac": (44.0128, 20.9114, 15),
    "subotica":   (46.1000, 19.6667, 15),
    "cacak":      (43.8914, 20.3497, 10),
    "kraljevo":   (43.7231, 20.6873, 10),
    "uzice":      (43.8556, 19.8425, 10)
}

# Serbian postal codes 11000-11999 belong to the City of Belgrade.
BELGRADE_POSTCODE_PREFIX = "11"


def normalize_town(text):
    """'  Београд ', 'Belgrade', 'BEOGRAD' -> 'beograd'. Used both when writing and when searching."""
    # TODO: one step at a time, checking each on the towns you see in the table:
    #   1. no spaces at the ends, lower case                                  (done)
    #   2. Cyrillic to Latin (CYRILLIC_TO_LATIN)
    #   3. no diacritics: unicodedata.normalize("NFKD", text) splits "č" into "c" + a mark you can drop
    #   4. without NOISE_WORDS, single spaces
    #   5. TOWN_ALIASES
    
    text = (text or "").strip().lower()
    text = "".join(CYRILLIC_TO_LATIN.get(char, char) for char in text)
    text = "".join(char for char in unicodedata.normalize("NFKD", text) if not unicodedata.combining(char))
    for word in NOISE_WORDS:
        text = text.replace(word, "")
    text = " ".join(text.split())
    return TOWN_ALIASES.get(text, text)

def nearest_city(latitude, longitude):
    nearest_city_name = "" #na pocetku nemamo nista
    min_distance = float("inf") #pocetna najmanja udaljenost

    #prolazimo kroz sve gradove i gledamo u koji mi spadamo, ako takav postoji
    for town, (lat, lon, radius) in CITIES.items(): 

        #geodesic ce sam pretvoriti sve u isti tip tako da ne moramo mi da se brinemo o tome
        distance = geodesic(
            (latitude, longitude),
            (lat, lon)
        ).km #uzimamo bas km jer geodesic vraca km, meters, miles i svasta nesto jos

        #azuriramo samo koji nam je najblizi tj u koji trenutno spadamo
        if distance <= radius and distance < min_distance:
            min_distance = distance
            nearest_city_name = town

    return nearest_city_name

def town_from_address(address):
    """The town we store for a charger: OCM's town text, normalized."""
    # TODO: many chargers have no town at all. When the text is missing, a postal code
    #       that starts with BELGRADE_POSTCODE_PREFIX still tells us it is Belgrade.
    town = normalize_town(address.get("Town"))
    town_longitude = address.get("Longitude")
    town_latitude = address.get("Latitude")

    if town and town not in ("unknown", "n/a", "-"):
        return town

    if str(address.get("Postcode") or "").startswith(BELGRADE_POSTCODE_PREFIX):
        return "beograd"

    # stavio sam provere sa latitude i longitude jer moze da se desi da i toga nemamo
    if town_latitude is not None and town_longitude is not None:
        return nearest_city(town_latitude, town_longitude)

    # ako bas nikako ne mozemo da zakljucimo vratimo prazan string
    return ""
