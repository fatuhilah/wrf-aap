import React, { useMemo, useState } from "react";
import {
  COMPASS_16,
  WINDROSE_BINS,
  computeWindroseData,
  degToCompass,
  formatShortHour,
} from "../constants/wrfConfig";

// Mini ikon indikator bentuk garis / batang di dalam badge legenda
function LineSwatch({ color, dash = "none", isBar = false }) {
  if (isBar) {
    return (
      <svg width="11" height="10" viewBox="0 0 11 10" className="swatch-svg">
        <rect x="1" y="3" width="3.5" height="6.5" rx="0.8" fill={color} />
        <rect x="6" y="1" width="3.5" height="8.5" rx="0.8" fill={color} />
      </svg>
    );
  }
  return (
    <svg width="18" height="8" viewBox="0 0 18 8" className="swatch-svg">
      <line
        x1="1"
        y1="4"
        x2="17"
        y2="4"
        stroke={color}
        strokeWidth="2.3"
        strokeDasharray={dash === "none" ? undefined : dash}
        strokeLinecap="round"
      />
    </svg>
  );
}

function findExtremeRow(rows, getter, mode = "max") {
  let bestRow = null;
  let bestVal = null;
  rows.forEach((r) => {
    const raw = getter(r);
    if (raw == null || !Number.isFinite(Number(raw))) return;
    const val = Number(raw);
    if (bestVal == null || (mode === "max" ? val > bestVal : val < bestVal)) {
      bestVal = val;
      bestRow = r;
    }
  });
  return { row: bestRow, val: bestVal };
}

// ============================================================================
// HELPER WIND BARB METEOROLOGI (STANDAR WMO DALAM KNOT)
// ============================================================================
export function WindBarbGlyph({ x, y, wspdKt = 0, wdirDeg = 0, size = 22 }) {
  if (wspdKt == null || Number.isNaN(Number(wspdKt))) return null;
  const spd = Number(wspdKt);
  const dir = Number(wdirDeg ?? 0);

  if (spd < 2.5) {
    return (
      <circle
        cx={x}
        cy={y}
        r={3.2}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    );
  }

  let rem = Math.round(spd / 5) * 5;
  const pennants = Math.floor(rem / 50);
  rem %= 50;
  const fullBarbs = Math.floor(rem / 10);
  rem %= 10;
  const halfBarbs = Math.floor(rem / 5);

  const elems = [];
  let pos = -size;
  const step = 4.0;

  for (let i = 0; i < pennants; i++) {
    elems.push(
      <polygon
        key={`p-${i}`}
        points={`0,${pos} 8,${pos + 2.4} 0,${pos + 4.8}`}
        fill="currentColor"
      />,
    );
    pos += 5.8;
  }
  for (let i = 0; i < fullBarbs; i++) {
    elems.push(
      <line
        key={`f-${i}`}
        x1={0}
        y1={pos}
        x2={8}
        y2={pos - 2.8}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />,
    );
    pos += step;
  }
  for (let i = 0; i < halfBarbs; i++) {
    const yHalf = pennants === 0 && fullBarbs === 0 ? pos + 3.2 : pos;
    elems.push(
      <line
        key={`h-${i}`}
        x1={0}
        y1={yHalf}
        x2={4.5}
        y2={yHalf - 1.6}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />,
    );
  }

  return (
    <g transform={`translate(${x}, ${y}) rotate(${dir})`}>
      <circle cx={0} cy={0} r={1.8} fill="currentColor" />
      <line
        x1={0}
        y1={0}
        x2={0}
        y2={-size}
        stroke="currentColor"
        strokeWidth="1.4"
      />
      {elems}
    </g>
  );
}

