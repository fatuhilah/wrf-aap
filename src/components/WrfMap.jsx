import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { STATIONS, degToCompass } from "../constants/wrfConfig";

// Nilai standar partikel ala Windy (dikalikan/disesuaikan live oleh slider user)
const BASE_PARTICLE_CONFIG = {
  areaPerParticlePx: 2100,
  minParticles: 160,
  maxParticles: 480,
  baseSpeedPx: 12,
  speedPerKt: 1.75,
  maxSpeedPx: 68,
  minVisibleKt: 0.35,
  lineWidthBase: 2.8,
  lineWidthStrong: 3.5,
  trailDurationSec: 0.55,
  lineCap: "butt",
  baseAlpha: 0.62,
  maxAlphaBoost: 0.28,
  minLifeSec: 1.7,
  maxLifeSec: 2.9,
};

function resolveParticleConfig(settings) {
  if (!settings) return BASE_PARTICLE_CONFIG;
  const speedMul = Math.max(0.2, Number(settings.speed ?? 1.0));
  const densityMul = Math.max(0.2, Number(settings.density ?? 1.0));
  const thickness = Math.max(0.8, Number(settings.thickness ?? 2.8));
  const trailSec = Math.max(0.12, Number(settings.trail ?? 0.55));
  const baseAlpha = Math.min(
    0.95,
    Math.max(0.15, Number(settings.brightness ?? 0.62)),
  );
  const lineCap = settings.lineCap === "round" ? "round" : "butt";

  return {
    areaPerParticlePx: Math.max(
      750,
      Math.round(BASE_PARTICLE_CONFIG.areaPerParticlePx / densityMul),
    ),
    minParticles: Math.round(BASE_PARTICLE_CONFIG.minParticles * densityMul),
    maxParticles: Math.min(
      960,
      Math.round(BASE_PARTICLE_CONFIG.maxParticles * densityMul),
    ),
    baseSpeedPx: BASE_PARTICLE_CONFIG.baseSpeedPx * speedMul,
    speedPerKt: BASE_PARTICLE_CONFIG.speedPerKt * speedMul,
    maxSpeedPx: BASE_PARTICLE_CONFIG.maxSpeedPx * speedMul,
    minVisibleKt: BASE_PARTICLE_CONFIG.minVisibleKt,
    lineWidthBase: thickness,
    lineWidthStrong: Number((thickness * 1.25).toFixed(2)),
    trailDurationSec: trailSec,
    lineCap,
    baseAlpha,
    maxAlphaBoost: Math.min(0.3, Math.max(0.04, 0.96 - baseAlpha)),
    minLifeSec: BASE_PARTICLE_CONFIG.minLifeSec,
    maxLifeSec: BASE_PARTICLE_CONFIG.maxLifeSec,
  };
}

const TILE_LAYERS = {
  light: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    refUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    attr: "&copy; Esri",
  },
  dark: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    refUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    attr: "&copy; Esri",
  },
  osm: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    refUrl: null,
    attr: "&copy; OpenStreetMap contributors",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    refUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    attr: "&copy; Esri World Imagery",
  },
};

// Geometri RWY 04/22 WALS — 044.4° / 224.4° True (AIP AD 2 WALS)
const WALS_RWY_CENTER = [-0.37405, 117.24965];
const WALS_RWY_TRUE_HDG = 44.4;
const WALS_RWY_LEN_M = 2250;
const WALS_APP_EXT_M = 2000;

function offsetLatLon(lat, lon, distM, bearingDeg) {
  const rad = (bearingDeg * Math.PI) / 180;
  const latRad = (lat * Math.PI) / 180;
  const dLat = (distM * Math.cos(rad)) / 111320;
  const dLon = (distM * Math.sin(rad)) / (111320 * Math.cos(latRad));
  return [lat + dLat, lon + dLon];
}

function mercatorY(latDeg) {
  const clamped = Math.max(-85, Math.min(85, latDeg));
  return Math.log(Math.tan(Math.PI * 0.25 + (clamped * Math.PI) / 360));
}

