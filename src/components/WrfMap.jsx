import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { STATIONS } from "../constants/wrfConfig";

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

export default function WrfMap({
  theme,
  basemapMode,
  overlayUrl,
  unavailableReason,
  activeBounds,
  allDomains,
  activeDomain,
  showDomainBoxes,
  opacity,
  activeStation,
  onSelectStation,
  isFullscreen = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const baseGroupRef = useRef(null);
  const overlayRef = useRef(null);
  const domainBoxesRef = useRef(null);
  const markersRef = useRef({});
  const prevDomainRef = useRef(null);
  const opacityRef = useRef(opacity);
  const onSelectStationRef = useRef(onSelectStation);
  const [imgStatus, setImgStatus] = useState("idle"); // "idle" | "loading" | "ok" | "error"

  opacityRef.current = opacity;
  onSelectStationRef.current = onSelectStation;

  // 1. Inisialisasi Peta, Panes, Garis Runway 04/22 (44.4° True), & Marker WALS/SMD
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

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      baseGroupRef.current = null;
      overlayRef.current = null;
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

  // 4. Preload & Render Overlay WRF Tanpa Ikon Gambar Pecah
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

    const loader = new Image();
    loader.onload = () => {
      if (cancelled || !mapRef.current) return;
      if (overlayRef.current) {
        mapRef.current.removeLayer(overlayRef.current);
      }
      overlayRef.current = L.imageOverlay(overlayUrl, activeBounds, {
        opacity: opacityRef.current,
        interactive: false,
        pane: "wrfOverlayPane",
      }).addTo(mapRef.current);
      setImgStatus("ok");
    };

    loader.onerror = () => {
      if (cancelled || !mapRef.current) return;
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
  }, [overlayUrl, activeBounds, activeDomain]);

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

  const statusText = unavailableReason
    ? unavailableReason
    : imgStatus === "error"
      ? "Layer gambar belum tersedia di storage untuk domain/jam ini"
      : null;

  return (
    <div className="wrf-map-host">
      <div ref={containerRef} className="wrf-leaflet-canvas" />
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
