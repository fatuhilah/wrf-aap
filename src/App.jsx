import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Grid,
  LayoutDashboard,
  LogOut,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Sun,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  RotateCcw,
} from "lucide-react";
import WrfMap from "./components/WrfMap";
import {
  AllTrendsGrid,
  SoundingDiagram,
  WindroseDiagram,
} from "./components/WeatherCharts";
import PictureGrid from "./components/PictureGrid";
import LoginGate from "./components/LoginGate";
import {
  DOMAIN_META,
  PARAM_GROUPS,
  STATIONS,
  buildOverlayUrl,
  buildWindUvUrl,
  degToCompass,
  formatValidTime,
  resolveLayerFileId,
} from "./constants/wrfConfig";
import "./App.css";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

const AUTH_STORAGE_KEY = "wrf-auth-token";

function readValidStoredToken() {
  try {
    const raw =
      localStorage.getItem(AUTH_STORAGE_KEY) ||
      sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return "";
    const expMs = Number(raw.split(".")[0]);
    if (!Number.isFinite(expMs) || Date.now() > expMs) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      return "";
    }
    return raw;
  } catch {
    return "";
  }
}

const FALLBACK_DOMAINS = {
  d01: {
    bounds: [
      [-4.1, 113.6],
      [3.2, 120.8],
    ],
    dx_km: 9,
  },
  d02: {
    bounds: [
      [-1.55, 116.1],
      [0.65, 118.3],
    ],
    dx_km: 3,
  },
  d03: {
    bounds: [
      [-0.75, 116.9],
      [-0.15, 117.5],
    ],
    dx_km: 1,
  },
};

const DEFAULT_PARTICLE_SETTINGS = {
  speed: 1.0,
  density: 1.0,
  thickness: 2.8,
  trail: 0.55,
  brightness: 0.62,
  lineCap: "butt",
};

function loadSavedParticleSettings() {
  try {
    const raw = localStorage.getItem("wrf-particle-settings");
    if (!raw) return DEFAULT_PARTICLE_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PARTICLE_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_PARTICLE_SETTINGS;
  }
}