function sampleWindBilinear(gridMeta, levelData, lat, lon) {
  if (!gridMeta || !levelData) return null;
  const { nx, ny, bounds } = gridMeta;
  if (nx < 2 || ny < 2 || !bounds) return null;

  const [[latMin, lonMin], [latMax, lonMax]] = bounds;
  if (lat < latMin || lat > latMax || lon < lonMin || lon > lonMax) return null;

  const fx = ((lon - lonMin) / (lonMax - lonMin)) * (nx - 1);
  const fy = ((lat - latMin) / (latMax - latMin)) * (ny - 1);

  const i0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
  const j0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
  const tx = fx - i0;
  const ty = fy - j0;

  const idx00 = j0 * nx + i0;
  const idx10 = idx00 + 1;
  const idx01 = (j0 + 1) * nx + i0;
  const idx11 = idx01 + 1;

  const { u: uArr, v: vArr } = levelData;
  const u =
    (1 - ty) * ((1 - tx) * uArr[idx00] + tx * uArr[idx10]) +
    ty * ((1 - tx) * uArr[idx01] + tx * uArr[idx11]);
  const v =
    (1 - ty) * ((1 - tx) * vArr[idx00] + tx * vArr[idx10]) +
    ty * ((1 - tx) * vArr[idx01] + tx * vArr[idx11]);

  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  return [u, v];
}

