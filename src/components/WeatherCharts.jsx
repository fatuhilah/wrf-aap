import React, { useState } from "react";
import {
  COMPASS_16,
  WINDROSE_BINS,
  computeWindroseData,
  degToCompass,
  formatShortHour,
} from "../constants/wrfConfig";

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
// 1. SEMUA GRAFIK TREN PARAMETER 24 JAM (TANPA DROPDOWN, FULL UTC)
// ============================================================================
export function AllTrendsGrid({
  rows = [],
  activeHour,
  onSelectHour,
  useWita = false,
  stationCode,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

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
  const H = 164;
  const PAD = { l: 38, r: 16, t: 16, b: 26 };
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const n = Math.max(rows.length - 1, 1);
  const xAt = (i) => PAD.l + (i / n) * plotW;

  const makeScale = (
    vals,
    padRatio = 0.12,
    fixedMin = null,
    fixedMax = null,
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
      PAD.t + (1 - (Number(v ?? min) - min) / (max - min)) * plotH;
    return { min, max, yAt };
  };

  const buildPath = (vals, yAt) => {
    let d = "";
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(Number(v))) return;
      d += `${d ? " L" : "M"}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`;
    });
    return d;
  };

  const buildArea = (vals, yAt) => {
    const pts = [];
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(Number(v))) return;
      pts.push({ x: xAt(i), y: yAt(v) });
    });
    if (!pts.length) return "";
    const base = PAD.t + plotH;
    const line = pts
      .map(
        (p, idx) =>
          `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`,
      )
      .join(" ");
    return `${line} L${pts[pts.length - 1].x.toFixed(1)},${base} L${pts[0].x.toFixed(1)},${base} Z`;
  };

  const handlePointer = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const ratio = Math.max(0, Math.min(1, (relX - PAD.l) / plotW));
    setHoverIdx(Math.round(ratio * n));
  };

  const renderTimeAxis = () =>
    rows.map((r, i) => {
      if (i % 4 !== 0 && i !== rows.length - 1) return null;
      return (
        <text
          key={i}
          x={xAt(i)}
          y={H - 6}
          textAnchor="middle"
          className="svg-axis-txt mono"
        >
          {formatShortHour(r.valid_time_utc, useWita)}
          {useWita ? "" : "Z"}
        </text>
      );
    });

  const renderCrosshair = () => {
    const cx = xAt(focusIdx);
    const activeX = xAt(
      Math.max(
        0,
        rows.findIndex((r) => r.forecast_hour === activeHour),
      ),
    );
    return (
      <>
        <line
          x1={activeX}
          y1={PAD.t}
          x2={activeX}
          y2={PAD.t + plotH}
          className="svg-active-line"
        />
        {hoverIdx != null && (
          <line
            x1={cx}
            y1={PAD.t}
            x2={cx}
            y2={PAD.t + plotH}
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
  const scRh = makeScale(rhs, 0, 40, 100);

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

  const capes = rows.map((r) => r.mcape_jkg ?? 0);
  const scCape = makeScale(capes, 0, 0, Math.max(1000, ...capes) * 1.12);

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
              T {focusRow.temp_2m_c?.toFixed(1) ?? "—"}°C
            </span>
            <span className="dot-pill c-teal">
              Td {focusRow.td_2m_c?.toFixed(1) ?? "—"}°C
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={handlePointer}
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
              {focusRow.rain_1h_mm?.toFixed(1) ?? "0.0"} mm/j
            </span>
            <span className="dot-pill c-violet">
              Σ {focusRow.rain_acc_mm?.toFixed(1) ?? "0.0"} mm
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={handlePointer}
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
            strokeWidth="2"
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
            <span>Arah kompas & kecepatan knot ({stationCode})</span>
          </div>
          <div className="chart-readout mono">
            <span className="dot-pill c-blue">
              {degToCompass(focusRow.wdir_10m_deg)}{" "}
              {focusRow.wspd_10m_kt?.toFixed(1) ?? "—"} kt
            </span>
            <span className="dot-pill c-amber">
              Gust {focusRow.wgust_10m_kt?.toFixed(1) ?? "—"} kt
            </span>
            <span className="dot-pill c-red">
              LLWS {focusRow.llws_kt?.toFixed(1) ?? "—"} kt
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={handlePointer}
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
            opacity="0.12"
          />
          <path
            d={buildPath(gusts, scWind.yAt)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeDasharray="3,3"
          />
          <path
            d={buildPath(llws, scWind.yAt)}
            fill="none"
            stroke="#ef4444"
            strokeWidth="1.5"
          />
          <path
            d={buildPath(wspds, scWind.yAt)}
            fill="none"
            stroke="#0284c7"
            strokeWidth="2.2"
          />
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
            <span>Garis batas 90% menandai ambang kondensasi permukaan</span>
          </div>
          <div className="chart-readout mono">
            <span className="dot-pill c-teal">
              RH {focusRow.rh_2m_pct?.toFixed(0) ?? "—"}%
            </span>
            <span className="dot-pill c-amber">
              Radar {focusRow.mdbz?.toFixed(1) ?? "—"} dBZ
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={handlePointer}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[40, 70, 90, 100].map((val) => {
            const y = scRh.yAt(val);
            return (
              <g key={val}>
                <line
                  x1={PAD.l}
                  y1={y}
                  x2={W - PAD.r}
                  y2={y}
                  className={val === 90 ? "svg-warn-line" : "svg-grid-line"}
                />
                <text
                  x={PAD.l - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="svg-axis-txt mono"
                >
                  {val}%
                </text>
              </g>
            );
          })}
          <path d={buildArea(rhs, scRh.yAt)} fill="#0ea5e9" opacity="0.14" />
          <path
            d={buildPath(rhs, scRh.yAt)}
            fill="none"
            stroke="#0284c7"
            strokeWidth="2.1"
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
            <span className="dot-pill c-slate">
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
          onMouseMove={handlePointer}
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

      {/* PANEL 6: LABILITAS KONVEKTIF (MCAPE) & TUTUPAN AWAN BERLAPIS */}
      <div className="chart-card">
        <div className="chart-head">
          <div>
            <h4>Energi Konvektif MCAPE & Tutupan Awan</h4>
            <span>
              Kurva oranye: MCAPE · Pita atas: awan Tinggi/Menengah/Rendah
            </span>
          </div>
          <div className="chart-readout mono">
            <span className="dot-pill c-amber">
              CAPE {focusRow.mcape_jkg?.toFixed(0) ?? "0"} J/kg
            </span>
            <span className="dot-pill c-slate">
              KI {focusRow.k_index?.toFixed(1) ?? "—"}
            </span>
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="trend-svg"
          onMouseMove={handlePointer}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => onSelectHour(focusRow.forecast_hour)}
        >
          {[0, 0.5, 1].map((f, idx) => {
            const val = scCape.max - f * scCape.max;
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
          {rows.map((r, i) => {
            const cw = plotW / rows.length;
            const x0 = xAt(i) - cw / 2;
            return (
              <g key={i}>
                <rect
                  x={x0}
                  y={PAD.t + 2}
                  width={cw - 1}
                  height={5}
                  fill="#64748b"
                  opacity={(r.cloud_high_pct ?? 0) / 130}
                />
                <rect
                  x={x0}
                  y={PAD.t + 8}
                  width={cw - 1}
                  height={5}
                  fill="#0284c7"
                  opacity={(r.cloud_mid_pct ?? 0) / 120}
                />
                <rect
                  x={x0}
                  y={PAD.t + 14}
                  width={cw - 1}
                  height={5}
                  fill="#0f766e"
                  opacity={(r.cloud_low_pct ?? 0) / 110}
                />
              </g>
            );
          })}
          <path
            d={buildArea(capes, scCape.yAt)}
            fill="#ea580c"
            opacity="0.14"
          />
          <path
            d={buildPath(capes, scCape.yAt)}
            fill="none"
            stroke="#ea580c"
            strokeWidth="2.1"
          />
          {renderCrosshair()}
          {renderTimeAxis()}
        </svg>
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
  const snappedHour = Math.round(activeHour / 3) * 3;
  const targetPoint =
    pointRows.find((r) => r.forecast_hour === snappedHour) ||
    pointRows.find((r) => r.forecast_hour === 0);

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

  // Jarak khusus 30px di bawah 1000 hPa untuk baris SFC agar tidak pernah bertabrakan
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

  const threeHourSteps = [0, 3, 6, 9, 12, 15, 18, 21, 24];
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

            {/* Garis Isoterma Vertikal */}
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

            {/* Level Isobarik Horizontal (200 di atas -> 1000 di bawah) */}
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

            {/* Baris Permukaan (SFC) Terpisah Rapi di Paling Bawah */}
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

            {/* Kurva & Area Lembap Terklip di Area Plot (aman saat Td < -62°C) */}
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

            {/* Tiang Wind Barbs Kanan */}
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
            <span>LI: {targetPoint?.lifted_index?.toFixed(1) ?? "—"}</span>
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
    </div>
  );
}