export default function App() {
  // State Autentikasi Sesi Login
  const [authToken, setAuthToken] = useState(readValidStoredToken);
  const isAuthenticated = Boolean(authToken);

  const handleLoginSuccess = useCallback((token, rememberMe) => {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      if (rememberMe) {
        localStorage.setItem(AUTH_STORAGE_KEY, token);
      } else {
        sessionStorage.setItem(AUTH_STORAGE_KEY, token);
      }
    } catch {
      // Abaikan kendala storage browser privat
    }
    setAuthToken(token);
  }, []);

  const handleLogout = useCallback(() => {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // Abaikan
    }
    setAuthToken("");
  }, []);

  // Verifikasi tanda tangan token ke server API saat halaman dimuat
  useEffect(() => {
    if (!authToken || authToken.endsWith(".dev_local")) return;
    let cancelled = false;
    fetch(`/api/login?token=${encodeURIComponent(authToken)}`)
      .then((res) => {
        if (!cancelled && res.status === 401) {
          handleLogout();
        }
      })
      .catch(() => {
        // Biarkan sesi lokal tetap jalan jika jaringan sempat terputus
      });
    return () => {
      cancelled = true;
    };
  }, [authToken, handleLogout]);

  // Navigasi 2 Menu Utama & Tema (Full UTC)
  const [activeMenu, setActiveMenu] = useState("dashboard"); // "dashboard" | "picture"
  const [theme, setTheme] = useState(
    () => localStorage.getItem("wrf-theme") || "dark",
  );
  const useWita = false;
  const [activeStation, setActiveStation] = useState("WALS");

  // State Data Supabase
  const [runInfo, setRunInfo] = useState(null);
  const [allPoints, setAllPoints] = useState([]);
  const [allSoundings, setAllSoundings] = useState([]);
  const [manifest, setManifest] = useState({ domains: FALLBACK_DOMAINS });
  const [isMultiDomain, setIsMultiDomain] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [loading, setLoading] = useState(true);

  // State Kontrol Peta & Layer
  const [domain, setDomain] = useState("d03");
  const [paramId, setParamId] = useState("rain_1h");
  const [rhLevel, setRhLevel] = useState(850);
  const [windLevel, setWindLevel] = useState("10m");
  const [vectorMode, setVectorMode] = useState("stream");
  const [basemapMode, setBasemapMode] = useState("auto");
  const [showDomainBoxes, setShowDomainBoxes] = useState(true);
  const [opacity, setOpacity] = useState(0.84);
  const [activeHour, setActiveHour] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // State Pengaturan Visual Partikel Angin Ala Windy (Tersimpan di Browser User)
  const [particleSettings, setParticleSettings] = useState(
    loadSavedParticleSettings,
  );
  const [showParticleSettings, setShowParticleSettings] = useState(true);

  useEffect(() => {
    try {
      localStorage.setItem(
        "wrf-particle-settings",
        JSON.stringify(particleSettings),
      );
    } catch {
      // Abaikan jika storage browser penuh / mode privat ketat
    }
  }, [particleSettings]);

  const updateParticleSetting = (key, value) => {
    setParticleSettings((prev) => ({ ...prev, [key]: value }));
  };

  const resetParticleSettings = () => {
    setParticleSettings(DEFAULT_PARTICLE_SETTINGS);
  };

  // State Fullscreen Peta Spasial
  const mapCardRef = useRef(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsMapFullscreen(Boolean(document.fullscreenElement));
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !document.fullscreenElement) {
        setIsMapFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = isMapFullscreen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMapFullscreen]);

  const toggleMapFullscreen = async () => {
    const el = mapCardRef.current;
    if (!el) return;

    if (!isMapFullscreen) {
      setIsMapFullscreen(true);
      if (el.requestFullscreen) {
        try {
          await el.requestFullscreen();
        } catch {
          // Tetap jalan memakai mode CSS fixed fullscreen (misal di iOS Safari)
        }
      }
    } else {
      setIsMapFullscreen(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {
          // Abaikan jika sudah keluar dari native fullscreen
        }
      }
    }
  };

  // State Parallax Scroll
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("wrf-theme", theme);
  }, [theme]);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setScrollY(window.scrollY || 0);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Fetch data terbaru dari Supabase (hanya dipanggil setelah user lolos LoginGate)
  const fetchWrfData = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setDataReady(true);
      return;
    }
    setLoading(true);
    try {
      const { data: runs } = await supabase
        .from("wrf_runs")
        .select("*")
        .eq("status", "completed")
        .order("init_time_utc", { ascending: false })
        .limit(1);

      const latestRun = runs?.[0];
      if (!latestRun) {
        setRunInfo(null);
        return;
      }
      setRunInfo(latestRun);

      const prefix = latestRun.storage_prefix || "latest";
      const bust = latestRun.init_time_utc || Date.now();
      const baseStorage = `${SUPABASE_URL}/storage/v1/object/public/wrf-overlays/${prefix}`;

      let loadedManifest = null;
      try {
        const mRes = await fetch(
          `${baseStorage}/manifest.json?v=${encodeURIComponent(bust)}`,
        );
        if (mRes.ok) {
          loadedManifest = await mRes.json();
        }
      } catch {
        loadedManifest = null;
      }

      if (loadedManifest?.domains) {
        setManifest(loadedManifest);
        setIsMultiDomain(true);
        const defDom =
          loadedManifest.default_domain || `d0${latestRun.max_domain || 3}`;
        if (loadedManifest.domains[defDom]) setDomain(defDom);
      } else {
        setIsMultiDomain(false);
        try {
          const bRes = await fetch(
            `${baseStorage}/bounds.json?v=${encodeURIComponent(bust)}`,
          );
          if (bRes.ok) {
            const bJson = await bRes.json();
            const domKey = `d0${bJson.max_domain || 2}`;
            setManifest({
              domains: {
                ...FALLBACK_DOMAINS,
                [domKey]: {
                  bounds: bJson.bounds,
                  dx_km: domKey === "d03" ? 1 : 3,
                },
              },
            });
            setDomain(domKey);
          } else {
            setManifest({ domains: FALLBACK_DOMAINS });
          }
        } catch {
          setManifest({ domains: FALLBACK_DOMAINS });
        }
      }

      const [{ data: pts }, { data: snds }] = await Promise.all([
        supabase
          .from("point_forecasts")
          .select("*")
          .eq("run_id", latestRun.id)
          .order("forecast_hour", { ascending: true }),
        supabase
          .from("sounding_profiles")
          .select("*")
          .eq("run_id", latestRun.id)
          .order("pressure_hpa", { ascending: false }),
      ]);

      const safePts = pts || [];
      setAllPoints(safePts);
      setAllSoundings(snds || []);

      // Otomatis arahkan slider ke jam UTC terdekat saat ini di dalam jendela run aktif
      if (safePts.length) {
        const nowMs = Date.now();
        const nearest = safePts.reduce((best, r) =>
          Math.abs(new Date(r.valid_time_utc).getTime() - nowMs) <
          Math.abs(new Date(best.valid_time_utc).getTime() - nowMs)
            ? r
            : best,
        );
        setActiveHour(nearest.forecast_hour);
      }
    } finally {
      setLoading(false);
      setDataReady(true);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchWrfData();
    }
  }, [isAuthenticated, fetchWrfData]);

  const stationPoints = useMemo(
    () => allPoints.filter((r) => r.station_code === activeStation),
    [allPoints, activeStation],
  );

  const stationSoundings = useMemo(
    () => allSoundings.filter((r) => r.station_code === activeStation),
    [allSoundings, activeStation],
  );

  // Rentang jam dinamis (+00..+24, +06..+30, atau +12..+36)
  const minHour = useMemo(() => {
    if (manifest?.start_fhour != null) return Number(manifest.start_fhour);
    if (stationPoints.length) return stationPoints[0].forecast_hour;
    return 0;
  }, [manifest, stationPoints]);

  const maxHour = useMemo(() => {
    if (manifest?.end_fhour != null) return Number(manifest.end_fhour);
    if (stationPoints.length)
      return stationPoints[stationPoints.length - 1].forecast_hour;
    return 24;
  }, [manifest, stationPoints]);

  const scrubberTicks = useMemo(() => {
    const arr = [];
    for (let h = minHour; h <= maxHour; h += 3) arr.push(h);
    if (arr[arr.length - 1] !== maxHour) arr.push(maxHour);
    return arr;
  }, [minHour, maxHour]);

  // Animasi Play/Pause Timeline Peta mengikuti minHour..maxHour
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => {
      setActiveHour((h) => (h >= maxHour ? minHour : h + 1));
    }, 950);
    return () => clearInterval(id);
  }, [isPlaying, minHour, maxHour]);

  const currentRow = useMemo(
    () =>
      stationPoints.find((r) => r.forecast_hour === activeHour) ||
      stationPoints[0] ||
      null,
    [stationPoints, activeHour],
  );

  const activeParam =
    PARAM_GROUPS.find((p) => p.id === paramId) || PARAM_GROUPS[0];
  const activeLegendTicks =
    paramId === "wind" && String(windLevel) === "200" && activeParam.ticks200
      ? activeParam.ticks200
      : activeParam.ticks;

  const isParticleWind = paramId === "wind" && vectorMode === "particles";

  const layerFileId = resolveLayerFileId(
    paramId,
    rhLevel,
    windLevel,
    vectorMode,
  );
  const domainsMap = manifest?.domains || FALLBACK_DOMAINS;
  const activeBounds =
    domainsMap[domain]?.bounds || FALLBACK_DOMAINS.d03.bounds;

  const isLayerSupported = isMultiDomain || Boolean(activeParam.legacyKey);
  const unavailableReason = !isLayerSupported
    ? "Layer ini aktif otomatis setelah run WRF 3-domain terbaru selesai"
    : "";

  const overlayUrl = useMemo(() => {
    if (!SUPABASE_URL || !dataReady || !runInfo || !isLayerSupported) return "";
    return buildOverlayUrl({
      supabaseUrl: SUPABASE_URL,
      storagePrefix: runInfo.storage_prefix || "latest",
      isMultiDomain,
      domain,
      layerId: layerFileId,
      legacyKey: activeParam.legacyKey,
      fhour: activeHour,
      cacheTag: runInfo.init_time_utc || "",
    });
  }, [
    dataReady,
    runInfo,
    isLayerSupported,
    isMultiDomain,
    domain,
    layerFileId,
    activeParam,
    activeHour,
  ]);

  // Fallback halus ke layer Streamline apabila run aktif di Storage belum memiliki wind_*_clean.webp
  const fallbackOverlayUrl = useMemo(() => {
    if (
      !isParticleWind ||
      !SUPABASE_URL ||
      !dataReady ||
      !runInfo ||
      !isLayerSupported
    )
      return "";
    const streamId = resolveLayerFileId("wind", rhLevel, windLevel, "stream");
    return buildOverlayUrl({
      supabaseUrl: SUPABASE_URL,
      storagePrefix: runInfo.storage_prefix || "latest",
      isMultiDomain,
      domain,
      layerId: streamId,
      legacyKey: activeParam.legacyKey,
      fhour: activeHour,
      cacheTag: runInfo.init_time_utc || "",
    });
  }, [
    isParticleWind,
    dataReady,
    runInfo,
    isLayerSupported,
    isMultiDomain,
    domain,
    rhLevel,
    windLevel,
    activeParam,
    activeHour,
  ]);

  const windUvUrl = useMemo(() => {
    if (
      !isParticleWind ||
      !SUPABASE_URL ||
      !dataReady ||
      !runInfo ||
      !isMultiDomain
    )
      return "";
    return buildWindUvUrl({
      supabaseUrl: SUPABASE_URL,
      storagePrefix: runInfo.storage_prefix || "latest",
      isMultiDomain,
      domain,
      fhour: activeHour,
      cacheTag: runInfo.init_time_utc || "",
    });
  }, [isParticleWind, dataReady, runInfo, isMultiDomain, domain, activeHour]);

  const stationMeta = STATIONS[activeStation];
  const clampedHeroScroll = Math.min(scrollY, 360);

  if (!isAuthenticated) {
    return <LoginGate onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="app-root">
      {/* ================= STICKY TOP NAVBAR (2 MENU) ================= */}
      <header className="top-nav">
        <div className="top-nav-inner">
          <div className="brand-block">
            <div className="brand-mark mono">WRF</div>
            <div>
              <div className="brand-title">Samarinda & APT Pranoto (WALS)</div>
              <div className="brand-sub mono">
                WRF-ARW v4 · Nested 9km / 3km / 1km · ©️ 2026 Fatuh Hidayatullah
              </div>
            </div>
          </div>

          <nav className="primary-tabs" aria-label="Menu Utama">
            <button
              type="button"
              className={
                activeMenu === "dashboard" ? "nav-tab active" : "nav-tab"
              }
              onClick={() => setActiveMenu("dashboard")}
            >
              <LayoutDashboard size={15} />
              Dashboard
            </button>
            <button
              type="button"
              className={
                activeMenu === "picture" ? "nav-tab active" : "nav-tab"
              }
              onClick={() => setActiveMenu("picture")}
            >
              <Grid size={15} />
              Picture
            </button>
          </nav>

          <div className="nav-controls">
            <div className="seg-group">
              {Object.values(STATIONS).map((st) => (
                <button
                  key={st.code}
                  type="button"
                  className={
                    activeStation === st.code ? "seg-btn active" : "seg-btn"
                  }
                  onClick={() => setActiveStation(st.code)}
                >
                  {st.short}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={fetchWrfData}
              title="Muat Ulang Data"
            >
              <RefreshCw size={15} />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title="Ganti Mode Terang / Gelap"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={handleLogout}
              title="Keluar Sesi Login"
              aria-label="Keluar Sesi Login"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* ================= HEADER DATA OPERASIONAL ================= */}
      <section className="parallax-hero">
        <div
          className="hero-inner"
          style={{
            transform: `translate3d(0, ${clampedHeroScroll * -0.05}px, 0)`,
          }}
        >
          <div className="hero-top-meta mono">
            <div className="status-strip">
              <span className="live-badge">
                <span className="live-dot" />
                {runInfo
                  ? `INIT ${formatValidTime(runInfo.init_time_utc, false)}`
                  : loading
                    ? "MEMUAT RUN..."
                    : "BELUM ADA DATA"}
              </span>
              <span>
                Domain Aktif: {domain.toUpperCase()} ({DOMAIN_META[domain]?.res}
                )
              </span>
            </div>
            <div className="status-strip">
              <span>
                Koordinat {stationMeta.short}:{" "}
                {Math.abs(stationMeta.lat).toFixed(4)}°LS,{" "}
                {stationMeta.lon.toFixed(4)}°BT
              </span>
            </div>
          </div>

          <div className="hero-headline-row">
            <div>
              <h1>
                {stationMeta.name} — Prakiraan Jam +
                {String(activeHour).padStart(2, "0")}j
              </h1>
              <p className="mono">
                Valid:{" "}
                {currentRow
                  ? formatValidTime(currentRow.valid_time_utc, useWita)
                  : "—"}{" "}
                · {stationMeta.subtitle}
              </p>
            </div>
          </div>

          {/* Strip Instrumen Utama */}
          <div className="metrics-ribbon">
            <div className="metric-tile">
              <div className="metric-label">Suhu & Titik Embun</div>
              <div className="metric-value mono">
                {currentRow?.temp_2m_c?.toFixed(1) ?? "—"}°C
              </div>
              <div className="metric-sub mono">
                Td {currentRow?.td_2m_c?.toFixed(1) ?? "—"}°C · RH{" "}
                {currentRow?.rh_2m_pct?.toFixed(0) ?? "—"}%
              </div>
            </div>

            <div className="metric-tile">
              <div className="metric-label">Angin Permukaan 10m</div>
              <div className="metric-value mono">
                {degToCompass(currentRow?.wdir_10m_deg)}{" "}
                {currentRow?.wspd_10m_kt?.toFixed(1) ?? "—"} kt
              </div>
              <div className="metric-sub mono">
                Arah {currentRow?.wdir_10m_deg?.toFixed(0) ?? "—"}° · Gust{" "}
                {currentRow?.wgust_10m_kt?.toFixed(1) ?? "—"} kt
              </div>
            </div>

            <div className="metric-tile">
              <div className="metric-label">Presipitasi & Radar</div>
              <div className="metric-value mono">
                {currentRow?.rain_1h_mm?.toFixed(1) ?? "0.0"} mm/j
              </div>
              <div className="metric-sub mono">
                Total {currentRow?.rain_acc_mm?.toFixed(1) ?? "0.0"} mm ·{" "}
                {currentRow?.mdbz?.toFixed(0) ?? "—"} dBZ
              </div>
            </div>

            {stationMeta.rwyHdg != null ? (
              <div className="metric-tile">
                <div className="metric-label">Komponen RWY 04/22</div>
                <div className="metric-value mono">
                  CW {currentRow?.rwy_crosswind_kt?.toFixed(1) ?? "—"} kt
                </div>
                <div className="metric-sub mono">
                  {Number(currentRow?.rwy_headwind_kt ?? 0) >= 0
                    ? "Headwind"
                    : "Tailwind"}{" "}
                  {Math.abs(Number(currentRow?.rwy_headwind_kt ?? 0)).toFixed(
                    1,
                  )}{" "}
                  kt
                </div>
              </div>
            ) : (
              <div className="metric-tile">
                <div className="metric-label">Tekanan & Uap Air</div>
                <div className="metric-value mono">
                  {currentRow?.mslp_hpa?.toFixed(1) ?? "—"} hPa
                </div>
                <div className="metric-sub mono">
                  PWAT {currentRow?.pwat_mm?.toFixed(1) ?? "—"} mm
                </div>
              </div>
            )}

            <div className="metric-tile">
              <div className="metric-label">Labilitas Konvektif</div>
              <div className="metric-value mono">
                {currentRow?.mcape_jkg?.toFixed(0) ?? "0"} J/kg
              </div>
              <div className="metric-sub mono">
                CIN {currentRow?.mcin_jkg?.toFixed(0) ?? "0"} · LI{" "}
                {currentRow?.lifted_index?.toFixed(1) ?? "—"} · KI{" "}
                {currentRow?.k_index?.toFixed(0) ?? "—"}
              </div>
            </div>

            <div className="metric-tile">
              <div className="metric-label">Kabut, Plafon & Shear</div>
              <div className="metric-value mono">
                <span
                  className={`risk-tag risk-${currentRow?.fog_risk || "LOW"}`}
                >
                  {currentRow?.fog_risk || "LOW"}
                </span>
              </div>
              <div className="metric-sub mono">
                LCL{" "}
                {currentRow?.lcl_ft
                  ? `${Math.round(currentRow.lcl_ft)} ft`
                  : "—"}{" "}
                · LLWS {currentRow?.llws_kt?.toFixed(0) ?? "—"} kt
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= ISI HALAMAN BERDASARKAN 2 MENU ================= */}
      <main className="main-shell">
        {activeMenu === "dashboard" ? (
          <>
            {/* 1. PETA SPASIAL MULTI-DOMAIN */}
            <section className="parallax-section">
              <div className="section-header">
                <h2>Peta Spasial Multi-Domain (D01 – D03)</h2>
              </div>

              <div
                ref={mapCardRef}
                className={
                  isMapFullscreen ? "map-card is-fullscreen" : "map-card"
                }
              >
                <div className="map-top-controls">
                  <div className="seg-group">
                    {["d01", "d02", "d03"].map((d) => (
                      <button
                        key={d}
                        type="button"
                        className={domain === d ? "seg-btn active" : "seg-btn"}
                        onClick={() => setDomain(d)}
                      >
                        {DOMAIN_META[d].label} ({DOMAIN_META[d].res})
                      </button>
                    ))}
                  </div>

                  <div className="nav-controls">
                    <div className="seg-group">
                      {[
                        { id: "auto", label: "Canvas" },
                        { id: "osm", label: "OSM" },
                        { id: "satellite", label: "Satelit" },
                      ].map((bm) => (
                        <button
                          key={bm.id}
                          type="button"
                          className={
                            basemapMode === bm.id ? "seg-btn active" : "seg-btn"
                          }
                          onClick={() => setBasemapMode(bm.id)}
                        >
                          {bm.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className={
                        showDomainBoxes ? "mini-pill active" : "mini-pill"
                      }
                      onClick={() => setShowDomainBoxes((v) => !v)}
                    >
                      Batas Nest
                    </button>

                    <label className="sublevel-strip mono">
                      Opasitas
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={opacity}
                        onChange={(e) => setOpacity(Number(e.target.value))}
                        style={{ width: 76 }}
                      />
                    </label>

                    <button
                      type="button"
                      className="icon-btn"
                      onClick={toggleMapFullscreen}
                      title={
                        isMapFullscreen
                          ? "Keluar Layar Penuh (Esc)"
                          : "Layar Penuh"
                      }
                      aria-label={
                        isMapFullscreen ? "Keluar Layar Penuh" : "Layar Penuh"
                      }
                    >
                      {isMapFullscreen ? (
                        <Minimize2 size={16} />
                      ) : (
                        <Maximize2 size={16} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Daftar Parameter + Sub-kontrol Level Tekanan & Mode Angin */}
                <div className="map-layer-controls">
                  <div className="param-pills">
                    {PARAM_GROUPS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={
                          paramId === p.id ? "param-pill active" : "param-pill"
                        }
                        onClick={() => setParamId(p.id)}
                      >
                        {p.short}
                      </button>
                    ))}
                  </div>

                  {paramId === "rh" && (
                    <div className="sublevel-strip mono">
                      <span>Lapisan:</span>
                      {activeParam.hasLevels.map((lv) => (
                        <button
                          key={lv}
                          type="button"
                          className={
                            rhLevel === lv ? "mini-pill active" : "mini-pill"
                          }
                          onClick={() => setRhLevel(lv)}
                        >
                          {lv} hPa
                        </button>
                      ))}
                    </div>
                  )}

                  {paramId === "wind" && (
                    <div className="sublevel-strip mono">
                      {activeParam.hasLevels.map((lv) => (
                        <button
                          key={lv}
                          type="button"
                          className={
                            windLevel === lv ? "mini-pill active" : "mini-pill"
                          }
                          onClick={() => setWindLevel(lv)}
                        >
                          {lv === "10m" ? "10m" : `${lv}`}
                        </button>
                      ))}
                      <div className="seg-group">
                        <button
                          type="button"
                          className={
                            vectorMode === "stream"
                              ? "seg-btn active"
                              : "seg-btn"
                          }
                          onClick={() => setVectorMode("stream")}
                        >
                          Streamline
                        </button>
                        <button
                          type="button"
                          className={
                            vectorMode === "barbs"
                              ? "seg-btn active"
                              : "seg-btn"
                          }
                          onClick={() => setVectorMode("barbs")}
                        >
                          Wind Barbs
                        </button>
                        <button
                          type="button"
                          className={
                            vectorMode === "particles"
                              ? "seg-btn active"
                              : "seg-btn"
                          }
                          onClick={() => setVectorMode("particles")}
                          title="Animasi aliran partikel angin interaktif ala Windy"
                        >
                          Partikel
                        </button>
                      </div>

                      {vectorMode === "particles" && (
                        <button
                          type="button"
                          className={
                            showParticleSettings
                              ? "mini-pill pt-toggle-btn active"
                              : "mini-pill pt-toggle-btn"
                          }
                          onClick={() => setShowParticleSettings((v) => !v)}
                          title="Tampilkan / sembunyikan pengaturan visual partikel angin"
                        >
                          <SlidersHorizontal size={12} />
                          Atur Visual
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Panel Pengaturan Visual Partikel Angin Ala Windy (Khusus Mode Partikel) */}
                {isParticleWind && showParticleSettings && (
                  <div className="particle-tuning-bar mono">
                    <div className="pt-ctrl-item">
                      <div className="pt-ctrl-head">
                        <span>Kecepatan</span>
                        <strong>{particleSettings.speed.toFixed(1)}×</strong>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.5}
                        step={0.1}
                        value={particleSettings.speed}
                        onChange={(e) =>
                          updateParticleSetting("speed", Number(e.target.value))
                        }
                      />
                    </div>

                    <div className="pt-ctrl-item">
                      <div className="pt-ctrl-head">
                        <span>Kerapatan</span>
                        <strong>{particleSettings.density.toFixed(1)}×</strong>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.2}
                        step={0.1}
                        value={particleSettings.density}
                        onChange={(e) =>
                          updateParticleSetting(
                            "density",
                            Number(e.target.value),
                          )
                        }
                      />
                    </div>

                    <div className="pt-ctrl-item">
                      <div className="pt-ctrl-head">
                        <span>Ketebalan</span>
                        <strong>
                          {particleSettings.thickness.toFixed(1)} px
                        </strong>
                      </div>
                      <input
                        type="range"
                        min={1.2}
                        max={5.0}
                        step={0.2}
                        value={particleSettings.thickness}
                        onChange={(e) =>
                          updateParticleSetting(
                            "thickness",
                            Number(e.target.value),
                          )
                        }
                      />
                    </div>

                    <div className="pt-ctrl-item">
                      <div className="pt-ctrl-head">
                        <span>Panjang Ekor</span>
                        <strong>{particleSettings.trail.toFixed(2)}s</strong>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={1.1}
                        step={0.05}
                        value={particleSettings.trail}
                        onChange={(e) =>
                          updateParticleSetting("trail", Number(e.target.value))
                        }
                      />
                    </div>

                    <div className="pt-ctrl-item">
                      <div className="pt-ctrl-head">
                        <span>Kecerahan</span>
                        <strong>
                          {Math.round(particleSettings.brightness * 100)}%
                        </strong>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={0.95}
                        step={0.05}
                        value={particleSettings.brightness}
                        onChange={(e) =>
                          updateParticleSetting(
                            "brightness",
                            Number(e.target.value),
                          )
                        }
                      />
                    </div>

                    <div className="pt-ctrl-actions">
                      <div className="seg-group">
                        <button
                          type="button"
                          className={
                            particleSettings.lineCap === "butt"
                              ? "seg-btn active"
                              : "seg-btn"
                          }
                          onClick={() =>
                            updateParticleSetting("lineCap", "butt")
                          }
                          title="Ujung pita tegas ala Windy"
                        >
                          Pita
                        </button>
                        <button
                          type="button"
                          className={
                            particleSettings.lineCap === "round"
                              ? "seg-btn active"
                              : "seg-btn"
                          }
                          onClick={() =>
                            updateParticleSetting("lineCap", "round")
                          }
                          title="Ujung ekor membulat halus"
                        >
                          Bulat
                        </button>
                      </div>

                      <button
                        type="button"
                        className="mini-pill pt-reset-btn"
                        onClick={resetParticleSettings}
                        title="Kembalikan ke setelan standar Windy"
                      >
                        <RotateCcw size={12} />
                        Reset
                      </button>
                    </div>
                  </div>
                )}

                <div className="map-viewport-wrap">
                  <WrfMap
                    theme={theme}
                    basemapMode={basemapMode}
                    overlayUrl={overlayUrl}
                    fallbackOverlayUrl={fallbackOverlayUrl}
                    unavailableReason={unavailableReason}
                    activeBounds={activeBounds}
                    allDomains={domainsMap}
                    activeDomain={domain}
                    showDomainBoxes={showDomainBoxes}
                    opacity={opacity}
                    activeStation={activeStation}
                    onSelectStation={setActiveStation}
                    isFullscreen={isMapFullscreen}
                    isParticleMode={isParticleWind}
                    windLevel={windLevel}
                    windUvUrl={windUvUrl}
                    particleSettings={particleSettings}
                  />

                  {/* Legenda Peta: Diskrit 2 Kategori (Potensi Awan) atau Colorbar Kontinu */}
                  <div className="map-legend-float">
                    <div className="legend-title-row">
                      <span>
                        {activeParam.label}
                        {paramId === "rh" ? ` (${rhLevel} hPa)` : ""}
                        {paramId === "wind"
                          ? ` (${windLevel === "10m" ? "10m" : `${windLevel} hPa`})`
                          : ""}
                      </span>
                      <span className="mono">
                        {activeParam.discreteLegend
                          ? `Grid ${DOMAIN_META[domain]?.res}`
                          : activeParam.unit}
                      </span>
                    </div>

                    {activeParam.discreteLegend ? (
                      <div className="discrete-legend-list">
                        {activeParam.discreteLegend.map((item) => (
                          <div
                            key={item.label}
                            className="discrete-legend-item"
                          >
                            <span
                              className="discrete-swatch"
                              style={{ backgroundColor: item.color }}
                            />
                            <span>{item.label}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        <div
                          className="legend-bar"
                          style={{
                            background: `linear-gradient(to right, ${activeParam.stops.join(", ")})`,
                          }}
                        />
                        <div className="legend-ticks mono">
                          {activeLegendTicks.map((t) => (
                            <span key={t}>{t}</span>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Scrubber Jam Dinamis (+00..+24, +06..+30, atau +12..+36) */}
                <div className="timeline-bar">
                  <button
                    type="button"
                    className="play-btn"
                    onClick={() => setIsPlaying((p) => !p)}
                  >
                    {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                    {isPlaying ? "Jeda" : "Putar"}
                  </button>

                  <div className="scrubber-wrap">
                    <input
                      type="range"
                      min={minHour}
                      max={maxHour}
                      step={1}
                      value={activeHour}
                      onChange={(e) => {
                        setIsPlaying(false);
                        setActiveHour(Number(e.target.value));
                      }}
                    />
                    <div className="scrubber-ticks mono">
                      {scrubberTicks.map((h) => (
                        <span key={h}>+{String(h).padStart(2, "0")}j</span>
                      ))}
                    </div>
                  </div>

                  <div
                    className="mono"
                    style={{ fontSize: "0.78rem", fontWeight: 600 }}
                  >
                    +{String(activeHour).padStart(2, "0")}j ·{" "}
                    {currentRow
                      ? formatValidTime(currentRow.valid_time_utc, useWita)
                      : "—"}
                  </div>
                </div>
              </div>
            </section>

            {/* 2. TREN PARAMETER & REKAP EKSTREM 24 JAM (8 PANEL) */}
            <section
              className="parallax-section"
              style={{
                transform: `translate3d(0, ${Math.max(0, (scrollY - 350) * -0.02)}px, 0)`,
              }}
            >
              <div className="section-header">
                <h2>Tren Parameter & Ekstrem 24 Jam — {stationMeta.name}</h2>
              </div>

              <AllTrendsGrid
                rows={stationPoints}
                activeHour={activeHour}
                onSelectHour={(fh) => setActiveHour(fh)}
                useWita={useWita}
                stationCode={stationMeta.short}
              />
            </section>

            {/* 3. PROFIL VERTIKAL SOUNDING & DIAGRAM WINDROSE (SATU HALAMAN) */}
            <section className="parallax-section">
              <div className="section-header">
                <h2>Profil Vertikal Atmosfer & Distribusi Angin (Windrose)</h2>
              </div>

              <div className="diagnostics-row">
                <SoundingDiagram
                  soundingRows={stationSoundings}
                  pointRows={stationPoints}
                  activeHour={activeHour}
                  onSelectHour={(fh) => setActiveHour(fh)}
                />

                <WindroseDiagram
                  pointRows={stationPoints}
                  station={stationMeta}
                />
              </div>
            </section>
          </>
        ) : (
          /* ================= MENU 2: PICTURE-BY-PICTURE ================= */
          <PictureGrid
            supabaseUrl={SUPABASE_URL}
            storagePrefix={runInfo?.storage_prefix || "latest"}
            isMultiDomain={isMultiDomain}
            domainsInfo={domainsMap}
            pointRows={stationPoints}
            minHour={minHour}
            maxHour={maxHour}
            opacity={opacity}
            onChangeOpacity={setOpacity}
            useWita={useWita}
            theme={theme}
            cacheTag={runInfo?.init_time_utc || ""}
          />
        )}
      </main>
    </div>
  );
}
