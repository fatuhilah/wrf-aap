import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  X,
} from "lucide-react";
import {
  DOMAIN_META,
  PARAM_GROUPS,
  PICTURE_MATRIX_LAYERS,
  STATIONS,
  buildOverlayUrl,
  formatValidTime,
} from "../constants/wrfConfig";

const TILE_LAYERS = {
  light: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    refUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  },
  dark: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    refUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  },
  osm: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    refUrl: null,
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    refUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
  },
};

// Seluruh 22 key layer yang di-render oleh postprocess.py
const POSTPROCESS_MATRIX_KEYS = new Set([
  "rain_1h",
  "rain_acc",
  "mdbz",
  "cape",
  "rh_1000",
  "rh_925",
  "rh_850",
  "rh_700",
  "rh_500",
  "wind_10m",
  "wind_925",
  "wind_850",
  "wind_700",
  "wind_500",
  "wind_200",
  "vort_850",
  "conv_850",
  "llws",
  "temp_2m",
  "mslp",
  "ctt",
  "fog_spread",
]);

function lonToTileX(lon, z) {
  return ((lon + 180) / 360) * Math.pow(2, z);
}

function latToTileY(lat, z) {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    Math.pow(2, z)
  );
}

function getZoomForBounds(bounds) {
  if (!bounds) return 9;
  const [[, lonMin], [, lonMax]] = bounds;
  const lonSpan = Math.max(0.05, lonMax - lonMin);
  return Math.max(
    5,
    Math.min(12, Math.round(Math.log2((360 * 2.4) / lonSpan))),
  );
}

function fillTileUrl(template, z, x, y) {
  return template
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y));
}

function computeTileList(bounds, template) {
  if (!bounds || !template) return [];
  const [[latMin, lonMin], [latMax, lonMax]] = bounds;
  const z = getZoomForBounds(bounds);

  const xMin = lonToTileX(lonMin, z);
  const xMax = lonToTileX(lonMax, z);
  const yMin = latToTileY(latMax, z);
  const yMax = latToTileY(latMin, z);
  const spanX = Math.max(1e-6, xMax - xMin);
  const spanY = Math.max(1e-6, yMax - yMin);

  const txStart = Math.floor(xMin);
  const txEnd = Math.floor(xMax);
  const tyStart = Math.floor(yMin);
  const tyEnd = Math.floor(yMax);

  const list = [];
  for (let tx = txStart; tx <= txEnd; tx++) {
    for (let ty = tyStart; ty <= tyEnd; ty++) {
      list.push({
        key: `${z}-${tx}-${ty}`,
        src: fillTileUrl(template, z, tx, ty),
        left: ((tx - xMin) / spanX) * 100,
        top: ((ty - yMin) / spanY) * 100,
        width: (1 / spanX) * 100,
        height: (1 / spanY) * 100,
      });
    }
  }
  return list;
}

function resolvePostprocessLayerId(paramId, rhLevel, windLevel, vectorMode) {
  if (paramId === "rh") return `rh_${rhLevel}`;
  if (paramId === "wind") return `wind_${windLevel}_${vectorMode}`;
  return paramId;
}

function getLegendMeta(paramId, rhLevel, windLevel) {
  const grp = PARAM_GROUPS.find((p) => p.id === paramId) || PARAM_GROUPS[0];
  let title = grp.label;
  let ticks = grp.ticks;
  if (paramId === "rh") {
    title = `${grp.label} (${rhLevel} hPa)`;
  } else if (paramId === "wind") {
    const is200 = String(windLevel) === "200";
    title = `${grp.label} (${windLevel === "10m" ? "10m" : `${windLevel} hPa`})`;
    if (is200 && grp.ticks200) ticks = grp.ticks200;
  }
  return {
    title,
    unit: grp.unit,
    stops: grp.stops,
    ticks,
  };
}

function getMatrixLegendMeta(matrixKey) {
  if (matrixKey.startsWith("rh_")) {
    const lvl = matrixKey.split("_")[1];
    return getLegendMeta("rh", Number(lvl), "10m");
  }
  if (matrixKey.startsWith("wind_")) {
    const lvl = matrixKey.split("_")[1];
    return getLegendMeta("wind", 850, lvl);
  }
  return getLegendMeta(matrixKey, 850, "10m");
}

