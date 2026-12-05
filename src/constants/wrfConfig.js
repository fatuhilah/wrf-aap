export const STATIONS = {
  WALS: {
    code: "WALS",
    short: "WALS",
    name: "Bandara APT Pranoto",
    subtitle: "RWY 04/22",
    lat: -0.37405,
    lon: 117.24965,
    rwyHdg: 44.4,
  },
  SMD_CITY: {
    code: "SMD_CITY",
    short: "SMD",
    name: "Kota Samarinda",
    subtitle: "Wilayah Kota Samarinda dan Sekitarnya",
    lat: -0.5022,
    lon: 117.1536,
    rwyHdg: null,
  },
};

export const DOMAIN_META = {
  d01: {
    id: "d01",
    label: "D01 · Regional",
    res: "9 km",
    desc: "Kalimantan & Selat Makassar",
  },
  d02: {
    id: "d02",
    label: "D02 · Kaltim",
    res: "3 km",
    desc: "Balikpapan – Samarinda – Bontang",
  },
  d03: {
    id: "d03",
    label: "D03 · Samarinda",
    res: "1 km",
    desc: "Kota Samarinda & APT Pranoto",
  },
};

export const RH_LEVELS = [1000, 925, 850, 700, 500];
export const WIND_LEVELS = ["10m", 925, 850, 700, 500, 200];

// Definisi grup parameter peta (sinkron penuh dengan 28 layer postprocess.py)
export const PARAM_GROUPS = [
  {
    id: "rain_1h",
    label: "Hujan 1 Jam",
    short: "Hujan Perjam",
    unit: "mm/jam",
    min: 0,
    max: 50,
    stops: [
      "#38bdf8",
      "#0284c7",
      "#10b981",
      "#84cc16",
      "#facc15",
      "#f97316",
      "#dc2626",
      "#9333ea",
    ],
    ticks: [0, 5, 10, 20, 35, 50],
    legacyKey: "rain_1h",
  },
  {
    id: "rain_acc",
    label: "Akumulasi Hujan",
    short: "Akumulasi",
    unit: "mm",
    min: 0,
    max: 150,
    stops: [
      "#bae6fd",
      "#38bdf8",
      "#0284c7",
      "#16a34a",
      "#eab308",
      "#f97316",
      "#dc2626",
      "#7e22ce",
    ],
    ticks: [0, 10, 30, 60, 100, 150],
    legacyKey: null,
  },
  {
    id: "mdbz",
    label: "Radar Reflektivitas",
    short: "Radar dBZ",
    unit: "dBZ",
    min: 8,
    max: 62,
    stops: [
      "#00e5ff",
      "#0284c7",
      "#22c55e",
      "#fde047",
      "#f97316",
      "#dc2626",
      "#a21caf",
    ],
    ticks: [10, 20, 30, 40, 50, 60],
    legacyKey: "mdbz",
  },
  {
    id: "rh",
    label: "Kelembapan Relatif",
    short: "Kelembapan (RH)",
    unit: "%",
    hasLevels: RH_LEVELS,
    defaultLevel: 850,
    min: 35,
    max: 100,
    stops: [
      "#fef9c3",
      "#d9f99d",
      "#6ee7b7",
      "#2dd4bf",
      "#0ea5e9",
      "#2563eb",
      "#1e3a8a",
    ],
    ticks: [40, 55, 70, 85, 100],
    legacyKey: "rh_700",
  },
  {
    id: "wind",
    label: "Kecepatan & Aliran Angin",
    short: "Angin",
    unit: "kt",
    hasLevels: WIND_LEVELS,
    defaultLevel: "10m",
    hasVectorMode: true,
    min: 0,
    max: 45,
    stops: [
      "#e0f2fe",
      "#7dd3fc",
      "#38bdf8",
      "#10b981",
      "#facc15",
      "#f97316",
      "#ef4444",
      "#9333ea",
    ],
    ticks: [0, 10, 20, 30, 45],
    legacyKey: "wind_10m",
  },
  {
    id: "vort_850",
    label: "Vortisitas Relatif 850 hPa",
    short: "Vortisitas 850",
    unit: "10⁻⁵ s⁻¹",
    min: -14,
    max: 14,
    stops: [
      "#1d4ed8",
      "#3b82f6",
      "#93c5fd",
      "#ffffff",
      "#fca5a5",
      "#ef4444",
      "#991b1b",
    ],
    ticks: [-14, -7, 0, 7, 14],
    legacyKey: null,
  },
  {
    id: "conv_850",
    label: "Konvergensi Angin 850 hPa",
    short: "Konvergensi 850",
    unit: "10⁻⁵ s⁻¹",
    min: -12,
    max: 12,
    stops: [
      "#92400e",
      "#d97706",
      "#fcd34d",
      "#ffffff",
      "#6ee7b7",
      "#0d9488",
      "#115e59",
    ],
    ticks: [-12, -6, 0, 6, 12],
    legacyKey: null,
  },
  {
    id: "cape",
    label: "Energi Konvektif MCAPE",
    short: "MCAPE",
    unit: "J/kg",
    min: 150,
    max: 3500,
    stops: [
      "#fef08a",
      "#facc15",
      "#fb923c",
      "#ef4444",
      "#b91c1c",
      "#7e22ce",
      "#3b0764",
    ],
    ticks: [200, 1000, 1800, 2600, 3500],
    legacyKey: "cape",
  },
  {
    id: "llws",
    label: "Low-Level Wind Shear (10m–925)",
    short: "Wind Shear",
    unit: "kt",
    min: 3,
    max: 30,
    stops: ["#fde047", "#f59e0b", "#ea580c", "#dc2626", "#7f1d1d"],
    ticks: [5, 10, 15, 20, 30],
    legacyKey: null,
  },
  {
    id: "temp_2m",
    label: "Suhu Udara 2 Meter",
    short: "Suhu 2m",
    unit: "°C",
    min: 20,
    max: 36,
    stops: [
      "#3b82f6",
      "#06b6d4",
      "#10b981",
      "#84cc16",
      "#eab308",
      "#f97316",
      "#dc2626",
      "#7f1d1d",
    ],
    ticks: [20, 24, 28, 32, 36],
    legacyKey: null,
  },
  {
    id: "mslp",
    label: "Tekanan MSLP & Garis Isobar",
    short: "MSLP Isobar",
    unit: "hPa",
    min: 1004,
    max: 1016,
    stops: [
      "#312e81",
      "#2563eb",
      "#38bdf8",
      "#a7f3d0",
      "#fef08a",
      "#fb923c",
      "#b91c1c",
    ],
    ticks: [1004, 1008, 1012, 1016],
    legacyKey: null,
  },
  {
    id: "ctt",
    label: "Suhu Puncak Awan (IR Proxy)",
    short: "Puncak Awan",
    unit: "°C",
    min: -80,
    max: 10,
    stops: [
      "#f8fafc",
      "#a855f7",
      "#dc2626",
      "#f97316",
      "#facc15",
      "#22c55e",
      "#0284c7",
      "#334155",
    ],
    ticks: [-80, -60, -40, -20, 10],
    legacyKey: null,
  },
  {
    id: "fog_spread",
    label: "Sebaran Kabut (Selisih T - Td)",
    short: "Risiko Kabut",
    unit: "°C",
    min: 0,
    max: 4.5,
    stops: ["#be123c", "#f43f5e", "#f59e0b", "#fde047", "#bbf7d0"],
    ticks: [0, 1, 2, 3, 4.5],
    legacyKey: null,
  },
];