export default function WrfMap({
  theme,
  basemapMode,
  overlayUrl,
  fallbackOverlayUrl = "",
  unavailableReason,
  activeBounds,
  allDomains,
  activeDomain,
  showDomainBoxes,
  opacity,
  activeStation,
  onSelectStation,
  isFullscreen = false,
  isParticleMode = false,
  windLevel = "10m",
  windUvUrl = "",
  particleSettings = null,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const baseGroupRef = useRef(null);
  const overlayRef = useRef(null);
  const particleCanvasRef = useRef(null);
  const domainBoxesRef = useRef(null);
  const markersRef = useRef({});
  const prevDomainRef = useRef(null);
  const opacityRef = useRef(opacity);
  const particleCfgRef = useRef(resolveParticleConfig(particleSettings));
  const onSelectStationRef = useRef(onSelectStation);
  const isZoomingRef = useRef(false);

  // Cache data vektor JSON agar pergantian level tekanan / animasi Play instan (0ms)
  const uvCacheRef = useRef(new Map());
  const activeFieldRef = useRef(null);

  const [imgStatus, setImgStatus] = useState("idle"); // "idle" | "loading" | "ok" | "error"
  const [uvStatus, setUvStatus] = useState("idle"); // "idle" | "loading" | "ok" | "missing"
  const [uvTick, setUvTick] = useState(0);
  const [spotWind, setSpotWind] = useState(null);

  opacityRef.current = opacity;
  particleCfgRef.current = resolveParticleConfig(particleSettings);
  onSelectStationRef.current = onSelectStation;

  // 1. Inisialisasi Peta, Panes, Canvas Partikel, Garis Runway 04/22 (44.4° True), & Marker WALS/SMD
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-0.44, 117.2],
      zoom: 10,
      zoomControl: false,
      attributionControl: true,
    });
    L.control.zoom({ position: "bottomright" }).addTo(map);

    const wrfPane = map.createPane("wrfOverlayPane");
    wrfPane.style.zIndex = "350";
    wrfPane.style.pointerEvents = "none";

    // Pane khusus animasi partikel: di atas raster warna (350), di bawah garis RWY (400), label kota (430), & pin stasiun (600)
    const particlePane = map.createPane("wrfParticlePane");
    particlePane.style.zIndex = "390";
    particlePane.style.pointerEvents = "none";

    const pCanvas = L.DomUtil.create(
      "canvas",
      "wrf-particle-canvas",
      particlePane,
    );
    pCanvas.style.position = "absolute";
    pCanvas.style.top = "0";
    pCanvas.style.left = "0";
    pCanvas.style.pointerEvents = "none";
    particleCanvasRef.current = pCanvas;

    const labelsPane = map.createPane("labelsPane");
    labelsPane.style.zIndex = "430";
    labelsPane.style.pointerEvents = "none";

    baseGroupRef.current = L.layerGroup().addTo(map);
    domainBoxesRef.current = L.layerGroup().addTo(map);

    // Garis pendekatan & sumbu Runway 04/22 WALS (044.4°–224.4° True)
    const halfRwy = WALS_RWY_LEN_M / 2;
    const totalHalf = halfRwy + WALS_APP_EXT_M;

    const rwy04Thr = offsetLatLon(
      WALS_RWY_CENTER[0],
      WALS_RWY_CENTER[1],
      halfRwy,
      WALS_RWY_TRUE_HDG + 180,
    );
    const rwy22Thr = offsetLatLon(
      WALS_RWY_CENTER[0],
      WALS_RWY_CENTER[1],
      halfRwy,
      WALS_RWY_TRUE_HDG,
    );
    const app04 = offsetLatLon(
      WALS_RWY_CENTER[0],
      WALS_RWY_CENTER[1],
      totalHalf,
      WALS_RWY_TRUE_HDG + 180,
    );
    const app22 = offsetLatLon(
      WALS_RWY_CENTER[0],
      WALS_RWY_CENTER[1],
      totalHalf,
      WALS_RWY_TRUE_HDG,
    );

    L.polyline([app04, app22], {
      color: "#0284c7",
      weight: 2,
      dashArray: "5,4",
      opacity: 0.9,
    })
      .bindTooltip("Approach RWY 04/22 (044.4°–224.4° True)", { sticky: true })
      .addTo(map);

    L.polyline([rwy04Thr, rwy22Thr], {
      color: "#0284c7",
      weight: 3,
      opacity: 0.95,
    })
      .bindTooltip("RWY 04/22 WALS · 044.4°/224.4° True", { sticky: true })
      .addTo(map);

    // Marker Stasiun Interaktif (WALS & SMD)
    Object.values(STATIONS).forEach((st) => {
      const marker = L.marker([st.lat, st.lon], {
        icon: createStationIcon(st, st.code === activeStation),
        zIndexOffset: 1000,
      })
        .addTo(map)
        .on("click", () => onSelectStationRef.current?.(st.code));
      markersRef.current[st.code] = marker;
    });

    const onZoomStart = () => {
      isZoomingRef.current = true;
      const ctx = pCanvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, pCanvas.width, pCanvas.height);
    };
    const onZoomEnd = () => {
      isZoomingRef.current = false;
    };

    const onMouseMove = (e) => {
      const active = activeFieldRef.current;
      if (!active?.grid || !active?.level) {
        setSpotWind((prev) => (prev ? null : prev));
        return;
      }
      const uv = sampleWindBilinear(
        active.grid,
        active.level,
        e.latlng.lat,
        e.latlng.lng,
      );
      if (!uv) {
        setSpotWind((prev) => (prev ? null : prev));
        return;
      }
      const [u, v] = uv;
      const spd = Math.hypot(u, v);
      const deg =
        (((270 - (Math.atan2(v, u) * 180) / Math.PI) % 360) + 360) % 360;
      setSpotWind({
        spd,
        deg,
        compass: spd < 1.0 ? "CALM" : degToCompass(deg),
        lat: e.latlng.lat,
        lon: e.latlng.lng,
      });
    };

    const onMouseOut = () => {
      setSpotWind(null);
    };

    map.on("zoomstart", onZoomStart);
    map.on("zoomend", onZoomEnd);
    map.on("mousemove", onMouseMove);
    map.on("mouseout", onMouseOut);

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.off("zoomstart", onZoomStart);
      map.off("zoomend", onZoomEnd);
      map.off("mousemove", onMouseMove);
      map.off("mouseout", onMouseOut);
      map.remove();
      mapRef.current = null;
      baseGroupRef.current = null;
      overlayRef.current = null;
      particleCanvasRef.current = null;
      domainBoxesRef.current = null;
      markersRef.current = {};
      prevDomainRef.current = null;
    };
  }, []);

  // 2. Highlight Marker Stasiun Aktif
  useEffect(() => {
    Object.values(STATIONS).forEach((st) => {
      const m = markersRef.current[st.code];
      if (m) m.setIcon(createStationIcon(st, st.code === activeStation));
    });
  }, [activeStation]);

  // 3. Ganti Basemap (Gratis Tanpa API Key)
  useEffect(() => {
    const group = baseGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const key =
      basemapMode === "auto"
        ? theme === "dark"
          ? "dark"
          : "light"
        : basemapMode;
    const cfg = TILE_LAYERS[key] || TILE_LAYERS.light;

    L.tileLayer(cfg.url, {
      attribution: cfg.attr,
      maxZoom: 17,
    }).addTo(group);

    if (cfg.refUrl) {
      L.tileLayer(cfg.refUrl, {
        maxZoom: 17,
        pane: "labelsPane",
        opacity: 0.88,
      }).addTo(group);
    }
  }, [theme, basemapMode]);

  // 4. Preload & Render Overlay WRF (Dengan Fallback Halus ke Streamline bila clean belum ada)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (activeBounds && prevDomainRef.current !== activeDomain) {
      prevDomainRef.current = activeDomain;
      map.flyToBounds(activeBounds, { padding: [22, 22], duration: 0.5 });
    }

    if (!activeBounds || !overlayUrl) {
      if (overlayRef.current) {
        map.removeLayer(overlayRef.current);
        overlayRef.current = null;
      }
      setImgStatus("idle");
      return;
    }

    let cancelled = false;
    setImgStatus("loading");

    const mountOverlay = (validUrl) => {
      if (cancelled || !mapRef.current) return;
      if (overlayRef.current) {
        mapRef.current.removeLayer(overlayRef.current);
      }
      overlayRef.current = L.imageOverlay(validUrl, activeBounds, {
        opacity: opacityRef.current,
        interactive: false,
        pane: "wrfOverlayPane",
      }).addTo(mapRef.current);
      setImgStatus("ok");
    };

    const loader = new Image();
    loader.onload = () => mountOverlay(overlayUrl);

    loader.onerror = () => {
      if (cancelled || !mapRef.current) return;
      if (fallbackOverlayUrl && fallbackOverlayUrl !== overlayUrl) {
        const fbLoader = new Image();
        fbLoader.onload = () => mountOverlay(fallbackOverlayUrl);
        fbLoader.onerror = () => {
          if (cancelled || !mapRef.current) return;
          if (overlayRef.current) {
            mapRef.current.removeLayer(overlayRef.current);
            overlayRef.current = null;
          }
          setImgStatus("error");
        };
        fbLoader.src = fallbackOverlayUrl;
        return;
      }
      if (overlayRef.current) {
        mapRef.current.removeLayer(overlayRef.current);
        overlayRef.current = null;
      }
      setImgStatus("error");
    };

    loader.src = overlayUrl;

    return () => {
      cancelled = true;
    };
  }, [overlayUrl, fallbackOverlayUrl, activeBounds, activeDomain]);

  // 5. Update Opasitas Live
  useEffect(() => {
    if (overlayRef.current) {
      overlayRef.current.setOpacity(opacity);
    }
  }, [opacity]);

  const activeBoundsRef = useRef(activeBounds);
  activeBoundsRef.current = activeBounds;

  // Auto-fit zoom & ukuran kanvas saat masuk/keluar mode fullscreen
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = setTimeout(() => {
      map.invalidateSize({ animate: false });
      if (activeBoundsRef.current) {
        map.fitBounds(activeBoundsRef.current, {
          padding: [16, 16],
          animate: true,
        });
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [isFullscreen]);

  // 6. Kotak Batas Domain Nesting (D01 / D02 / D03)
  useEffect(() => {
    const group = domainBoxesRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showDomainBoxes || !allDomains) return;

    const colors = { d01: "#64748b", d02: "#0284c7", d03: "#d97706" };
    Object.entries(allDomains).forEach(([domKey, info]) => {
      if (!info?.bounds) return;
      const isCurrent = domKey === activeDomain;
      L.rectangle(info.bounds, {
        color: colors[domKey] || "#0284c7",
        weight: isCurrent ? 1.8 : 1.1,
        dashArray: isCurrent ? null : "5,4",
        fill: false,
        interactive: false,
      }).addTo(group);
    });
  }, [allDomains, activeDomain, showDomainBoxes]);

  // 7. Fetch & Cache Matriks Vektor Angin (wind_uv_f*.json) untuk Mode Partikel
  useEffect(() => {
    if (!isParticleMode || !windUvUrl) {
      activeFieldRef.current = null;
      setUvStatus("idle");
      setSpotWind(null);
      return;
    }

    const lvlKey =
      !windLevel || windLevel === "10m" ? "10m" : String(windLevel);

    if (uvCacheRef.current.has(windUvUrl)) {
      const cached = uvCacheRef.current.get(windUvUrl);
      activeFieldRef.current = {
        grid: cached,
        level: cached.levels?.[lvlKey] || cached.levels?.["10m"] || null,
      };
      setUvStatus("ok");
      setUvTick((t) => t + 1);
      return;
    }

    let cancelled = false;
    setUvStatus("loading");

    fetch(windUvUrl)
      .then((res) => {
        if (!res.ok) throw new Error("not_found");
        return res.json();
      })
      .then((json) => {
        if (cancelled) return;
        if (uvCacheRef.current.size > 60) {
          const oldest = uvCacheRef.current.keys().next().value;
          uvCacheRef.current.delete(oldest);
        }
        uvCacheRef.current.set(windUvUrl, json);
        activeFieldRef.current = {
          grid: json,
          level: json.levels?.[lvlKey] || json.levels?.["10m"] || null,
        };
        setUvStatus("ok");
        setUvTick((t) => t + 1);
      })
      .catch(() => {
        if (cancelled) return;
        activeFieldRef.current = null;
        setUvStatus("missing");
        setSpotWind(null);
      });

    return () => {
      cancelled = true;
    };
  }, [isParticleMode, windUvUrl, windLevel]);

  // 8. Engine Animasi Partikel Angin Ala Windy (Membaca Slider Live via Ref Tanpa Reset Frame)
  useEffect(() => {
    const map = mapRef.current;
    const canvas = particleCanvasRef.current;
    if (!map || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (
      !isParticleMode ||
      uvStatus !== "ok" ||
      !activeFieldRef.current?.level
    ) {
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let animId = null;
    let lastTs = performance.now();
    const particles = [];

    const getSpawnBox = (gridBounds) => {
      const [[latMin, lonMin], [latMax, lonMax]] = gridBounds;
      const vb = map.getBounds();
      const sLat = Math.max(latMin, vb.getSouth());
      const nLat = Math.min(latMax, vb.getNorth());
      const wLon = Math.max(lonMin, vb.getWest());
      const eLon = Math.min(lonMax, vb.getEast());
      if (nLat <= sLat || eLon <= wLon) {
        return [latMin, lonMin, latMax, lonMax];
      }
      return [sLat, wLon, nLat, eLon];
    };

    const resetParticle = (p, box, nowSec, cfg, randomAge = false) => {
      const [sLat, wLon, nLat, eLon] = box;
      p.lat = sLat + Math.random() * (nLat - sLat);
      p.lon = wLon + Math.random() * (eLon - wLon);
      p.maxAgeSec =
        cfg.minLifeSec + Math.random() * (cfg.maxLifeSec - cfg.minLifeSec);
      p.ageSec = randomAge ? Math.random() * p.maxAgeSec * 0.85 : 0;
      p.trail = [{ lat: p.lat, lon: p.lon, t: nowSec }];
      return p;
    };

    const stepFrame = (nowMs) => {
      animId = window.requestAnimationFrame(stepFrame);
      const dt = Math.min(0.05, Math.max(0.002, (nowMs - lastTs) / 1000));
      lastTs = nowMs;
      const nowSec = nowMs * 0.001;

      const active = activeFieldRef.current;
      if (!active?.grid || !active?.level || isZoomingRef.current) return;

      const cfg = particleCfgRef.current;
      const size = map.getSize();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(size.x * dpr);
      const targetH = Math.round(size.y * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        canvas.style.width = `${size.x}px`;
        canvas.style.height = `${size.y}px`;
      }

      const topLeft = map.containerPointToLayerPoint([0, 0]);
      L.DomUtil.setPosition(canvas, topLeft);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.x, size.y);

      const { bounds } = active.grid;
      const [[latMin, lonMin], [latMax, lonMax]] = bounds;
      const swPt = map.latLngToContainerPoint([latMin, lonMin]);
      const nePt = map.latLngToContainerPoint([latMax, lonMax]);

      const domPxW = nePt.x - swPt.x;
      const domPxH = swPt.y - nePt.y;
      if (domPxW < 12 || domPxH < 12) return;

      // Hitung jumlah partikel adaptif sesuai slider Kerapatan user secara real-time
      const visW = Math.max(0, Math.min(size.x, nePt.x) - Math.max(0, swPt.x));
      const visH = Math.max(0, Math.min(size.y, swPt.y) - Math.max(0, nePt.y));
      const targetCount = Math.max(
        cfg.minParticles,
        Math.min(
          cfg.maxParticles,
          Math.round((visW * visH) / cfg.areaPerParticlePx),
        ),
      );

      const spawnBox = getSpawnBox(bounds);
      while (particles.length < targetCount) {
        particles.push(resetParticle({}, spawnBox, nowSec, cfg, true));
      }
      if (particles.length > targetCount) {
        particles.length = targetCount;
      }

      const mercYMin = mercatorY(latMin);
      const mercYSpan = mercatorY(latMax) - mercYMin || 1e-6;
      const lonSpan = lonMax - lonMin || 1e-6;
      const degLonPerPx = lonSpan / domPxW;

      const projectPt = (lat, lon) => [
        swPt.x + ((lon - lonMin) / lonSpan) * domPxW,
        swPt.y - ((mercatorY(lat) - mercYMin) / mercYSpan) * domPxH,
      ];

      ctx.save();
      ctx.beginPath();
      ctx.rect(swPt.x, nePt.y, domPxW, domPxH);
      ctx.clip();

      ctx.lineCap = cfg.lineCap;
      ctx.lineJoin = "round";

      const fadeMul = Math.min(1, Math.max(0.45, opacityRef.current));

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.ageSec += dt;

        if (
          p.ageSec >= p.maxAgeSec ||
          p.lat < spawnBox[0] - 0.02 ||
          p.lat > spawnBox[2] + 0.02 ||
          p.lon < spawnBox[1] - 0.02 ||
          p.lon > spawnBox[3] + 0.02
        ) {
          resetParticle(p, spawnBox, nowSec, cfg, false);
          continue;
        }

        const uv = sampleWindBilinear(active.grid, active.level, p.lat, p.lon);
        if (!uv) {
          resetParticle(p, spawnBox, nowSec, cfg, false);
          continue;
        }

        const [u, v] = uv;
        const spd = Math.hypot(u, v);

        if (spd > 0.12) {
          const pxPerSec = Math.min(
            cfg.maxSpeedPx,
            cfg.baseSpeedPx + spd * cfg.speedPerKt,
          );
          const stepPx = pxPerSec * dt;
          const cosLat = Math.cos((p.lat * Math.PI) / 180);

          p.lon += (u / spd) * stepPx * degLonPerPx;
          p.lat += (v / spd) * stepPx * degLonPerPx * cosLat;
        }

        const lastNode = p.trail[p.trail.length - 1];
        const [lx, ly] = projectPt(lastNode.lat, lastNode.lon);
        const [xHead, yHead] = projectPt(p.lat, p.lon);

        if (Math.hypot(xHead - lx, yHead - ly) >= 1.1) {
          p.trail.push({ lat: p.lat, lon: p.lon, t: nowSec });
        }
        while (
          p.trail.length > 1 &&
          nowSec - p.trail[0].t > cfg.trailDurationSec
        ) {
          p.trail.shift();
        }

        if (spd < cfg.minVisibleKt) continue;

        const tail = p.trail[0];
        const [x0, y0] = projectPt(tail.lat, tail.lon);
        if (Math.hypot(xHead - x0, yHead - y0) < 1.8) continue;

        const lifeRatio = Math.min(1, p.ageSec / p.maxAgeSec);
        const lifeEnv = Math.sin(Math.PI * lifeRatio);
        const headAlpha =
          (cfg.baseAlpha +
            Math.min(cfg.maxAlphaBoost, (spd / 30) * cfg.maxAlphaBoost)) *
          lifeEnv *
          fadeMul;

        if (headAlpha < 0.05) continue;

        const grad = ctx.createLinearGradient(x0, y0, xHead, yHead);
        grad.addColorStop(0, "rgba(255, 255, 255, 0)");
        grad.addColorStop(
          0.45,
          `rgba(255, 255, 255, ${(headAlpha * 0.36).toFixed(3)})`,
        );
        grad.addColorStop(1, `rgba(255, 255, 255, ${headAlpha.toFixed(3)})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth =
          cfg.lineWidthBase +
          Math.min(1, spd / 20) * (cfg.lineWidthStrong - cfg.lineWidthBase);

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        for (let k = 1; k < p.trail.length; k++) {
          const [xk, yk] = projectPt(p.trail[k].lat, p.trail[k].lon);
          ctx.lineTo(xk, yk);
        }
        ctx.lineTo(xHead, yHead);
        ctx.stroke();
      }

      ctx.restore();
    };

    animId = window.requestAnimationFrame(stepFrame);

    return () => {
      if (animId) window.cancelAnimationFrame(animId);
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [isParticleMode, uvStatus, uvTick, activeDomain]);

  const statusText = unavailableReason
    ? unavailableReason
    : imgStatus === "error"
      ? "Layer gambar belum tersedia di storage untuk domain/jam ini"
      : isParticleMode && uvStatus === "missing"
        ? "Animasi partikel aktif otomatis mulai run WRF berikutnya (menampilkan Streamline sementara)"
        : null;

  const levelBadgeLabel =
    !windLevel || windLevel === "10m" ? "10m" : `${windLevel} hPa`;

  return (
    <div className="wrf-map-host">
      <div ref={containerRef} className="wrf-leaflet-canvas" />

      {isParticleMode && spotWind && (
        <div className="wrf-spot-wind mono">
          <span className="wrf-spot-lvl">{levelBadgeLabel}</span>
          <strong>
            {spotWind.compass} {spotWind.spd.toFixed(1)} kt
          </strong>
          <span className="wrf-spot-deg">({Math.round(spotWind.deg)}°)</span>
        </div>
      )}

      {statusText && <div className="map-status-toast mono">{statusText}</div>}
    </div>
  );
}

function createStationIcon(st, isSelected) {
  const cls = isSelected ? "st-pin is-active" : "st-pin";
  const label = st.short || st.code;
  return L.divIcon({
    className: "st-pin-wrapper",
    html: `<div style="display:flex;justify-content:center;align-items:center;width:100%;height:100%;"><div class="${cls}"><span class="st-dot"></span><span>${label}</span></div></div>`,
    iconSize: [68, 24],
    iconAnchor: [34, 12],
  });
}