function loadCorsImage(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Komponen peta dasar statis berbasis tile Web Mercator (ringan & hemat cache)
function StaticBasemap({ bounds, layerKey, mode = "base" }) {
  const cfg = TILE_LAYERS[layerKey] || TILE_LAYERS.light;
  const template = mode === "ref" ? cfg.refUrl : cfg.url;

  const tiles = useMemo(
    () => computeTileList(bounds, template),
    [bounds, template],
  );

  if (!tiles.length) return null;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: mode === "ref" ? 2 : 0,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {tiles.map((t) => (
        <img
          key={t.key}
          src={t.src}
          alt=""
          draggable={false}
          loading="lazy"
          style={{
            position: "absolute",
            left: `${t.left}%`,
            top: `${t.top}%`,
            width: `calc(${t.width}% + 0.6px)`,
            height: `calc(${t.height}% + 0.6px)`,
            objectFit: "fill",
            display: "block",
            pointerEvents: "none",
            opacity: mode === "ref" ? 0.88 : 1,
          }}
        />
      ))}
    </div>
  );
}

export default function PictureGrid({
  supabaseUrl,
  storagePrefix,
  isMultiDomain,
  domainsInfo,
  pointRows = [],
  minHour = 0,
  maxHour = 24,
  opacity = 0.84,
  onChangeOpacity,
  useWita = false,
  theme = "dark",
  cacheTag,
}) {
  const [viewMode, setViewMode] = useState("hourly"); // "hourly" | "matrix" | "domains"
  const [domain, setDomain] = useState("d03");
  const [paramId, setParamId] = useState("rain_1h");
  const [rhLevel, setRhLevel] = useState(850);
  const [windLevel, setWindLevel] = useState("10m");
  const [vectorMode, setVectorMode] = useState("stream");
  const [basemapMode, setBasemapMode] = useState("auto"); // "auto" | "osm" | "satellite"
  const [hourStep, setHourStep] = useState(3);
  const [selectedHour, setSelectedHour] = useState(() =>
    Math.max(minHour, Math.min(maxHour, minHour + 6)),
  );
  const [localOpacity, setLocalOpacity] = useState(opacity);
  const [lightboxIdx, setLightboxIdx] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);

  const effectiveOpacity = onChangeOpacity ? opacity : localOpacity;
  const handleOpacityInput = (val) => {
    if (onChangeOpacity) onChangeOpacity(val);
    else setLocalOpacity(val);
  };

  useEffect(() => {
    setSelectedHour((prev) => Math.max(minHour, Math.min(maxHour, prev)));
  }, [minHour, maxHour]);

  const activeParam =
    PARAM_GROUPS.find((p) => p.id === paramId) || PARAM_GROUPS[0];
  const layerFileId = resolvePostprocessLayerId(
    paramId,
    rhLevel,
    windLevel,
    vectorMode,
  );
  const activeLegend = getLegendMeta(paramId, rhLevel, windLevel);
  const basemapKey =
    basemapMode === "auto"
      ? theme === "dark"
        ? "dark"
        : "light"
      : basemapMode;

  const count1h = Math.max(1, maxHour - minHour + 1);
  const count3h = Math.floor((maxHour - minHour) / 3) + 1;

  let cards = [];

  if (viewMode === "hourly") {
    for (let fh = minHour; fh <= maxHour; fh += hourStep) {
      const pt = pointRows.find((r) => r.forecast_hour === fh);
      cards.push({
        id: `hr-${fh}`,
        fileName: `WRF_${domain.toUpperCase()}_${layerFileId}_f${String(fh).padStart(2, "0")}.png`,
        badge: `+${String(fh).padStart(2, "0")}j`,
        title: pt
          ? formatValidTime(pt.valid_time_utc, useWita)
          : `Lead +${fh} Jam`,
        subtitle: `${DOMAIN_META[domain]?.label || domain} · ${activeLegend.title}`,
        domKey: domain,
        legend: activeLegend,
        url: buildOverlayUrl({
          supabaseUrl,
          storagePrefix,
          isMultiDomain,
          domain,
          layerId: layerFileId,
          legacyKey: activeParam.legacyKey,
          fhour: fh,
          cacheTag,
        }),
      });
    }
  } else if (viewMode === "matrix") {
    const pt = pointRows.find((r) => r.forecast_hour === selectedHour);
    const filteredMatrix = (PICTURE_MATRIX_LAYERS || []).filter((l) => {
      if (!POSTPROCESS_MATRIX_KEYS.has(l.key)) return false;
      if (!isMultiDomain) {
        return ["rain_1h", "mdbz", "cape", "rh_700", "wind_10m"].includes(
          l.key,
        );
      }
      return true;
    });

    cards = filteredMatrix.map((item) => {
      const fileKey = item.hasVec ? `${item.key}_${vectorMode}` : item.key;
      const itemLegend = getMatrixLegendMeta(item.key);
      return {
        id: `mx-${item.key}`,
        fileName: `WRF_${domain.toUpperCase()}_${fileKey}_f${String(selectedHour).padStart(2, "0")}.png`,
        badge: item.unit,
        title: item.title,
        subtitle: pt
          ? `+${String(selectedHour).padStart(2, "0")}j · ${formatValidTime(pt.valid_time_utc, useWita)}`
          : `+${selectedHour} Jam`,
        domKey: domain,
        legend: itemLegend,
        url: buildOverlayUrl({
          supabaseUrl,
          storagePrefix,
          isMultiDomain,
          domain,
          layerId: fileKey,
          legacyKey: item.key,
          fhour: selectedHour,
          cacheTag,
        }),
      };
    });
  } else {
    const pt = pointRows.find((r) => r.forecast_hour === selectedHour);
    cards = ["d01", "d02", "d03"].map((dKey) => ({
      id: `dom-${dKey}`,
      fileName: `WRF_${dKey.toUpperCase()}_${layerFileId}_f${String(selectedHour).padStart(2, "0")}.png`,
      badge: DOMAIN_META[dKey].res,
      title: DOMAIN_META[dKey].label,
      subtitle: `${DOMAIN_META[dKey].desc} · +${String(selectedHour).padStart(2, "0")}j`,
      domKey: dKey,
      legend: activeLegend,
      url: buildOverlayUrl({
        supabaseUrl,
        storagePrefix,
        isMultiDomain,
        domain: dKey,
        layerId: layerFileId,
        legacyKey: activeParam.legacyKey,
        fhour: selectedHour,
        cacheTag,
      }),
      timeNote: pt ? formatValidTime(pt.valid_time_utc, useWita) : "",
    }));
  }

  useEffect(() => {
    setLightboxIdx(null);
  }, [
    viewMode,
    domain,
    paramId,
    rhLevel,
    windLevel,
    vectorMode,
    hourStep,
    selectedHour,
  ]);

  useEffect(() => {
    if (lightboxIdx == null || !cards.length) return;
    const onKey = (e) => {
      if (e.key === "Escape") setLightboxIdx(null);
      if (e.key === "ArrowRight") setLightboxIdx((i) => (i + 1) % cards.length);
      if (e.key === "ArrowLeft")
        setLightboxIdx((i) => (i - 1 + cards.length) % cards.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIdx, cards.length]);

  const calcPinRatio = (domKey, lat, lon) => {
    const b = domainsInfo?.[domKey]?.bounds;
    if (!b) return null;
    const [[latMin, lonMin], [latMax, lonMax]] = b;
    const z = getZoomForBounds(b);
    const xRatio = (lon - lonMin) / (lonMax - lonMin);
    const yMin = latToTileY(latMax, z);
    const yMax = latToTileY(latMin, z);
    const yRatio = (latToTileY(lat, z) - yMin) / (yMax - yMin);
    if (xRatio < 0 || xRatio > 1 || yRatio < 0 || yRatio > 1) return null;
    return { xRatio, yRatio };
  };

  const calcPinPos = (domKey, lat, lon) => {
    const r = calcPinRatio(domKey, lat, lon);
    if (!r) return null;
    return {
      left: `${(r.xRatio * 100).toFixed(1)}%`,
      top: `${(r.yRatio * 100).toFixed(1)}%`,
    };
  };

  // Export gambar komposit PNG (Basemap + Overlay WRF sesuai Opasitas + Pin + Title + Colorbar Legend)
  const handleDownloadCard = async (e, card) => {
    if (e) e.stopPropagation();
    if (downloadingId) return;
    setDownloadingId(card.id);

    try {
      const MAP_SIZE = 960;
      const FOOTER_H = 112;
      const canvas = document.createElement("canvas");
      canvas.width = MAP_SIZE;
      canvas.height = MAP_SIZE + FOOTER_H;
      const ctx = canvas.getContext("2d");

      const isDark = theme === "dark";
      ctx.fillStyle = isDark ? "#0b0e13" : "#dce2e8";
      ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

      const domBounds = domainsInfo?.[card.domKey]?.bounds;
      const cfg = TILE_LAYERS[basemapKey] || TILE_LAYERS.light;

      // 1. Gambar tile basemap
      const baseTiles = computeTileList(domBounds, cfg.url);
      if (baseTiles.length) {
        const loadedBase = await Promise.all(
          baseTiles.map(async (t) => ({
            t,
            img: await loadCorsImage(t.src),
          })),
        );
        loadedBase.forEach(({ t, img }) => {
          if (!img) return;
          ctx.drawImage(
            img,
            (t.left / 100) * MAP_SIZE,
            (t.top / 100) * MAP_SIZE,
            (t.width / 100) * MAP_SIZE + 0.8,
            (t.height / 100) * MAP_SIZE + 0.8,
          );
        });
      }

      // 2. Gambar overlay WRF mengikuti opasitas aktif
      const overlayImg = await loadCorsImage(card.url);
      if (overlayImg) {
        ctx.save();
        ctx.globalAlpha = effectiveOpacity;
        ctx.drawImage(overlayImg, 0, 0, MAP_SIZE, MAP_SIZE);
        ctx.restore();
      }

      // 3. Gambar label referensi basemap
      const refTiles = computeTileList(domBounds, cfg.refUrl);
      if (refTiles.length) {
        const loadedRef = await Promise.all(
          refTiles.map(async (t) => ({
            t,
            img: await loadCorsImage(t.src),
          })),
        );
        ctx.save();
        ctx.globalAlpha = 0.88;
        loadedRef.forEach(({ t, img }) => {
          if (!img) return;
          ctx.drawImage(
            img,
            (t.left / 100) * MAP_SIZE,
            (t.top / 100) * MAP_SIZE,
            (t.width / 100) * MAP_SIZE + 0.8,
            (t.height / 100) * MAP_SIZE + 0.8,
          );
        });
        ctx.restore();
      }

      // 4. Garis grid tipis 25%
      ctx.save();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        const p = (MAP_SIZE / 4) * i;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, MAP_SIZE);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(MAP_SIZE, p);
        ctx.stroke();
      }
      ctx.restore();

      // 5. Pin WALS & SMD
      const pins = [
        {
          label: "WALS",
          dotColor: "#38bdf8",
          pos: calcPinRatio(card.domKey, STATIONS.WALS.lat, STATIONS.WALS.lon),
        },
        {
          label: "SMD",
          dotColor: "#10b981",
          pos: calcPinRatio(
            card.domKey,
            STATIONS.SMD_CITY.lat,
            STATIONS.SMD_CITY.lon,
          ),
        },
      ];
      pins.forEach(({ label, dotColor, pos }) => {
        if (!pos) return;
        const px = pos.xRatio * MAP_SIZE;
        const py = pos.yRatio * MAP_SIZE;
        ctx.save();
        ctx.font = "700 18px Inter, Aptos, sans-serif";
        const textW = ctx.measureText(label).width;
        const boxW = textW + 28;
        const boxH = 28;
        drawRoundedRect(ctx, px - boxW / 2, py - boxH / 2, boxW, boxH, 4);
        ctx.fillStyle = "rgba(17, 24, 39, 0.88)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px - boxW / 2 + 12, py, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.textBaseline = "middle";
        ctx.fillText(label, px - boxW / 2 + 21, py + 0.5);
        ctx.restore();
      });

      // 6. Footer Bar: Judul, Waktu Valid, & Colorbar Legend
      const fy = MAP_SIZE;
      ctx.fillStyle = isDark ? "#141922" : "#ffffff";
      ctx.fillRect(0, fy, MAP_SIZE, FOOTER_H);
      ctx.strokeStyle = isDark ? "#273040" : "#cfd6de";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, fy);
      ctx.lineTo(MAP_SIZE, fy);
      ctx.stroke();

      ctx.fillStyle = isDark ? "#e5e9f0" : "#111827";
      ctx.font = "700 22px Inter, Aptos, sans-serif";
      ctx.textBaseline = "top";
      ctx.fillText(card.title, 24, fy + 22);

      ctx.fillStyle = isDark ? "#9aa5b4" : "#4b5563";
      ctx.font = "500 17px Inter, Aptos, sans-serif";
      ctx.fillText(`${card.subtitle} (${card.badge})`, 24, fy + 56);

      const leg = card.legend || activeLegend;
      const barW = 360;
      const barH = 14;
      const barX = MAP_SIZE - barW - 24;
      const barY = fy + 48;

      ctx.fillStyle = isDark ? "#e5e9f0" : "#111827";
      ctx.font = "600 16px Inter, Aptos, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(leg.title, barX, fy + 22);

      ctx.fillStyle = isDark ? "#9aa5b4" : "#4b5563";
      ctx.textAlign = "right";
      ctx.fillText(leg.unit, barX + barW, fy + 22);

      const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      const stops = leg.stops || ["#38bdf8", "#0284c7"];
      stops.forEach((hex, idx) => {
        grad.addColorStop(stops.length > 1 ? idx / (stops.length - 1) : 0, hex);
      });
      ctx.fillStyle = grad;
      ctx.fillRect(barX, barY, barW, barH);
      ctx.strokeStyle = isDark ? "#3d4b63" : "#9aa7b6";
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, barY, barW, barH);

      const ticks = leg.ticks || [];
      ctx.fillStyle = isDark ? "#9aa5b4" : "#4b5563";
      ctx.font = "600 14px Inter, Aptos, sans-serif";
      ticks.forEach((t, idx) => {
        const ratio = ticks.length > 1 ? idx / (ticks.length - 1) : 0;
        const tx = barX + ratio * barW;
        ctx.textAlign =
          idx === 0 ? "left" : idx === ticks.length - 1 ? "right" : "center";
        ctx.fillText(String(t), tx, barY + barH + 8);
      });

      canvas.toBlob((blob) => {
        if (!blob) return;
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = card.fileName || "wrf_samarinda.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      }, "image/png");
    } catch {
      window.open(card.url, "_blank", "noopener,noreferrer");
    } finally {
      setDownloadingId(null);
    }
  };

  const renderCardMedia = (card, isLightbox = false) => {
    const domBounds = domainsInfo?.[card.domKey]?.bounds;
    const walsPos = calcPinPos(
      card.domKey,
      STATIONS.WALS.lat,
      STATIONS.WALS.lon,
    );
    const smdPos = calcPinPos(
      card.domKey,
      STATIONS.SMD_CITY.lat,
      STATIONS.SMD_CITY.lon,
    );
    const leg = card.legend || activeLegend;

    return (
      <>
        <StaticBasemap bounds={domBounds} layerKey={basemapKey} mode="base" />
        <img
          key={card.url}
          src={card.url}
          alt={card.title}
          className="pic-overlay-img"
          loading={isLightbox ? "eager" : "lazy"}
          onError={(e) => {
            e.currentTarget.classList.remove("is-loaded");
          }}
          onLoad={(e) => {
            e.currentTarget.classList.add("is-loaded");
          }}
          style={{
            position: "relative",
            zIndex: 1,
            width: "100%",
            height: "100%",
            objectFit: "fill",
            display: "block",
          }}
        />
        <StaticBasemap bounds={domBounds} layerKey={basemapKey} mode="ref" />
        <div className="pic-graticule" style={{ zIndex: 2 }} />
        {walsPos && (
          <span
            className="pic-ref-pin"
            style={{ ...walsPos, zIndex: 3 }}
            title="APT Pranoto (WALS)"
          >
            <i></i>WALS
          </span>
        )}
        {smdPos && (
          <span
            className="pic-ref-pin smd"
            style={{ ...smdPos, zIndex: 3 }}
            title="Kota Samarinda"
          >
            <i></i>SMD
          </span>
        )}

        {/* Floating Colorbar Legend di dalam Lightbox */}
        {isLightbox && leg && (
          <div className="map-legend-float" style={{ zIndex: 5 }}>
            <div className="legend-title-row">
              <span>{leg.title}</span>
              <span className="mono">{leg.unit}</span>
            </div>
            <div
              className="legend-bar"
              style={{
                background: `linear-gradient(to right, ${leg.stops.join(", ")})`,
              }}
            />
            <div className="legend-ticks mono">
              {leg.ticks.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <section
      className="picture-workspace"
      style={{ "--pic-overlay-opacity": effectiveOpacity }}
    >
      {/* Toolbar Kontrol Picture-by-Picture */}
      <div className="pic-toolbar">
        <div className="pic-toolbar-row">
          <div className="seg-group">
            <button
              type="button"
              className={viewMode === "hourly" ? "seg-btn active" : "seg-btn"}
              onClick={() => setViewMode("hourly")}
            >
              Tiap Parameter
            </button>
            <button
              type="button"
              className={viewMode === "matrix" ? "seg-btn active" : "seg-btn"}
              onClick={() => setViewMode("matrix")}
            >
              Semua Parameter
            </button>
            <button
              type="button"
              className={viewMode === "domains" ? "seg-btn active" : "seg-btn"}
              onClick={() => setViewMode("domains")}
            >
              Bandingkan D01 – D03
            </button>
          </div>

          {viewMode !== "domains" && (
            <div className="seg-group">
              {["d01", "d02", "d03"].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={domain === d ? "seg-btn active" : "seg-btn"}
                  onClick={() => setDomain(d)}
                >
                  {d.toUpperCase()} ({DOMAIN_META[d].res})
                </button>
              ))}
            </div>
          )}

          <div className="seg-group">
            {[
              { id: "auto", label: "Canvas" },
              { id: "osm", label: "OSM" },
              { id: "satellite", label: "Satelit" },
            ].map((bm) => (
              <button
                key={bm.id}
                type="button"
                className={basemapMode === bm.id ? "seg-btn active" : "seg-btn"}
                onClick={() => setBasemapMode(bm.id)}
              >
                {bm.label}
              </button>
            ))}
          </div>

          {/* Kontrol Opasitas Live di Menu Picture */}
          <label className="sublevel-strip mono">
            Opasitas {Math.round(effectiveOpacity * 100)}%
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={effectiveOpacity}
              onChange={(e) => handleOpacityInput(Number(e.target.value))}
              style={{
                width: 76,
                accentColor: "var(--accent)",
                cursor: "pointer",
              }}
            />
          </label>

          {viewMode === "matrix" && (
            <div className="seg-group">
              <button
                type="button"
                className={
                  vectorMode === "stream" ? "seg-btn active" : "seg-btn"
                }
                onClick={() => setVectorMode("stream")}
              >
                Streamline
              </button>
              <button
                type="button"
                className={
                  vectorMode === "barbs" ? "seg-btn active" : "seg-btn"
                }
                onClick={() => setVectorMode("barbs")}
              >
                Wind Barbs
              </button>
            </div>
          )}

          {viewMode === "hourly" ? (
            <div className="seg-group">
              <button
                type="button"
                className={hourStep === 1 ? "seg-btn active" : "seg-btn"}
                onClick={() => setHourStep(1)}
              >
                Tiap 1 Jam ({count1h})
              </button>
              <button
                type="button"
                className={hourStep === 3 ? "seg-btn active" : "seg-btn"}
                onClick={() => setHourStep(3)}
              >
                Tiap 3 Jam ({count3h})
              </button>
            </div>
          ) : (
            <div className="pic-hour-slider mono">
              <span>Jam +{String(selectedHour).padStart(2, "0")}j</span>
              <input
                type="range"
                min={minHour}
                max={maxHour}
                step={1}
                value={selectedHour}
                onChange={(e) => setSelectedHour(Number(e.target.value))}
              />
            </div>
          )}
        </div>

        {/* Pemilih Parameter + Colorbar Legend saat Mode Tiap Jam atau Bandingkan Domain */}
        {viewMode !== "matrix" && (
          <div className="pic-param-strip">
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
                <span>Level RH:</span>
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
                <span>Level Angin:</span>
                {activeParam.hasLevels.map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    className={
                      windLevel === lv ? "mini-pill active" : "mini-pill"
                    }
                    onClick={() => setWindLevel(lv)}
                  >
                    {lv === "10m" ? "10m Sfc" : `${lv} hPa`}
                  </button>
                ))}
                <div className="seg-group">
                  <button
                    type="button"
                    className={
                      vectorMode === "stream" ? "seg-btn active" : "seg-btn"
                    }
                    onClick={() => setVectorMode("stream")}
                  >
                    Streamline
                  </button>
                  <button
                    type="button"
                    className={
                      vectorMode === "barbs" ? "seg-btn active" : "seg-btn"
                    }
                    onClick={() => setVectorMode("barbs")}
                  >
                    Wind Barbs
                  </button>
                </div>
              </div>
            )}

            <div className="pic-legend-strip">
              <div className="pic-legend-meta">
                <strong>{activeLegend.title}</strong>
                <span className="mono">{activeLegend.unit}</span>
              </div>
              <div className="pic-legend-scale">
                <div
                  className="legend-bar"
                  style={{
                    background: `linear-gradient(to right, ${activeLegend.stops.join(", ")})`,
                  }}
                />
                <div className="legend-ticks mono">
                  {activeLegend.ticks.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Grid Kartu Gambar Picture-by-Picture */}
      <div className={viewMode === "domains" ? "pic-grid cols-3" : "pic-grid"}>
        {cards.map((c, idx) => (
          <article
            key={c.id}
            className="pic-card"
            onClick={() => setLightboxIdx(idx)}
          >
            <div className="pic-card-head">
              <div>
                <h4>{c.title}</h4>
                <p>{c.subtitle}</p>
              </div>
              <span className="pic-badge mono">{c.badge}</span>
            </div>

            <div className="pic-frame">
              {renderCardMedia(c, false)}
              <div className="pic-card-actions" style={{ zIndex: 4 }}>
                <button
                  type="button"
                  className="pic-zoom-btn"
                  title="Unduh Gambar PNG + Legend"
                  aria-label="Unduh Gambar"
                  onClick={(e) => handleDownloadCard(e, c)}
                >
                  {downloadingId === c.id ? (
                    <Loader2 size={14} className="spin-icon" />
                  ) : (
                    <Download size={14} />
                  )}
                </button>
                <button
                  type="button"
                  className="pic-zoom-btn"
                  title="Perbesar"
                  aria-label="Perbesar"
                >
                  <Maximize2 size={14} />
                </button>
              </div>
            </div>

            {viewMode === "matrix" && c.legend && (
              <div className="pic-card-legend">
                <div
                  className="legend-bar"
                  style={{
                    background: `linear-gradient(to right, ${c.legend.stops.join(", ")})`,
                  }}
                />
                <div className="legend-ticks mono">
                  {c.legend.ticks.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </div>
            )}
          </article>
        ))}
      </div>

      {/* Modal Lightbox Layar Penuh */}
      {lightboxIdx != null && cards[lightboxIdx] && (
        <div className="lightbox-backdrop" onClick={() => setLightboxIdx(null)}>
          <div className="lightbox-modal" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-top">
              <div>
                <h3>{cards[lightboxIdx].title}</h3>
                <span className="mono">{cards[lightboxIdx].subtitle}</span>
              </div>
              <div className="lightbox-actions">
                <label
                  className="sublevel-strip mono"
                  style={{ marginRight: 4 }}
                >
                  Opasitas
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={effectiveOpacity}
                    onChange={(e) => handleOpacityInput(Number(e.target.value))}
                    style={{
                      width: 68,
                      accentColor: "var(--accent)",
                      cursor: "pointer",
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="play-btn"
                  onClick={(e) => handleDownloadCard(e, cards[lightboxIdx])}
                  disabled={downloadingId === cards[lightboxIdx].id}
                  title="Unduh PNG Lengkap (Peta + Overlay + Legend)"
                >
                  {downloadingId === cards[lightboxIdx].id ? (
                    <Loader2 size={15} className="spin-icon" />
                  ) : (
                    <Download size={15} />
                  )}
                  Unduh PNG
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() =>
                    setLightboxIdx((i) => (i - 1 + cards.length) % cards.length)
                  }
                >
                  <ChevronLeft size={18} />
                </button>
                <span className="mono">
                  {lightboxIdx + 1} / {cards.length}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setLightboxIdx((i) => (i + 1) % cards.length)}
                >
                  <ChevronRight size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setLightboxIdx(null)}
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="lightbox-stage" style={{ overflow: "hidden" }}>
              {renderCardMedia(cards[lightboxIdx], true)}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