// ============================================================================
// 1. SEMUA GRAFIK TREN & TABEL EKSTREM 24 JAM (8 PANEL SIMETRIS, FULL UTC)
// ============================================================================
export function AllTrendsGrid({
  rows = [],
  activeHour,
  onSelectHour,
  useWita = false,
  stationCode,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  // Perhitungan 7 baris Rekap Ekstrem & Indeks Atmosfer 24 Jam (Panel 8)
  const extremesSummary = useMemo(() => {
    if (!rows.length) return [];

    const hasRunway = rows.some((r) => r.rwy_crosswind_kt != null);
    const peakCw = findExtremeRow(rows, (r) => r.rwy_crosswind_kt, "max");
    const peakGust = findExtremeRow(rows, (r) => r.wgust_10m_kt, "max");
    const peakLlws = findExtremeRow(rows, (r) => r.llws_kt, "max");
    const minLcl = findExtremeRow(rows, (r) => r.lcl_ft, "min");
    const peakCape = findExtremeRow(rows, (r) => r.mcape_jkg, "max");
    const peakUpdraft = findExtremeRow(rows, (r) => r.max_updraft_ms, "max");
    const minCin = findExtremeRow(rows, (r) => r.mcin_jkg, "min");
    const peakKi = findExtremeRow(rows, (r) => r.k_index, "max");
    const peakPwat = findExtremeRow(rows, (r) => r.pwat_mm, "max");

    const list = [];

    // 1. Puncak Crosswind (WALS) atau Puncak Gust 10m (SMD)
    if (hasRunway) {
      const v = peakCw.val;
      const lvl =
        v == null ? "safe" : v >= 20 ? "high" : v >= 12 ? "warn" : "safe";
      list.push({
        key: "xwind",
        label: "Puncak Crosswind RWY",
        value: v != null ? `${v.toFixed(1)} kt` : "—",
        sub:
          peakCw.row?.wgust_10m_kt != null
            ? `Gust ${peakCw.row.wgust_10m_kt.toFixed(0)} kt`
            : "",
        row: peakCw.row,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    } else {
      const v = peakGust.val;
      const lvl =
        v == null ? "safe" : v >= 25 ? "high" : v >= 15 ? "warn" : "safe";
      list.push({
        key: "gust",
        label: "Puncak Hembusan Gust",
        value: v != null ? `${v.toFixed(1)} kt` : "—",
        sub:
          peakGust.row?.wspd_10m_kt != null
            ? `10m ${peakGust.row.wspd_10m_kt.toFixed(0)} kt`
            : "",
        row: peakGust.row,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    }

    // 2. Puncak Low-Level Wind Shear (LLWS)
    {
      const v = peakLlws.val;
      const lvl =
        v == null ? "safe" : v >= 15 ? "high" : v >= 10 ? "warn" : "safe";
      list.push({
        key: "llws",
        label: "Puncak Wind Shear (LLWS)",
        value: v != null ? `${v.toFixed(1)} kt` : "—",
        sub: "10m–925 hPa",
        row: peakLlws.row,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    }

    // 3. Dasar Awan LCL Terendah
    {
      const v = minLcl.val;
      const lvl =
        v == null ? "safe" : v < 1000 ? "high" : v < 2000 ? "warn" : "safe";
      list.push({
        key: "lcl",
        label: "LCL Terendah (Dasar Awan)",
        value: v != null ? `${Math.round(v)} ft` : "—",
        sub: minLcl.row?.fog_risk ? `Kabut ${minLcl.row.fog_risk}` : "",
        row: minLcl.row,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    }

    // 4. Puncak MCAPE & Max Updraft
    {
      const cVal = peakCape.val ?? 0;
      const wVal = peakUpdraft.val ?? 0;
      const refRow = peakCape.row || peakUpdraft.row;
      const lvl =
        cVal >= 2000 || wVal >= 7
          ? "high"
          : cVal >= 1000 || wVal >= 3
            ? "warn"
            : "safe";
      list.push({
        key: "cape_w",
        label: "Puncak MCAPE & Updraft",
        value: `${Math.round(cVal)} J/kg`,
        sub: `W maks ${wVal.toFixed(1)} m/s`,
        row: refRow,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    }

    // 5. Convective Inhibition (MCIN) pada saat puncak CAPE / terkuat
    {
      const cVal = peakCape.val ?? 0;
      const usePeakRow = cVal >= 500 && peakCape.row?.mcin_jkg != null;
      const targetRow = usePeakRow ? peakCape.row : minCin.row;
      const cinVal = usePeakRow ? Number(peakCape.row.mcin_jkg) : minCin.val;
      const absCin = cinVal != null ? Math.abs(cinVal) : 0;
      const lvl =
        cinVal == null
          ? "safe"
          : cVal >= 1500 && absCin <= 25
            ? "high"
            : cVal >= 800 && absCin <= 50
              ? "warn"
              : "safe";
      list.push({
        key: "mcin",
        label: "Inhibisi Konvektif (MCIN)",
        value: cinVal != null ? `${cinVal.toFixed(0)} J/kg` : "—",
        sub: absCin <= 25 && cVal >= 800 ? "Tudung lemah" : "Tudung penahan",
        row: targetRow,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    }

    // 6. K-Index Maksimum
    {
      const v = peakKi.val;
      const lvl =
        v == null ? "safe" : v >= 35 ? "high" : v >= 28 ? "warn" : "safe";
      list.push({
        key: "ki",
        label: "Puncak K-Index (Potensi TS)",
        value: v != null ? v.toFixed(1) : "—",
        sub: v != null && v >= 35 ? "Potensi CB merata" : "Indeks badai guntur",
        row: peakKi.row,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    }

    // 7. Precipitable Water (PWAT) Maksimum
    {
      const v = peakPwat.val;
      const lvl =
        v == null ? "safe" : v >= 56 ? "high" : v >= 48 ? "warn" : "safe";
      list.push({
        key: "pwat",
        label: "Uap Air Kolom (PWAT Maks)",
        value: v != null ? `${v.toFixed(1)} mm` : "—",
        sub: v != null && v >= 56 ? "Kolom sangat basah" : "Total uap air",
        row: peakPwat.row,
        level: lvl,
        status: lvl === "high" ? "TINGGI" : lvl === "warn" ? "WASPADA" : "AMAN",
      });
    }

    return list;
  }, [rows]);

  if (!rows.length) {
    return (
      <div className="empty-box">
        Belum ada data deret waktu untuk stasiun ini.
      </div>
    );
  }

  const focusIdx =
    hoverIdx != null
      ? hoverIdx
      : Math.max(
          0,
          rows.findIndex((r) => r.forecast_hour === activeHour),
        );
  const focusRow = rows[focusIdx] || rows[0];

  const W = 540;
  const H = 176;
  const PAD = { l: 38, r: 22, t: 16, b: 26 };
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const n = Math.max(rows.length - 1, 1);
  const xAt = (i) => PAD.l + (i / n) * plotW;

  const makeScale = (
    vals,
    padRatio = 0.12,
    fixedMin = null,
    fixedMax = null,
    topPx = PAD.t,
    heightPx = plotH,
  ) => {
    const clean = vals
      .filter((v) => v != null && Number.isFinite(Number(v)))
      .map(Number);
    let min =
      fixedMin != null ? fixedMin : clean.length ? Math.min(...clean) : 0;
    let max =
      fixedMax != null ? fixedMax : clean.length ? Math.max(...clean) : 10;
    if (max - min < 1e-3) max = min + 5;
    if (fixedMin == null && fixedMax == null) {
      const span = max - min;
      min -= span * padRatio;
      max += span * padRatio;
    }
    const yAt = (v) =>
      topPx + (1 - (Number(v ?? min) - min) / (max - min)) * heightPx;
    return { min, max, yAt };
  };

  const buildPath = (vals, yAt, xFn = xAt) => {
    let d = "";
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(Number(v))) return;
      d += `${d ? " L" : "M"}${xFn(i).toFixed(1)},${yAt(v).toFixed(1)}`;
    });
    return d;
  };

  // Putus segmen garis secara rapi apabila ada jam bernilai null (misal LFC saat malam stabil)
  const buildSegmentedPath = (vals, yAt, xFn = xAt) => {
    let d = "";
    let penDown = false;
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(Number(v))) {
        penDown = false;
        return;
      }
      d += `${penDown ? " L" : " M"}${xFn(i).toFixed(1)},${yAt(v).toFixed(1)}`;
      penDown = true;
    });
    return d.trim();
  };

  const buildArea = (vals, yAt, basePx = PAD.t + plotH, xFn = xAt) => {
    const pts = [];
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(Number(v))) return;
      pts.push({ x: xFn(i), y: yAt(v) });
    });
    if (!pts.length) return "";
    const line = pts
      .map(
        (p, idx) =>
          `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`,
      )
      .join(" ");
    return `${line} L${pts[pts.length - 1].x.toFixed(1)},${basePx} L${pts[0].x.toFixed(1)},${basePx} Z`;
  };

  const handlePointer = (e, leftPad = PAD.l, widthPlot = plotW) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const ratio = Math.max(0, Math.min(1, (relX - leftPad) / widthPlot));
    setHoverIdx(Math.round(ratio * n));
  };

  const renderTimeAxis = (xFn = xAt) =>
    rows.map((r, i) => {
      if (i % 4 !== 0 && i !== rows.length - 1) return null;
      return (
        <text
          key={i}
          x={xFn(i)}
          y={H - 6}
          textAnchor="middle"
          className="svg-axis-txt mono"
        >
          {formatShortHour(r.valid_time_utc, useWita)}
          {useWita ? "" : "Z"}
        </text>
      );
    });

  const renderCrosshair = (
    topPx = PAD.t,
    bottomPx = PAD.t + plotH,
    xFn = xAt,
  ) => {
    const cx = xFn(focusIdx);
    const activeX = xFn(
      Math.max(
        0,
        rows.findIndex((r) => r.forecast_hour === activeHour),
      ),
    );
    return (
      <>
        <line
          x1={activeX}
          y1={topPx}
          x2={activeX}
          y2={bottomPx}
          className="svg-active-line"
        />
        {hoverIdx != null && (
          <line
            x1={cx}
            y1={topPx}
            x2={cx}
            y2={bottomPx}
            className="svg-hover-line"
          />
        )}
      </>
    );
  };

  const temps = rows.map((r) => r.temp_2m_c);
  const tds = rows.map((r) => r.td_2m_c);
  const scTemp = makeScale([...temps, ...tds], 0.15);

  const rhs = rows.map((r) => r.rh_2m_pct);
  const mdbzs = rows.map((r) => Math.max(0, r.mdbz ?? 0));
  const scRh = makeScale(rhs, 0, 40, 100);
  const scMdbz = makeScale(mdbzs, 0, 0, 60);

  const rain1h = rows.map((r) => r.rain_1h_mm ?? 0);
  const rainAcc = rows.map((r) => r.rain_acc_mm ?? 0);
  const scRain1 = makeScale(rain1h, 0, 0, Math.max(10, ...rain1h) * 1.15);
  const scRainAcc = makeScale(rainAcc, 0, 0, Math.max(15, ...rainAcc) * 1.15);

  const wspds = rows.map((r) => r.wspd_10m_kt ?? 0);
  const gusts = rows.map((r) => r.wgust_10m_kt ?? 0);
  const llws = rows.map((r) => r.llws_kt ?? 0);
  const scWind = makeScale(
    [...wspds, ...gusts, ...llws],
    0,
    0,
    Math.max(20, ...gusts, ...llws) * 1.15,
  );

  const mslps = rows.map((r) => r.mslp_hpa);
  const scMslp = makeScale(mslps, 0.2);

  // Panel 6: Area khusus pita awan berlapis di atas + plot MCAPE (kiri), LI (kanan), & MCIN
  const P6_PAD = { l: 38, r: 30, tCloud: 8, tPlot: 40, b: 26 };
  const p6PlotW = W - P6_PAD.l - P6_PAD.r;
  const p6PlotH = H - P6_PAD.tPlot - P6_PAD.b;
  const xAt6 = (i) => P6_PAD.l + (i / n) * p6PlotW;

  const capes = rows.map((r) => r.mcape_jkg ?? 0);
  const lis = rows.map((r) => r.lifted_index);
  const cins = rows.map((r) =>
    r.mcin_jkg != null && Number.isFinite(Number(r.mcin_jkg))
      ? -Math.abs(Number(r.mcin_jkg))
      : null,
  );
  const cleanCins = cins.filter((v) => v != null);
  const minCinPlot =
    Math.min(-60, ...(cleanCins.length ? cleanCins : [-60])) * 1.12;

  const scCape = makeScale(
    capes,
    0,
    0,
    Math.max(1000, ...capes) * 1.12,
    P6_PAD.tPlot,
    p6PlotH,
  );
  const scLi = makeScale(
    [...lis, -6, 4],
    0.1,
    null,
    null,
    P6_PAD.tPlot,
    p6PlotH,
  );
  const scCin = makeScale(cins, 0, minCinPlot, 0, P6_PAD.tPlot, p6PlotH);

  // Panel 7: Skala ketinggian aviasi non-linear sqrt(ft) agar LCL rendah & FZLVL 16k ft sama-sama detail
  const lcls = rows.map((r) => r.lcl_ft);
  const lfcs = rows.map((r) => r.lfc_ft);
  const fzlvls = rows.map((r) => r.freezing_level_ft);
  const cleanAlts = [...lcls, ...lfcs, ...fzlvls]
    .filter((v) => v != null && Number.isFinite(Number(v)))
    .map(Number);
  const maxAltFt =
    Math.max(18000, ...(cleanAlts.length ? cleanAlts : [18000])) * 1.04;
  const yAtAlt = (ft) => {
    const clamped = Math.max(0, Math.min(maxAltFt, Number(ft ?? 0)));
    return PAD.t + (1 - Math.sqrt(clamped / maxAltFt)) * plotH;
  };
  const altTicks = [1000, 3000, 6000, 10000, 16000];

  const alertCount = extremesSummary.filter((it) => it.level !== "safe").length;
  const hasHighAlert = extremesSummary.some((it) => it.level === "high");

  return (
    <div className="trends-grid">
      {/* PANEL 1: SUHU 2M & TITIK EMBUN */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Suhu 2m & Titik Embun</h4>
            <span>Selisih sempit menandakan udara jenuh / potensi kabut</span>
          </div>
          <div className="chart-readout mono">
            <span className="dot-pill c-red">
              <LineSwatch color="#dc2626" />T{" "}
              {focusRow.temp_2m_c?.toFixed(1) ?? "—"}°C
            </span>
            <span className="dot-pill c-teal">
              <LineSwatch color="#0d9488" dash="4,3" />
              Td {focusRow.td_2m_c?.toFixed(1) ?? "—"}°C
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={(e) => handlePointer(e)}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[0, 0.5, 1].map((f, idx) => {
            const val = scTemp.max - f * (scTemp.max - scTemp.min);
            const y = PAD.t + f * plotH;
            return (
              <g key={idx}>
                <line
                  x1={PAD.l}
                  y1={y}
                  x2={W - PAD.r}
                  y2={y}
                  className="svg-grid-line"
                />
                <text
                  x={PAD.l - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {val.toFixed(0)}°
                </text>
              </g>
            );
          })}
          <path
            d={buildPath(tds, scTemp.yAt)}
            fill="none"
            stroke="#0d9488"
            strokeWidth="1.9"
            strokeDasharray="4,3"
          />
          <path
            d={buildPath(temps, scTemp.yAt)}
            fill="none"
            stroke="#dc2626"
            strokeWidth="2.2"
          />
          {renderCrosshair()}
          {renderTimeAxis()}
        </svg>
      </div>

      {/* PANEL 2: CURAH HUJAN 1 JAM & AKUMULASI */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Curah Hujan 1 Jam & Akumulasi Total</h4>
            <span>
              Batang biru: intensitas per jam · Garis ungu: total kumulatif
            </span>
          </div>
          <div className="chart-readout mono">
            <span className="dot-pill c-blue">
              <LineSwatch color="#0284c7" isBar />
              {focusRow.rain_1h_mm?.toFixed(1) ?? "0.0"} mm/j
            </span>
            <span className="dot-pill c-violet">
              <LineSwatch color="#7c3aed" />Σ{" "}
              {focusRow.rain_acc_mm?.toFixed(1) ?? "0.0"} mm
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={(e) => handlePointer(e)}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[0, 0.5, 1].map((f, idx) => {
            const val = scRain1.max - f * scRain1.max;
            const y = PAD.t + f * plotH;
            return (
              <g key={idx}>
                <line
                  x1={PAD.l}
                  y1={y}
                  x2={W - PAD.r}
                  y2={y}
                  className="svg-grid-line"
                />
                <text
                  x={PAD.l - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}
          {rain1h.map((v, i) => {
            const bw = Math.max(6, (plotW / rows.length) * 0.62);
            const yTop = scRain1.yAt(v);
            const barH = Math.max(0, PAD.t + plotH - yTop);
            return (
              <rect
                key={i}
                x={xAt(i) - bw / 2}
                y={yTop}
                width={bw}
                height={barH}
                rx={1}
                fill="#0284c7"
                opacity="0.82"
              />
            );
          })}
          <path
            d={buildPath(rainAcc, scRainAcc.yAt)}
            fill="none"
            stroke="#7c3aed"
            strokeWidth="2.1"
          />
          {renderCrosshair()}
          {renderTimeAxis()}
        </svg>
      </div>

      {/* PANEL 3: ANGIN 10M, GUST, LLWS & ARAH */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Angin 10m, Hembusan Gust & Wind Shear (LLWS)</h4>
            <span>
              Panah atas: arah angin 10m ({stationCode}) · Pola garis sesuai
              legenda kanan
            </span>
          </div>
          <div className="chart-readout mono">
            <span
              className="dot-pill c-blue"
              title="Garis biru utuh: Angin permukaan 10 meter"
            >
              <LineSwatch color="#0284c7" />
              10m {degToCompass(focusRow.wdir_10m_deg)}{" "}
              {focusRow.wspd_10m_kt?.toFixed(1) ?? "—"} kt
            </span>
            <span
              className="dot-pill c-amber"
              title="Garis putus-putus oranye: Hembusan maksimum (Gust)"
            >
              <LineSwatch color="#f59e0b" dash="5,2.5" />
              Gust {focusRow.wgust_10m_kt?.toFixed(1) ?? "—"} kt
            </span>
            <span
              className="dot-pill c-red"
              title="Garis titik-titik merah: Low-Level Wind Shear (10m–925 hPa)"
            >
              <LineSwatch color="#e11d48" dash="1.8,2.4" />
              LLWS {focusRow.llws_kt?.toFixed(1) ?? "—"} kt
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={(e) => handlePointer(e)}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[0, 0.5, 1].map((f, idx) => {
            const val = scWind.max - f * scWind.max;
            const y = PAD.t + f * plotH;
            return (
              <g key={idx}>
                <line
                  x1={PAD.l}
                  y1={y}
                  x2={W - PAD.r}
                  y2={y}
                  className="svg-grid-line"
                />
                <text
                  x={PAD.l - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}
          <path
            d={buildArea(gusts, scWind.yAt)}
            fill="#f59e0b"
            opacity="0.11"
          />
          <path
            d={buildPath(gusts, scWind.yAt)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.8"
            strokeDasharray="6,3"
          />
          <path
            d={buildPath(llws, scWind.yAt)}
            fill="none"
            stroke="#e11d48"
            strokeWidth="2.0"
            strokeDasharray="2,2.8"
            strokeLinecap="round"
          />
          <path
            d={buildPath(wspds, scWind.yAt)}
            fill="none"
            stroke="#0284c7"
            strokeWidth="2.4"
          />
          {wspds.map((v, i) =>
            i % 3 === 0 ? (
              <circle
                key={`wpt-${i}`}
                cx={xAt(i)}
                cy={scWind.yAt(v)}
                r={2.3}
                fill="#0284c7"
              />
            ) : null,
          )}
          {rows.map((r, i) =>
            i % 2 === 0 ? (
              <g
                key={i}
                transform={`translate(${xAt(i)}, ${PAD.t + 7}) rotate(${(Number(r.wdir_10m_deg ?? 0) + 180) % 360})`}
              >
                <path
                  d="M0,-4.5 L3,3.5 L0,1.8 L-3,3.5 Z"
                  fill="currentColor"
                  opacity="0.65"
                />
              </g>
            ) : null,
          )}
          {renderCrosshair()}
          {renderTimeAxis()}
        </svg>
      </div>

      {/* PANEL 4: KELEMBAPAN RELATIF 2M & REFLEKTIVITAS RADAR */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Kelembapan Relatif 2m & Radar (dBZ)</h4>
            <span>Garis batas 95% menandai ambang kondensasi permukaan</span>
          </div>
          <div className="chart-readout mono">
            <span className="dot-pill c-blue">
              <LineSwatch color="#0284c7" />
              RH {focusRow.rh_2m_pct?.toFixed(0) ?? "—"}%
            </span>
            <span className="dot-pill c-amber">
              <LineSwatch color="#f59e0b" isBar />
              Radar {focusRow.mdbz?.toFixed(1) ?? "—"} dBZ
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={(e) => handlePointer(e)}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[40, 70, 95, 100].map((val) => {
            const y = scRh.yAt(val);
            const textY = val === 100 ? y + 1.5 : val === 95 ? y + 5 : y + 3.5;
            return (
              <g key={val}>
                <line
                  x1={PAD.l}
                  y1={y}
                  x2={W - PAD.r}
                  y2={y}
                  className={val === 95 ? "svg-warn-line" : "svg-grid-line"}
                />
                <text
                  x={PAD.l - 6}
                  y={textY}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {val}%
                </text>
              </g>
            );
          })}
          {mdbzs.map((v, i) => {
            if (v < 5) return null;
            const bw = Math.max(5, (plotW / rows.length) * 0.56);
            const yTop = scMdbz.yAt(v);
            const barH = Math.max(0, PAD.t + plotH - yTop);
            return (
              <rect
                key={`dbz-${i}`}
                x={xAt(i) - bw / 2}
                y={yTop}
                width={bw}
                height={barH}
                rx={1}
                fill="#f59e0b"
                opacity="0.32"
              />
            );
          })}
          <path d={buildArea(rhs, scRh.yAt)} fill="#0ea5e9" opacity="0.14" />
          <path
            d={buildPath(rhs, scRh.yAt)}
            fill="none"
            stroke="#0284c7"
            strokeWidth="2.2"
          />
          {renderCrosshair()}
          {renderTimeAxis()}
        </svg>
      </div>

      {/* PANEL 5: TEKANAN UDARA PERMUKAAN LAUT (MSLP) */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Tekanan Permukaan Laut (MSLP)</h4>
            <span>Osilasi barometrik diurnal</span>
          </div>
          <div className="chart-readout mono">
            <span className="dot-pill c-violet">
              <LineSwatch color="#6366f1" />
              {focusRow.mslp_hpa?.toFixed(1) ?? "—"} hPa
            </span>
            <span className="dot-pill c-blue">
              PWAT {focusRow.pwat_mm?.toFixed(1) ?? "—"} mm
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={(e) => handlePointer(e)}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[0, 0.5, 1].map((f, idx) => {
            const val = scMslp.max - f * (scMslp.max - scMslp.min);
            const y = PAD.t + f * plotH;
            return (
              <g key={idx}>
                <line
                  x1={PAD.l}
                  y1={y}
                  x2={W - PAD.r}
                  y2={y}
                  className="svg-grid-line"
                />
                <text
                  x={PAD.l - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {val.toFixed(1)}
                </text>
              </g>
            );
          })}
          <path
            d={buildPath(mslps, scMslp.yAt)}
            fill="none"
            stroke="#6366f1"
            strokeWidth="2.1"
          />
          {renderCrosshair()}
          {renderTimeAxis()}
        </svg>
      </div>

      {/* PANEL 6: MCAPE, MCIN, INDEKS LI & PITA TUTUPAN AWAN */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Energi Konvektif MCAPE, MCIN, Indeks LI & Tutupan Awan</h4>
            <span>
              Kiri: MCAPE (J/kg) · Kanan: LI (°C) · Putus cyan: MCIN (J/kg)
            </span>
          </div>
          <div className="chart-readout mono">
            <span
              className="dot-pill c-amber"
              title="Most Unstable CAPE (J/kg)"
            >
              <LineSwatch color="#ea580c" />
              CAPE {focusRow.mcape_jkg?.toFixed(0) ?? "0"}
            </span>
            <span
              className="dot-pill c-teal"
              title="Most Unstable CIN (J/kg; mendekati 0 = tudung inversi lemah / mudah tumbuh CB)"
            >
              <LineSwatch color="#06b6d4" dash="4,2.5" />
              CIN{" "}
              {focusRow.mcin_jkg != null ? focusRow.mcin_jkg.toFixed(0) : "0"}
            </span>
            <span
              className="dot-pill c-violet"
              title="Lifted Index (°C; negatif = atmosfer labil)"
            >
              <LineSwatch color="#8b5cf6" />
              LI {focusRow.lifted_index?.toFixed(1) ?? "—"}°
            </span>
            <span className="dot-pill c-slate" title="K-Index">
              KI {focusRow.k_index?.toFixed(0) ?? "—"}
            </span>
          </div>
        </div>

        <div className="cloud-legend-bar mono">
          <span className="cloud-leg-item">
            <i style={{ background: "#818cf8" }} />
            Hi (&lt;450 hPa):{" "}
            <strong>{Math.round(focusRow.cloud_high_pct ?? 0)}%</strong>
          </span>
          <span className="cloud-leg-item">
            <i style={{ background: "#0ea5e9" }} />
            Mid (800–450):{" "}
            <strong>{Math.round(focusRow.cloud_mid_pct ?? 0)}%</strong>
          </span>
          <span className="cloud-leg-item">
            <i style={{ background: "#14b8a6" }} />
            Low (&gt;800 hPa):{" "}
            <strong>{Math.round(focusRow.cloud_low_pct ?? 0)}%</strong>
          </span>
          <span className="cloud-leg-note">Pudar 0% → Pekat 100%</span>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={(e) => handlePointer(e, P6_PAD.l, p6PlotW)}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[
            { lbl: "Hi", y: P6_PAD.tCloud, col: "#818cf8" },
            { lbl: "Mid", y: P6_PAD.tCloud + 9, col: "#0ea5e9" },
            { lbl: "Low", y: P6_PAD.tCloud + 18, col: "#14b8a6" },
          ].map((band) => (
            <text
              key={band.lbl}
              x={P6_PAD.l - 5}
              y={band.y + 5.5}
              textAnchor="end"
              fill={band.col}
              style={{ fontSize: "9.2px", fontWeight: 700 }}
              className="mono"
            >
              {band.lbl}
            </text>
          ))}

          {rows.map((r, i) => {
            const cw = p6PlotW / rows.length;
            const x0 = xAt6(i) - cw / 2;
            const wBox = Math.max(2, cw - 1.2);
            const hiPct = Math.max(0, Math.min(100, r.cloud_high_pct ?? 0));
            const midPct = Math.max(0, Math.min(100, r.cloud_mid_pct ?? 0));
            const lowPct = Math.max(0, Math.min(100, r.cloud_low_pct ?? 0));
            const opOf = (pct) => (pct < 3 ? 0 : 0.14 + 0.86 * (pct / 100));

            return (
              <g key={`cld-${i}`}>
                <rect
                  x={x0}
                  y={P6_PAD.tCloud}
                  width={wBox}
                  height={6.5}
                  rx={1}
                  fill="currentColor"
                  opacity="0.06"
                />
                <rect
                  x={x0}
                  y={P6_PAD.tCloud}
                  width={wBox}
                  height={6.5}
                  rx={1}
                  fill="#818cf8"
                  opacity={opOf(hiPct)}
                />

                <rect
                  x={x0}
                  y={P6_PAD.tCloud + 9}
                  width={wBox}
                  height={6.5}
                  rx={1}
                  fill="currentColor"
                  opacity="0.06"
                />
                <rect
                  x={x0}
                  y={P6_PAD.tCloud + 9}
                  width={wBox}
                  height={6.5}
                  rx={1}
                  fill="#0ea5e9"
                  opacity={opOf(midPct)}
                />

                <rect
                  x={x0}
                  y={P6_PAD.tCloud + 18}
                  width={wBox}
                  height={6.5}
                  rx={1}
                  fill="currentColor"
                  opacity="0.06"
                />
                <rect
                  x={x0}
                  y={P6_PAD.tCloud + 18}
                  width={wBox}
                  height={6.5}
                  rx={1}
                  fill="#14b8a6"
                  opacity={opOf(lowPct)}
                />
              </g>
            );
          })}

          {[0, 0.5, 1].map((f, idx) => {
            const valCape = scCape.max - f * scCape.max;
            const valLi = scLi.max - f * (scLi.max - scLi.min);
            const y = P6_PAD.tPlot + f * p6PlotH;
            return (
              <g key={idx}>
                <line
                  x1={P6_PAD.l}
                  y1={y}
                  x2={W - P6_PAD.r}
                  y2={y}
                  className="svg-grid-line"
                />
                <text
                  x={P6_PAD.l - 5}
                  y={y + 3.5}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {valCape.toFixed(0)}
                </text>
                <text
                  x={W - P6_PAD.r + 5}
                  y={y + 3.5}
                  textAnchor="start"
                  fill="#8b5cf6"
                  style={{ fontSize: "10px", fontWeight: 600 }}
                  className="mono"
                >
                  {valLi > 0 ? `+${valLi.toFixed(0)}°` : `${valLi.toFixed(0)}°`}
                </text>
              </g>
            );
          })}

          {scLi.min < 0 && scLi.max > 0 && (
            <line
              x1={P6_PAD.l}
              y1={scLi.yAt(0)}
              x2={W - P6_PAD.r}
              y2={scLi.yAt(0)}
              stroke="#8b5cf6"
              strokeOpacity="0.35"
              strokeWidth="1"
              strokeDasharray="3,3"
            />
          )}

          {/* 1. Kurva MCAPE (oranye) */}
          <path
            d={buildArea(capes, scCape.yAt, P6_PAD.tPlot + p6PlotH, xAt6)}
            fill="#ea580c"
            opacity="0.14"
          />
          <path
            d={buildPath(capes, scCape.yAt, xAt6)}
            fill="none"
            stroke="#ea580c"
            strokeWidth="2.1"
          />

          {/* 2. Kurva MCIN (cyan putus-putus: 0 di atas = tanpa hambatan, makin negatif di bawah) */}
          <path
            d={buildSegmentedPath(cins, scCin.yAt, xAt6)}
            fill="none"
            stroke="#06b6d4"
            strokeWidth="1.8"
            strokeDasharray="4,2.5"
          />

          {/* 3. Kurva LI (ungu utuh) */}
          <path
            d={buildSegmentedPath(lis, scLi.yAt, xAt6)}
            fill="none"
            stroke="#8b5cf6"
            strokeWidth="1.7"
          />

          {renderCrosshair(P6_PAD.tCloud, P6_PAD.tPlot + p6PlotH, xAt6)}
          {renderTimeAxis(xAt6)}
        </svg>
      </div>

      {/* PANEL 7 (KIRI BAWAH): PLAFON AWAN & LEVEL BEKU AVIASI */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Plafon Awan & Level Beku Aviasi (LCL, LFC & 0°C)</h4>
            <span>
              Garis oranye 1k ft: ambang plafon rendah · CTT: suhu puncak awan
            </span>
          </div>
          <div className="chart-readout mono">
            <span
              className="dot-pill c-teal"
              title="Lifting Condensation Level (estimasi tinggi dasar awan AGL)"
            >
              <LineSwatch color="#0d9488" />
              LCL{" "}
              {focusRow.lcl_ft != null
                ? `${Math.round(focusRow.lcl_ft)} ft`
                : "—"}
            </span>
            <span
              className="dot-pill c-blue"
              title="Level of Free Convection (ketinggian konveksi bebas)"
            >
              <LineSwatch color="#0284c7" dash="5,2.5" />
              LFC{" "}
              {focusRow.lfc_ft != null
                ? `${Math.round(focusRow.lfc_ft)} ft`
                : "—"}
            </span>
            <span
              className="dot-pill c-violet"
              title="Freezing Level 0°C (batas potensi icing pesawat)"
            >
              <LineSwatch color="#6366f1" dash="2,2.4" />
              0°C{" "}
              {focusRow.freezing_level_ft != null
                ? `${Math.round(focusRow.freezing_level_ft)} ft`
                : "—"}
            </span>
            <span
              className={`dot-pill ${
                focusRow.ctt_c != null && focusRow.ctt_c <= -50
                  ? "c-red"
                  : focusRow.ctt_c != null && focusRow.ctt_c <= -20
                    ? "c-amber"
                    : "c-slate"
              }`}
              title="Cloud Top Temperature (suhu puncak awan; ≤ -50°C indikasi CB)"
            >
              CTT{" "}
              {focusRow.ctt_c != null ? `${focusRow.ctt_c.toFixed(1)}°C` : "—"}
            </span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={(e) => handlePointer(e)}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {altTicks.map((ft) => {
            const y = yAtAlt(ft);
            const isWarn = ft === 1000;
            return (
              <g key={ft}>
                <line
                  x1={PAD.l}
                  y1={y}
                  x2={W - PAD.r}
                  y2={y}
                  stroke={isWarn ? "#f59e0b" : undefined}
                  strokeDasharray={isWarn ? "4,3" : undefined}
                  strokeWidth={isWarn ? "1.1" : undefined}
                  className={isWarn ? undefined : "svg-grid-line"}
                />
                <text
                  x={PAD.l - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {ft / 1000}k
                </text>
              </g>
            );
          })}

          {/* 1. Kurva titik-titik ungu: Freezing Level 0°C */}
          <path
            d={buildSegmentedPath(fzlvls, yAtAlt)}
            fill="none"
            stroke="#6366f1"
            strokeWidth="2.0"
            strokeDasharray="2.2,2.6"
            strokeLinecap="round"
          />

          {/* 2. Kurva putus-putus biru: LFC (terputus otomatis bila stabil/null) */}
          <path
            d={buildSegmentedPath(lfcs, yAtAlt)}
            fill="none"
            stroke="#0284c7"
            strokeWidth="1.9"
            strokeDasharray="6,3"
          />
          {lfcs.map((v, i) => {
            if (v == null || !Number.isFinite(Number(v))) return null;
            const prevValid =
              i > 0 &&
              lfcs[i - 1] != null &&
              Number.isFinite(Number(lfcs[i - 1]));
            const nextValid =
              i < lfcs.length - 1 &&
              lfcs[i + 1] != null &&
              Number.isFinite(Number(lfcs[i + 1]));
            if (prevValid || nextValid) return null;
            return (
              <circle
                key={`lfc-pt-${i}`}
                cx={xAt(i)}
                cy={yAtAlt(v)}
                r={2.5}
                fill="#0284c7"
              />
            );
          })}

          {/* 3. Area & kurva utuh toska: Dasar Awan LCL */}
          <path d={buildArea(lcls, yAtAlt)} fill="#0d9488" opacity="0.12" />
          <path
            d={buildSegmentedPath(lcls, yAtAlt)}
            fill="none"
            stroke="#0d9488"
            strokeWidth="2.3"
          />

          {/* Penanda visual di bagian atas bila CTT <= -50°C (puncak awan CB dingin) */}
          {rows.map((r, i) =>
            r.ctt_c != null && r.ctt_c <= -50 ? (
              <circle
                key={`cb-${i}`}
                cx={xAt(i)}
                cy={PAD.t + 4}
                r={2.4}
                fill="#e11d48"
                opacity="0.85"
              />
            ) : null,
          )}

          {renderCrosshair()}
          {renderTimeAxis()}
        </svg>
      </div>

      {/* PANEL 8 (KANAN BAWAH): TABEL REKAP EKSTREM & INDEKS ATMOSFER 24 JAM */}
      <div className="chart-card extremes-card">
        <div className="chart-head">
          <div>
            <h4>Rekap Ekstrem & Indeks Atmosfer 24 Jam</h4>
            <span>Klik baris untuk melompat ke jam kritis ({stationCode})</span>
          </div>
          <div className="chart-readout mono">
            <span
              className={`status-pill ${
                hasHighAlert
                  ? "is-high"
                  : alertCount > 0
                    ? "is-warn"
                    : "is-safe"
              }`}
            >
              {alertCount === 0
                ? "7 Parameter Aman"
                : `${alertCount} Parameter Waspada`}
            </span>
          </div>
        </div>

        <div className="extremes-table-wrap">
          <table className="extremes-table mono">
            <thead>
              <tr>
                <th>Parameter / Indeks</th>
                <th>Nilai Kritis</th>
                <th>Jam Valid</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {extremesSummary.map((item) => {
                const fh = item.row?.forecast_hour;
                const isSelected = fh != null && fh === activeHour;
                return (
                  <tr
                    key={item.key}
                    className={isSelected ? "is-active-row" : ""}
                    onClick={() => fh != null && onSelectHour(fh)}
                    title={
                      fh != null
                        ? `Klik untuk melihat jam +${String(fh).padStart(2, "0")}j`
                        : ""
                    }
                  >
                    <td>
                      <div className="ext-param-name">{item.label}</div>
                      {item.sub && (
                        <div className="ext-param-sub">{item.sub}</div>
                      )}
                    </td>
                    <td className="ext-val">{item.value}</td>
                    <td className="ext-time">
                      {item.row ? (
                        <>
                          +{String(fh).padStart(2, "0")}j ·{" "}
                          {formatShortHour(item.row.valid_time_utc, useWita)}
                          {useWita ? "" : "Z"}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span className={`status-pill is-${item.level}`}>
                        {item.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. PROFIL VERTIKAL ATMOSFER (SFC & 1000 HPA DI BAWAH -> 200 HPA DI ATAS)
// ============================================================================
export function SoundingDiagram({
  soundingRows = [],
  pointRows = [],
  activeHour,
  onSelectHour,
}) {
  // Langkah 3-jaman adaptif mengikuti jendela run (+00..+24 atau +06..+30)
  const threeHourSteps = useMemo(() => {
    const validTimes = new Set(soundingRows.map((s) => s.valid_time_utc));
    const fromDb = pointRows
      .filter((p) => validTimes.has(p.valid_time_utc))
      .map((p) => p.forecast_hour);
    if (fromDb.length) return Array.from(new Set(fromDb)).sort((a, b) => a - b);
    const fallback = pointRows
      .filter((p) => p.forecast_hour % 3 === 0)
      .map((p) => p.forecast_hour);
    return fallback.length ? fallback : [0, 3, 6, 9, 12, 15, 18, 21, 24];
  }, [pointRows, soundingRows]);

  const snappedHour = useMemo(() => {
    if (!threeHourSteps.length) return 0;
    return threeHourSteps.reduce((best, h) =>
      Math.abs(h - activeHour) < Math.abs(best - activeHour) ? h : best,
    );
  }, [threeHourSteps, activeHour]);

  const targetPoint =
    pointRows.find((r) => r.forecast_hour === snappedHour) || pointRows[0];

  const upperLevels = soundingRows
    .filter(
      (s) =>
        targetPoint &&
        s.valid_time_utc === targetPoint.valid_time_utc &&
        s.temp_c != null,
    )
    .sort((a, b) => b.pressure_hpa - a.pressure_hpa);

  const sfcLevel =
    targetPoint && targetPoint.temp_2m_c != null
      ? {
          pressure_hpa: Math.max(
            1008,
            Math.round(targetPoint.mslp_hpa || 1012),
          ),
          height_m: 10,
          temp_c: targetPoint.temp_2m_c,
          td_c: targetPoint.td_2m_c,
          wspd_kt: targetPoint.wspd_10m_kt,
          wdir_deg: targetPoint.wdir_10m_deg,
          isSfc: true,
        }
      : null;

  const prof = sfcLevel ? [sfcLevel, ...upperLevels] : upperLevels;

  const W = 520;
  const H = 410;
  const PAD = { l: 50, r: 106, t: 22, b: 36 };
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;

  const sfcGap = 30;
  const upperPlotH = plotH - sfcGap;
  const logMax = Math.log(1000);
  const logMin = Math.log(190);

  const yOfP = (p) =>
    PAD.t + ((Math.log(p) - logMin) / (logMax - logMin)) * upperPlotH;

  const yOfLevel = (lv) => {
    if (lv.isSfc) return PAD.t + plotH;
    return yOfP(Math.min(1000, Math.max(190, lv.pressure_hpa)));
  };

  const tMin = -62;
  const tMax = 38;
  const xOfT = (t) => PAD.l + ((Number(t) - tMin) / (tMax - tMin)) * plotW;

  const tPath = prof
    .filter((lv) => lv.temp_c != null)
    .map(
      (lv, i) =>
        `${i === 0 ? "M" : "L"}${xOfT(lv.temp_c).toFixed(1)},${yOfLevel(lv).toFixed(1)}`,
    )
    .join(" ");

  const tdPath = prof
    .filter((lv) => lv.td_c != null)
    .map(
      (lv, i) =>
        `${i === 0 ? "M" : "L"}${xOfT(lv.td_c).toFixed(1)},${yOfLevel(lv).toFixed(1)}`,
    )
    .join(" ");

  const refLevels = [200, 300, 400, 500, 700, 850, 925, 1000];
  const barbX = W - 26;

  return (
    <div className="diag-card">
      <div className="diag-head">
        <div>
          <h3>Vertical Sounding Profile (SFC – 200 hPa)</h3>
          <p className="mono">
            T (merah) · Td (toska) · Wind Barbs · +
            {String(snappedHour).padStart(2, "0")}h (
            {targetPoint
              ? `${formatShortHour(targetPoint.valid_time_utc, false)} UTC`
              : "—"}
            )
          </p>
        </div>
        <div className="step-pills">
          {threeHourSteps.map((h) => (
            <button
              key={h}
              type="button"
              className={snappedHour === h ? "mini-pill active" : "mini-pill"}
              onClick={() => onSelectHour(h)}
            >
              +{String(h).padStart(2, "0")}
            </button>
          ))}
        </div>
      </div>

      {!prof.length ? (
        <div className="empty-box">Data profil vertikal belum tersedia.</div>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="sounding-svg">
            <defs>
              <clipPath id="sounding-plot-clip">
                <rect
                  x={PAD.l}
                  y={PAD.t - 6}
                  width={plotW}
                  height={plotH + 12}
                />
              </clipPath>
            </defs>

            {[-60, -40, -20, 0, 20, 35].map((tc) => {
              const x = xOfT(tc);
              return (
                <g key={tc}>
                  <line
                    x1={x}
                    y1={PAD.t}
                    x2={x}
                    y2={PAD.t + plotH}
                    className={tc === 0 ? "svg-zero-line" : "svg-grid-line"}
                  />
                  <text
                    x={x}
                    y={H - 10}
                    textAnchor="middle"
                    className="svg-axis-txt mono"
                  >
                    {tc}°C
                  </text>
                </g>
              );
            })}

            {refLevels.map((p) => {
              const y = yOfP(p);
              const match = upperLevels.find((r) => r.pressure_hpa === p);
              return (
                <g key={p}>
                  <line
                    x1={PAD.l}
                    y1={y}
                    x2={PAD.l + plotW}
                    y2={y}
                    className="svg-grid-line"
                  />
                  <text
                    x={PAD.l - 7}
                    y={y + 3.5}
                    textAnchor="end"
                    className="svg-axis-txt mono"
                  >
                    {p}
                  </text>
                  {match?.height_m != null && (
                    <text
                      x={PAD.l + plotW + 6}
                      y={y + 3.5}
                      className="svg-axis-txt mono"
                    >
                      {(match.height_m / 1000).toFixed(1)}km
                    </text>
                  )}
                </g>
              );
            })}

            {sfcLevel && (
              <g>
                <line
                  x1={PAD.l}
                  y1={PAD.t + plotH}
                  x2={PAD.l + plotW}
                  y2={PAD.t + plotH}
                  className="svg-sfc-line"
                />
                <text
                  x={PAD.l - 7}
                  y={PAD.t + plotH + 3.5}
                  textAnchor="end"
                  className="svg-sfc-txt mono"
                >
                  SFC
                </text>
                <text
                  x={PAD.l + plotW + 6}
                  y={PAD.t + plotH + 3.5}
                  className="svg-sfc-txt mono"
                >
                  0.0km
                </text>
              </g>
            )}

            <g clipPath="url(#sounding-plot-clip)">
              {prof.length > 1 && (
                <polygon
                  points={[
                    ...prof.map(
                      (lv) =>
                        `${xOfT(lv.temp_c).toFixed(1)},${yOfLevel(lv).toFixed(1)}`,
                    ),
                    ...[...prof]
                      .reverse()
                      .map(
                        (lv) =>
                          `${xOfT(lv.td_c ?? lv.temp_c).toFixed(1)},${yOfLevel(lv).toFixed(1)}`,
                      ),
                  ].join(" ")}
                  fill="#0284c7"
                  opacity="0.1"
                />
              )}

              <path
                d={tdPath}
                fill="none"
                stroke="#0d9488"
                strokeWidth="2"
                strokeDasharray="4,3"
              />
              <path d={tPath} fill="none" stroke="#dc2626" strokeWidth="2.2" />

              {prof.map((lv, idx) => {
                const y = yOfLevel(lv);
                return (
                  <g
                    key={`pt-${lv.isSfc ? "SFC" : `${lv.pressure_hpa}-${idx}`}`}
                  >
                    <circle
                      cx={xOfT(lv.temp_c)}
                      cy={y}
                      r={lv.isSfc ? 3.4 : 2.8}
                      fill="#dc2626"
                    />
                    {lv.td_c != null && (
                      <circle
                        cx={xOfT(lv.td_c)}
                        cy={y}
                        r={lv.isSfc ? 3.0 : 2.5}
                        fill="#0d9488"
                      />
                    )}
                  </g>
                );
              })}
            </g>

            <line
              x1={barbX}
              y1={PAD.t}
              x2={barbX}
              y2={PAD.t + plotH}
              stroke="currentColor"
              strokeOpacity="0.22"
            />
            {prof.map((lv, idx) => {
              const y = yOfLevel(lv);
              return (
                <WindBarbGlyph
                  key={`wb-${lv.isSfc ? "SFC" : `${lv.pressure_hpa}-${idx}`}`}
                  x={barbX}
                  y={y}
                  wspdKt={lv.wspd_kt}
                  wdirDeg={lv.wdir_deg}
                  size={18}
                />
              );
            })}
          </svg>

          <div className="diag-footer mono">
            <span>
              LCL:{" "}
              {targetPoint?.lcl_ft
                ? `${Math.round(targetPoint.lcl_ft)} ft`
                : "—"}
            </span>
            <span>
              FZLVL 0°C:{" "}
              {targetPoint?.freezing_level_ft
                ? `${Math.round(targetPoint.freezing_level_ft)} ft`
                : "—"}
            </span>
            <span>
              MCIN:{" "}
              {targetPoint?.mcin_jkg != null
                ? `${targetPoint.mcin_jkg.toFixed(0)} J/kg`
                : "—"}
            </span>
            <span>LI: {targetPoint?.lifted_index?.toFixed(1) ?? "—"}°C</span>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 3. DIAGRAM WINDROSE INTERAKTIF 16 ARAH (DISTRIBUSI 24 JAM)
// ============================================================================
export function WindroseDiagram({ pointRows = [], station }) {
  const [hoverSector, setHoverSector] = useState(null);
  const wr = computeWindroseData(pointRows);

  // Perhitungan Statistik Angin 24 Jam & Pergeseran per Blok 6 Jam
  const windSummary = useMemo(() => {
    if (!pointRows.length) return null;

    const sorted = [...pointRows].sort(
      (a, b) => (a.forecast_hour ?? 0) - (b.forecast_hour ?? 0),
    );

    let sumSpd = 0;
    let cntSpd = 0;
    let sumU = 0;
    let sumV = 0;
    let cntVec = 0;

    sorted.forEach((r) => {
      const spd = Number(r.wspd_10m_kt);
      const dir = Number(r.wdir_10m_deg);
      if (Number.isFinite(spd)) {
        sumSpd += spd;
        cntSpd += 1;
        if (Number.isFinite(dir)) {
          const rad = (dir * Math.PI) / 180;
          sumU += -spd * Math.sin(rad);
          sumV += -spd * Math.cos(rad);
          cntVec += 1;
        }
      }
    });

    const meanSpd = cntSpd ? sumSpd / cntSpd : null;
    const meanU = cntVec ? sumU / cntVec : 0;
    const meanV = cntVec ? sumV / cntVec : 0;
    const vecSpd = cntVec ? Math.hypot(meanU, meanV) : null;
    const vecDir =
      cntVec && vecSpd > 0.05
        ? (((270 - (Math.atan2(meanV, meanU) * 180) / Math.PI) % 360) + 360) %
          360
        : null;
    const persistence =
      meanSpd && meanSpd > 0.2 && vecSpd != null
        ? Math.min(100, (vecSpd / meanSpd) * 100)
        : 0;

    const maxWspd = findExtremeRow(sorted, (r) => r.wspd_10m_kt, "max");
    const maxGust = findExtremeRow(sorted, (r) => r.wgust_10m_kt, "max");
    const maxCw = findExtremeRow(sorted, (r) => r.rwy_crosswind_kt, "max");
    const maxLlws = findExtremeRow(sorted, (r) => r.llws_kt, "max");

    // Bagi jendela waktu menjadi 4 blok 6-jaman berurutan
    const total = sorted.length;
    const baseSize = Math.max(1, Math.floor(total / 4));
    const blocks = [0, 1, 2, 3]
      .map((bIdx) => {
        const start = bIdx * baseSize;
        const end = bIdx === 3 ? total : (bIdx + 1) * baseSize;
        const slice = sorted.slice(start, end);
        if (!slice.length) return null;

        let bSpdSum = 0;
        let bCnt = 0;
        let bUSum = 0;
        let bVSum = 0;
        let bVCnt = 0;
        let bMaxGust = null;

        slice.forEach((r) => {
          const s = Number(r.wspd_10m_kt);
          const d = Number(r.wdir_10m_deg);
          const g = Number(r.wgust_10m_kt);
          if (Number.isFinite(s)) {
            bSpdSum += s;
            bCnt += 1;
            if (Number.isFinite(d)) {
              const rad = (d * Math.PI) / 180;
              bUSum += -s * Math.sin(rad);
              bVSum += -s * Math.cos(rad);
              bVCnt += 1;
            }
          }
          if (Number.isFinite(g) && (bMaxGust == null || g > bMaxGust)) {
            bMaxGust = g;
          }
        });

        const avgSpd = bCnt ? bSpdSum / bCnt : 0;
        const uAvg = bVCnt ? bUSum / bVCnt : 0;
        const vAvg = bVCnt ? bVSum / bVCnt : 0;
        const vMag = Math.hypot(uAvg, vAvg);
        const domDeg =
          bVCnt && vMag > 0.1
            ? (((270 - (Math.atan2(vAvg, uAvg) * 180) / Math.PI) % 360) + 360) %
              360
            : null;
        const isCalm = avgSpd < 1.5 && vMag < 1.0;

        const first = slice[0];
        const last = slice[slice.length - 1];
        const h0 = formatShortHour(first.valid_time_utc, false).slice(0, 2);
        const h1 = formatShortHour(last.valid_time_utc, false).slice(0, 2);

        return {
          key: `blk-${bIdx}`,
          timeRange: `${h0}–${h1}Z`,
          leadRange: `+${String(first.forecast_hour).padStart(2, "0")}–${String(last.forecast_hour).padStart(2, "0")}j`,
          domDir: isCalm
            ? "CALM"
            : domDeg != null
              ? degToCompass(domDeg)
              : "VRB",
          domDeg: isCalm ? null : domDeg,
          avgSpd,
          maxGust: bMaxGust,
        };
      })
      .filter(Boolean);

    return {
      meanSpd,
      vecSpd,
      vecDir,
      persistence,
      maxWspd,
      maxGust,
      maxCw,
      maxLlws,
      blocks,
    };
  }, [pointRows]);

  const SIZE = 360;
  const CX = SIZE / 2;
  const CY = SIZE / 2;
  const INNER_R = 24;
  const OUTER_R = 136;
  const usableR = OUTER_R - INNER_R;
  const halfAngleRad = ((22.5 * 0.78) / 2) * (Math.PI / 180);

  const polar = (r, degMet) => {
    const rad = ((degMet - 90) * Math.PI) / 180;
    return [CX + r * Math.cos(rad), CY + r * Math.sin(rad)];
  };

  const makeWedgePath = (r0, r1, centerDeg) => {
    const a1 = centerDeg - (halfAngleRad * 180) / Math.PI;
    const a2 = centerDeg + (halfAngleRad * 180) / Math.PI;
    const [x1, y1] = polar(r0, a1);
    const [x2, y2] = polar(r1, a1);
    const [x3, y3] = polar(r1, a2);
    const [x4, y4] = polar(r0, a2);
    return `M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} A${r1.toFixed(1)},${r1.toFixed(1)} 0 0,1 ${x3.toFixed(1)},${y3.toFixed(1)} L${x4.toFixed(1)},${y4.toFixed(1)} A${r0.toFixed(1)},${r0.toFixed(1)} 0 0,0 ${x1.toFixed(1)},${y1.toFixed(1)} Z`;
  };

  const rings = [0.25, 0.5, 0.75, 1.0];

  return (
    <div className="diag-card">
      <div className="diag-head">
        <div>
          <h3>Windrose 10m · Distribusi 24 Jam ({station.short})</h3>
          <p>
            Dominan dari <strong className="mono">{wr.dominantDir}</strong> (
            {wr.dominantPct.toFixed(0)}%) · Calm{" "}
            <strong className="mono">{wr.calmPct.toFixed(0)}%</strong>
          </p>
        </div>
        <div className="windrose-legend">
          {WINDROSE_BINS.map((b) => (
            <span key={b.key} className="wr-leg-item">
              <i style={{ background: b.color }} />
              {b.label}
            </span>
          ))}
        </div>
      </div>

      <div className="windrose-body">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="windrose-svg">
          {rings.map((f, idx) => {
            const r = INNER_R + f * usableR;
            const pctVal = Math.round(f * wr.maxScalePct);
            return (
              <g key={idx}>
                <circle cx={CX} cy={CY} r={r} className="wr-ring" />
                <text x={CX + 4} y={CY - r + 10} className="svg-axis-txt mono">
                  {pctVal}%
                </text>
              </g>
            );
          })}

          {COMPASS_16.map((dir, i) => {
            const deg = i * 22.5;
            const [xEnd, yEnd] = polar(OUTER_R, deg);
            const [xLbl, yLbl] = polar(OUTER_R + 16, deg);
            const isMajor = i % 2 === 0;
            return (
              <g key={dir}>
                <line
                  x1={CX}
                  y1={CY}
                  x2={xEnd}
                  y2={yEnd}
                  className="wr-spoke"
                />
                {isMajor && (
                  <text
                    x={xLbl}
                    y={yLbl + 3.5}
                    textAnchor="middle"
                    className={
                      i % 4 === 0 ? "wr-dir-major mono" : "svg-axis-txt mono"
                    }
                  >
                    {dir}
                  </text>
                )}
              </g>
            );
          })}

          {station.rwyHdg != null &&
            (() => {
              const [rx1, ry1] = polar(OUTER_R + 4, station.rwyHdg);
              const [rx2, ry2] = polar(
                OUTER_R + 4,
                (station.rwyHdg + 180) % 360,
              );
              return (
                <line
                  x1={rx1}
                  y1={ry1}
                  x2={rx2}
                  y2={ry2}
                  stroke="#0284c7"
                  strokeWidth="1.6"
                  strokeDasharray="5,4"
                />
              );
            })()}

          {wr.sectors.map((sec) => {
            let accPct = 0;
            return (
              <g
                key={sec.dir}
                onMouseEnter={() => setHoverSector(sec)}
                onMouseLeave={() => setHoverSector(null)}
                className="wr-sector-group"
              >
                {sec.pcts.map((pct, bIdx) => {
                  if (pct <= 0) return null;
                  const r0 = INNER_R + (accPct / wr.maxScalePct) * usableR;
                  accPct += pct;
                  const r1 = INNER_R + (accPct / wr.maxScalePct) * usableR;
                  return (
                    <path
                      key={bIdx}
                      d={makeWedgePath(r0, r1, sec.angle)}
                      fill={WINDROSE_BINS[bIdx].color}
                      opacity="0.9"
                    />
                  );
                })}
              </g>
            );
          })}

          <circle cx={CX} cy={CY} r={INNER_R} className="wr-hub" />
          <text
            x={CX}
            y={CY + 3.5}
            textAnchor="middle"
            className="svg-axis-txt mono"
          >
            {wr.calmPct.toFixed(0)}%
          </text>
        </svg>
      </div>

      <div className="diag-footer mono">
        {hoverSector ? (
          <span>
            Sektor <strong>{hoverSector.dir}</strong> ({hoverSector.angle}°):{" "}
            <strong>{hoverSector.totalPct.toFixed(1)}%</strong> kejadian dari{" "}
            {pointRows.length} jam prakiraan
          </span>
        ) : (
          <span>
            {station.rwyHdg != null
              ? "Garis biru putus-putus: orientasi landasan RWY 04/22 (044.4°–224.4° True)"
              : "Arah kelopak menunjukkan dari mana angin permukaan berhembus"}
          </span>
        )}
      </div>

      {/* STRIP 4 METRIK STATISTIK ANGIN 24 JAM & PERGESERAN PER BLOK 6 JAM */}
      {windSummary && (
        <div className="wr-extra-wrap">
          <div className="wr-stats-strip mono">
            <div className="wr-stat-box">
              <div className="wr-stat-lbl">Rata-rata & Maks 10m</div>
              <div className="wr-stat-val">
                {windSummary.meanSpd != null
                  ? `${windSummary.meanSpd.toFixed(1)} kt`
                  : "—"}
              </div>
              <div className="wr-stat-sub">
                Maks{" "}
                {windSummary.maxWspd.val != null
                  ? `${windSummary.maxWspd.val.toFixed(1)} kt`
                  : "—"}{" "}
                {windSummary.maxWspd.row
                  ? `(${formatShortHour(windSummary.maxWspd.row.valid_time_utc, false)}Z)`
                  : ""}
              </div>
            </div>

            <div className="wr-stat-box">
              <div className="wr-stat-lbl">Puncak Gust 24j</div>
              <div className="wr-stat-val">
                {windSummary.maxGust.val != null
                  ? `${windSummary.maxGust.val.toFixed(1)} kt`
                  : "—"}
              </div>
              <div className="wr-stat-sub">
                {windSummary.maxGust.row
                  ? `+${String(windSummary.maxGust.row.forecast_hour).padStart(2, "0")}j · ${formatShortHour(windSummary.maxGust.row.valid_time_utc, false)}Z`
                  : "—"}
              </div>
            </div>

            <div className="wr-stat-box">
              <div className="wr-stat-lbl">Vektor Resultan</div>
              <div className="wr-stat-val">
                {windSummary.vecDir != null
                  ? `${degToCompass(windSummary.vecDir)} ${windSummary.vecSpd.toFixed(1)} kt`
                  : "CALM"}
              </div>
              <div className="wr-stat-sub">
                {windSummary.vecDir != null
                  ? `${Math.round(windSummary.vecDir)}° · Persist ${Math.round(windSummary.persistence)}%`
                  : "Aliran variabel"}
              </div>
            </div>

            {station.rwyHdg != null ? (
              <div className="wr-stat-box">
                <div className="wr-stat-lbl">Crosswind Maks</div>
                <div className="wr-stat-val">
                  {windSummary.maxCw.val != null
                    ? `CW ${windSummary.maxCw.val.toFixed(1)} kt`
                    : "—"}
                </div>
                <div className="wr-stat-sub">
                  {windSummary.maxCw.row
                    ? `+${String(windSummary.maxCw.row.forecast_hour).padStart(2, "0")}j · ${formatShortHour(windSummary.maxCw.row.valid_time_utc, false)}Z`
                    : "RWY 04/22"}
                </div>
              </div>
            ) : (
              <div className="wr-stat-box">
                <div className="wr-stat-lbl">Wind Shear Maks</div>
                <div className="wr-stat-val">
                  {windSummary.maxLlws.val != null
                    ? `${windSummary.maxLlws.val.toFixed(1)} kt`
                    : "—"}
                </div>
                <div className="wr-stat-sub">
                  {windSummary.maxLlws.row
                    ? `+${String(windSummary.maxLlws.row.forecast_hour).padStart(2, "0")}j · ${formatShortHour(windSummary.maxLlws.row.valid_time_utc, false)}Z`
                    : "10m–925 hPa"}
                </div>
              </div>
            )}
          </div>

          <div className="wr-shift-block">
            <div className="wr-shift-head mono">
              <span>Pergeseran Angin per Blok 6 Jam (UTC)</span>
              <span>Arah · Rata-rata · Gust</span>
            </div>

            <div className="wr-shift-grid mono">
              {windSummary.blocks.map((blk) => (
                <div key={blk.key} className="wr-shift-card">
                  <div className="wr-shift-top">
                    <strong>{blk.timeRange}</strong>
                    <span>{blk.leadRange}</span>
                  </div>

                  <div className="wr-shift-dir">
                    {blk.domDeg != null && (
                      <svg
                        width="12"
                        height="12"
                        viewBox="-6 -6 12 12"
                        className="wr-dir-arrow"
                      >
                        <g transform={`rotate(${(blk.domDeg + 180) % 360})`}>
                          <path
                            d="M0,-4.8 L3.2,3.6 L0,1.8 L-3.2,3.6 Z"
                            fill="currentColor"
                          />
                        </g>
                      </svg>
                    )}
                    <span>{blk.domDir}</span>
                  </div>

                  <div className="wr-shift-meta">
                    <span>Avg {blk.avgSpd.toFixed(1)}</span>
                    <span
                      className={
                        blk.maxGust != null && blk.maxGust >= 15
                          ? "wr-gust-warn"
                          : ""
                      }
                    >
                      G {blk.maxGust != null ? blk.maxGust.toFixed(0) : "—"} kt
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