// Daftar lengkap layer untuk tampilan matriks "Semua Parameter" di menu Picture
export const PICTURE_MATRIX_LAYERS = [
  { key: "rain_1h", title: "Hujan 1 Jam", unit: "mm/j" },
  { key: "rain_acc", title: "Akumulasi Hujan", unit: "mm" },
  { key: "mdbz", title: "Radar Maksimum", unit: "dBZ" },
  { key: "cape", title: "MCAPE", unit: "J/kg" },
  { key: "rh_1000", title: "RH 1000 hPa", unit: "%" },
  { key: "rh_925", title: "RH 925 hPa", unit: "%" },
  { key: "rh_850", title: "RH 850 hPa", unit: "%" },
  { key: "rh_700", title: "RH 700 hPa", unit: "%" },
  { key: "rh_500", title: "RH 500 hPa", unit: "%" },
  { key: "wind_10m", title: "Angin 10m", unit: "kt", hasVec: true },
  { key: "wind_925", title: "Angin 925 hPa", unit: "kt", hasVec: true },
  { key: "wind_850", title: "Angin 850 hPa", unit: "kt", hasVec: true },
  { key: "wind_700", title: "Angin 700 hPa", unit: "kt", hasVec: true },
  { key: "wind_500", title: "Angin 500 hPa", unit: "kt", hasVec: true },
  { key: "wind_200", title: "Angin 200 hPa", unit: "kt", hasVec: true },
  { key: "vort_850", title: "Vortisitas 850 hPa", unit: "10⁻⁵s⁻¹" },
  { key: "conv_850", title: "Konvergensi 850 hPa", unit: "10⁻⁵s⁻¹" },
  { key: "llws", title: "Wind Shear LLWS", unit: "kt" },
  { key: "temp_2m", title: "Suhu 2m", unit: "°C" },
  { key: "mslp", title: "MSLP & Isobar", unit: "hPa" },
  { key: "ctt", title: "Suhu Puncak Awan", unit: "°C" },
  { key: "fog_spread", title: "Indeks Kabut T-Td", unit: "°C" },
];

