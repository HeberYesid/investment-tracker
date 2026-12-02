const COUNTRY_TRANSLATIONS: Record<string, string> = {
  "United States": "Estados Unidos",
  "United States of America": "Estados Unidos",
  USA: "Estados Unidos",
  US: "Estados Unidos",
  Canada: "Canadá",
  Mexico: "México",
  "United Kingdom": "Reino Unido",
  UK: "Reino Unido",
  "Great Britain": "Reino Unido",
  England: "Reino Unido",
  Germany: "Alemania",
  France: "Francia",
  Spain: "España",
  Italy: "Italia",
  Netherlands: "Países Bajos",
  Belgium: "Bélgica",
  Switzerland: "Suiza",
  Sweden: "Suecia",
  Norway: "Noruega",
  Denmark: "Dinamarca",
  Finland: "Finlandia",
  Ireland: "Irlanda",
  Portugal: "Portugal",
  Poland: "Polonia",
  Austria: "Austria",
  Greece: "Grecia",
  "Czech Republic": "República Checa",
  Hungary: "Hungría",
  Russia: "Rusia",
  Turkey: "Turquía",
  Israel: "Israel",
  "United Arab Emirates": "Emiratos Árabes Unidos",
  "Saudi Arabia": "Arabia Saudita",
  "South Africa": "Sudáfrica",
  Egypt: "Egipto",
  Nigeria: "Nigeria",
  Kenya: "Kenia",
  Brazil: "Brasil",
  Argentina: "Argentina",
  Chile: "Chile",
  Colombia: "Colombia",
  Peru: "Perú",
  "Perú": "Perú",
  Venezuela: "Venezuela",
  Ecuador: "Ecuador",
  Uruguay: "Uruguay",
  Paraguay: "Paraguay",
  Bolivia: "Bolivia",
  "Costa Rica": "Costa Rica",
  Panama: "Panamá",
  "Dominican Republic": "República Dominicana",
  Japan: "Japón",
  China: "China",
  "Hong Kong": "Hong Kong",
  Taiwan: "Taiwán",
  "South Korea": "Corea del Sur",
  Korea: "Corea del Sur",
  India: "India",
  Indonesia: "Indonesia",
  Malaysia: "Malasia",
  Singapore: "Singapur",
  Philippines: "Filipinas",
  Thailand: "Tailandia",
  Vietnam: "Vietnam",
  Australia: "Australia",
  "New Zealand": "Nueva Zelanda",
};

const SECTOR_TRANSLATIONS: Record<string, string> = {
  Technology: "Tecnología",
  "Information Technology": "Tecnología",
  Healthcare: "Salud",
  "Health Care": "Salud",
  "Financial Services": "Servicios financieros",
  Finance: "Servicios financieros",
  "Consumer Cyclical": "Consumo cíclico",
  "Consumer Discretionary": "Consumo discrecional",
  "Consumer Defensive": "Consumo defensivo",
  "Consumer Staples": "Consumo básico",
  Industrials: "Industrial",
  Energy: "Energía",
  Utilities: "Servicios públicos",
  "Real Estate": "Inmobiliario",
  "Basic Materials": "Materiales básicos",
  Materials: "Materiales",
  "Communication Services": "Comunicaciones",
  Telecommunications: "Telecomunicaciones",
};

const UNCLASSIFIED_LABEL = "Sin clasificar";

const SECTOR_ALIASES: Record<string, string> = {
  "Consumer Discretionary": "Consumer Cyclical",
  "Consumer Staples": "Consumer Defensive",
  Materials: "Basic Materials",
};

function indexMetadata(translations: Record<string, string>, aliases: Record<string, string> = {}) {
  const categories = new Map<string, { key: string; label: string }>();
  const byLabel = new Map<string, { key: string; label: string }>();
  for (const [alias, label] of Object.entries(translations)) {
    const key = aliases[alias] ?? alias;
    const canonicalLabel = translations[key];
    const category = byLabel.get(canonicalLabel) ?? { key, label: canonicalLabel };
    byLabel.set(canonicalLabel, category);
    categories.set(alias.toLowerCase(), category);
    categories.set(label.toLowerCase(), category);
  }
  return categories;
}

const metadata = { country: indexMetadata(COUNTRY_TRANSLATIONS), sector: indexMetadata(SECTOR_TRANSLATIONS, SECTOR_ALIASES) };

export function distributionCategory(dimension: keyof typeof metadata, raw: string | null | undefined) {
  const value = raw?.trim();
  if (!value) return { key: "__unclassified__", label: UNCLASSIFIED_LABEL, unclassified: true };
  const known = metadata[dimension].get(value.toLowerCase());
  return known ? { ...known, unclassified: false }
    : { key: `unknown:${value}`, label: value, unclassified: false };
}

export const translateCountry = (raw: string | null | undefined) => distributionCategory("country", raw).label;
export const translateSector = (raw: string | null | undefined) => {
  const name = raw?.trim();
  return name && Object.hasOwn(SECTOR_TRANSLATIONS, name) ? SECTOR_TRANSLATIONS[name] : distributionCategory("sector", raw).label;
};
export const UNCLASSIFIED = UNCLASSIFIED_LABEL;