export function resolveLayerFileId(paramId, rhLevel, windLevel, vectorMode) {
  if (paramId === "rh") return `rh_${rhLevel || 850}`;
  if (paramId === "wind") {
    const lvl = !windLevel || windLevel === "10m" ? "10m" : String(windLevel);
    const vec = vectorMode === "barbs" ? "barbs" : "stream";
    return `wind_${lvl}_${vec}`;
  }
  return paramId;
}

export function buildOverlayUrl({
  supabaseUrl,
  storagePrefix = "latest",
  isMultiDomain,
  domain = "d03",
  layerId,
  legacyKey,
  fhour = 0,
  cacheTag = "",
}) {
  if (!supabaseUrl) return "";
  const clampedHour = Math.max(0, Math.min(24, Number(fhour) || 0));
  const fh = String(clampedHour).padStart(2, "0");
  const base = `${supabaseUrl}/storage/v1/object/public/wrf-overlays/${storagePrefix}`;
  const qs = cacheTag ? `?v=${encodeURIComponent(cacheTag)}` : "";
  if (isMultiDomain) {
    return `${base}/${domain}/${layerId}_f${fh}.webp${qs}`;
  }
  const fallback = legacyKey || "rain_1h";
  return `${base}/${fallback}_f${fh}.png${qs}`;
}

export function formatValidTime(isoStr, useWita = false) {
  if (!isoStr) return "—";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "—";
  const offsetMs = useWita ? 8 * 3600 * 1000 : 0;
  const shifted = new Date(d.getTime() + offsetMs);
  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const monNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  const day = dayNames[shifted.getUTCDay()];
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const mon = monNames[shifted.getUTCMonth()];
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${day}, ${dd} ${mon} · ${hh}:${mm} ${useWita ? "WITA" : "UTC"}`;
}

export function formatShortHour(isoStr, useWita = false) {
  if (!isoStr) return "--";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "--";
  const shifted = new Date(d.getTime() + (useWita ? 8 * 3600 * 1000 : 0));
  return `${String(shifted.getUTCHours()).padStart(2, "0")}:00`;
}

export const COMPASS_16 = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
];

export function degToCompass(deg) {
  if (deg == null || Number.isNaN(Number(deg))) return "—";
  const norm = ((Number(deg) % 360) + 360) % 360;
  const idx = Math.floor(((norm + 11.25) % 360) / 22.5);
  return COMPASS_16[idx];
}

export const WINDROSE_BINS = [
  { key: "b1", label: "1.5–5 kt", min: 1.5, max: 5, color: "#38bdf8" },
  { key: "b2", label: "5–10 kt", min: 5, max: 10, color: "#0284c7" },
  { key: "b3", label: "10–15 kt", min: 10, max: 15, color: "#10b981" },
  { key: "b4", label: "15–20 kt", min: 15, max: 20, color: "#f59e0b" },
  { key: "b5", label: "≥20 kt", min: 20, max: Infinity, color: "#ef4444" },
];

export function computeWindroseData(rows = []) {
  const total = rows.length || 1;
  let calmCount = 0;
  const sectors = COMPASS_16.map((dir, i) => ({
    dir,
    angle: i * 22.5,
    counts: [0, 0, 0, 0, 0],
    totalPct: 0,
  }));

  rows.forEach((r) => {
    const spd = Number(r.wspd_10m_kt ?? 0);
    const rawDeg = Number(r.wdir_10m_deg);
    if (!Number.isFinite(spd) || spd < 1.5 || !Number.isFinite(rawDeg)) {
      calmCount += 1;
      return;
    }
    const deg = ((rawDeg % 360) + 360) % 360;
    const sIdx = Math.floor(((deg + 11.25) % 360) / 22.5);
    const bIdx = WINDROSE_BINS.findIndex((b) => spd >= b.min && spd < b.max);
    if (bIdx >= 0) {
      sectors[sIdx].counts[bIdx] += 1;
    }
  });

  let maxSectorPct = 10;
  let dominantDir = "—";
  let topPct = 0;

  sectors.forEach((s) => {
    s.pcts = s.counts.map((c) => (c / total) * 100);
    s.totalPct = s.pcts.reduce((a, b) => a + b, 0);
    if (s.totalPct > maxSectorPct) maxSectorPct = s.totalPct;
    if (s.totalPct > topPct) {
      topPct = s.totalPct;
      dominantDir = s.dir;
    }
  });

  return {
    sectors,
    calmPct: (calmCount / total) * 100,
    maxScalePct: Math.ceil(maxSectorPct / 5) * 5 + 5,
    dominantDir,
    dominantPct: topPct,
  };
}
