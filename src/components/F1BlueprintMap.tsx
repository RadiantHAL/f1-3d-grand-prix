import React, { useEffect, useMemo, useState } from "react";
import {
  getF1BlueprintInfo,
  loadF1BlueprintMeta,
  normalizeTrackSvgData,
  type RawTrackMetaJson,
} from "./f1BlueprintGeometry";

interface F1BlueprintMapProps {
  trackId: string;
  mode?: "card" | "detail";
  className?: string;
}

function renderFlag(code: string, width = 28, height = 19) {
  const wrap = (body: React.ReactNode) => (
    <svg
      viewBox="0 0 36 24"
      width={width}
      height={height}
      className="shrink-0 rounded-[2px] border border-white/20 block"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {body}
    </svg>
  );
  switch (code) {
    case "bh": return wrap(<><rect width="36" height="24" fill="#CE1126" /><polygon points="0,0 10,0 14,2.4 10,4.8 14,7.2 10,9.6 14,12 10,14.4 14,16.8 10,19.2 14,21.6 10,24 0,24" fill="#FFF" /></>);
    case "sa": return wrap(<><rect width="36" height="24" fill="#006C35" /><rect x="8" y="8" width="20" height="2.4" rx="1.2" fill="#FFF" /><rect x="11" y="12" width="14" height="1.5" rx="0.7" fill="#FFF" /></>);
    case "au": return wrap(<><rect width="36" height="24" fill="#00008B" /><rect width="18" height="12" fill="#012169" /><path d="M0,0 L18,12 M18,0 L0,12" stroke="#FFF" strokeWidth="2.4" /><path d="M9,0 V12 M0,6 H18" stroke="#FFF" strokeWidth="3.6" /><path d="M9,0 V12 M0,6 H18" stroke="#C8102E" strokeWidth="2" /><circle cx="27" cy="6" r="1.4" fill="#FFF" /><circle cx="27" cy="17" r="1.5" fill="#FFF" /></>);
    case "az": return wrap(<><rect width="36" height="8" fill="#00B5E2" /><rect y="8" width="36" height="8" fill="#EF3340" /><rect y="16" width="36" height="8" fill="#509E2F" /><circle cx="18" cy="12" r="2.6" fill="#FFF" /></>);
    case "it": return wrap(<><rect width="12" height="24" fill="#009246" /><rect x="12" width="12" height="24" fill="#FFF" /><rect x="24" width="12" height="24" fill="#CE2B37" /></>);
    case "es": return wrap(<><rect width="36" height="24" fill="#AA151B" /><rect y="6" width="36" height="12" fill="#F1BF00" /><rect x="8.5" y="9.2" width="4.2" height="5.6" rx="1" fill="#AA151B" /></>);
    case "us": return wrap(<><rect width="36" height="24" fill="#FFF" /><rect width="36" height="4" fill="#B22234" /><rect y="8" width="36" height="4" fill="#B22234" /><rect y="16" width="36" height="4" fill="#B22234" /><rect width="15" height="13" fill="#3C3B6E" /></>);
    case "mc": return wrap(<><rect width="36" height="12" fill="#CE1126" /><rect y="12" width="36" height="12" fill="#FFF" /></>);
    case "ca": return wrap(<><rect width="9" height="24" fill="#FF0000" /><rect x="9" width="18" height="24" fill="#FFF" /><rect x="27" width="9" height="24" fill="#FF0000" /><circle cx="18" cy="12" r="3.6" fill="#FF0000" /></>);
    case "hu": return wrap(<><rect width="36" height="8" fill="#CD2A3E" /><rect y="8" width="36" height="8" fill="#FFF" /><rect y="16" width="36" height="8" fill="#436F4D" /></>);
    case "at": return wrap(<><rect width="36" height="8" fill="#ED2939" /><rect y="8" width="36" height="8" fill="#FFF" /><rect y="16" width="36" height="8" fill="#ED2939" /></>);
    case "gb": return wrap(<><rect width="36" height="24" fill="#012169" /><path d="M0,0 L36,24 M36,0 L0,24" stroke="#FFF" strokeWidth="5" /><path d="M18,0 V24 M0,12 H36" stroke="#FFF" strokeWidth="7" /><path d="M18,0 V24 M0,12 H36" stroke="#C8102E" strokeWidth="4" /></>);
    case "be": return wrap(<><rect width="12" height="24" fill="#111" /><rect x="12" width="12" height="24" fill="#FAE042" /><rect x="24" width="12" height="24" fill="#ED2939" /></>);
    case "nl": return wrap(<><rect width="36" height="8" fill="#AE1C28" /><rect y="8" width="36" height="8" fill="#FFF" /><rect y="16" width="36" height="8" fill="#21468B" /></>);
    case "sg": return wrap(<><rect width="36" height="12" fill="#EF3340" /><rect y="12" width="36" height="12" fill="#FFF" /><circle cx="8" cy="6" r="3.5" fill="#FFF" /><circle cx="9.2" cy="6" r="2.8" fill="#EF3340" /></>);
    case "jp": return wrap(<><rect width="36" height="24" fill="#FFF" /><circle cx="18" cy="12" r="6.8" fill="#BC002D" /></>);
    case "cn": return wrap(<><rect width="36" height="24" fill="#DE2910" /><circle cx="7" cy="6.8" r="2.8" fill="#FFDE00" /></>);
    case "mx": return wrap(<><rect width="12" height="24" fill="#006847" /><rect x="12" width="12" height="24" fill="#FFF" /><rect x="24" width="12" height="24" fill="#CE1126" /><circle cx="18" cy="12" r="2.5" fill="#8D5524" /></>);
    case "br": return wrap(<><rect width="36" height="24" fill="#009739" /><polygon points="18,3 32,12 18,21 4,12" fill="#FEDD00" /><circle cx="18" cy="12" r="5" fill="#012169" /></>);
    case "ae": return wrap(<><rect x="9" width="27" height="8" fill="#00732F" /><rect x="9" y="8" width="27" height="8" fill="#FFF" /><rect x="9" y="16" width="27" height="8" fill="#000" /><rect width="9" height="24" fill="#FF0000" /></>);
    case "qa": return wrap(<><rect width="36" height="24" fill="#8A1538" /><polygon points="0,0 10,0 14,1.5 10,3 14,4.5 10,6 14,7.5 10,9 14,10.5 10,12 14,13.5 10,15 14,16.5 10,18 14,19.5 10,21 14,22.5 10,24 0,24" fill="#FFF" /></>);
    default: return wrap(<rect width="36" height="24" fill="#334155" />);
  }
}

export const F1BlueprintMap: React.FC<F1BlueprintMapProps> = ({
  trackId,
  mode = "detail",
  className = "",
}) => {
  const info = useMemo(() => getF1BlueprintInfo(trackId), [trackId]);
  const [meta, setMeta] = useState<RawTrackMetaJson | null>(null);

  useEffect(() => {
    let alive = true;
    setMeta(null);
    if (!info) return;
    loadF1BlueprintMeta(info.blenderId).then((loaded) => {
      if (alive) setMeta(loaded);
    });
    return () => {
      alive = false;
    };
  }, [info?.blenderId]);

  const vw = mode === "detail" ? 420 : 316;
  const vh = mode === "detail" ? 210 : 140;
  const pad = mode === "detail" ? 22 : 14;

  const svgData = useMemo(
    () => (meta ? normalizeTrackSvgData(meta, vw, vh, pad, mode === "detail") : null),
    [meta, vw, vh, pad, mode],
  );

  if (!info) return null;

  if (mode === "card") {
    return (
      <div
        className={`relative flex flex-col justify-between overflow-hidden rounded-md border border-[#262D37] bg-[#121417] p-2 ${className}`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="font-mono text-[11px] font-extrabold text-[#E10600]">{info.num}</span>
            <span className="truncate text-[11px] font-extrabold tracking-wide text-white">{info.name}</span>
          </div>
          {renderFlag(info.flag, 20, 13)}
        </div>
        <div className="my-1 flex h-[84px] items-center justify-center">
          {svgData ? (
            <svg viewBox={`0 0 ${vw} ${vh}`} className="h-full w-full block">
              <path d={svgData.mainPath} fill="none" stroke="#E10600" strokeWidth="5.2" strokeLinejoin="round" strokeLinecap="round" opacity="0.55" />
              {svgData.drsPaths.map((d, i) => (
                <path key={i} d={d} fill="none" stroke="#4ADE80" strokeWidth="3.2" strokeLinecap="round" opacity="0.92" />
              ))}
              <path d={svgData.mainPath} fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
              {svgData.pitPath && (
                <path d={svgData.pitPath} fill="none" stroke="#F59E0B" strokeWidth="2.0" strokeLinecap="round" />
              )}
              <line
                x1={svgData.startFinish.x1}
                y1={svgData.startFinish.y1}
                x2={svgData.startFinish.x2}
                y2={svgData.startFinish.y2}
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeDasharray="2.5,2.5"
              />
            </svg>
          ) : (
            <span className="font-mono text-[10px] text-slate-500">LOADING 1:1...</span>
          )}
        </div>
        <div className="flex items-center justify-between border-t border-white/10 pt-1 font-mono text-[9px] font-bold text-slate-300 tabular-nums">
          <span>{info.km} &bull; {info.turns}T</span>
          <span className="text-slate-400">{info.shortDir}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`mb-2.5 overflow-hidden rounded-lg border border-[#2D3542] bg-[#121417] text-slate-100 ${className}`}
      style={{
        backgroundImage:
          "linear-gradient(rgba(31,36,43,0.45) 1px, transparent 1px), linear-gradient(90deg, rgba(31,36,43,0.45) 1px, transparent 1px)",
        backgroundSize: "18px 18px",
      }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0D1014]/90 px-3 py-2">
        <div className="min-w-0">
          <div className="font-mono text-[9px] font-bold tracking-widest text-[#E10600]">
            1:1 BLUEPRINT &bull; CIRCUIT {info.num} / 25
          </div>
          <div className="truncate text-[13px] font-extrabold tracking-wide text-white">
            {info.name} <span className="font-semibold text-slate-400">({info.country})</span>
          </div>
        </div>
        {renderFlag(info.flag, 28, 19)}
      </div>

      <div className="flex items-center justify-center bg-[#0B0E14]/65 px-2 py-1.5">
        {svgData ? (
          <svg viewBox={`0 0 ${vw} ${vh}`} className="h-[158px] w-full block">
            <path d={svgData.mainPath} fill="none" stroke="#E10600" strokeWidth="7.5" strokeLinejoin="round" strokeLinecap="round" opacity="0.34" />
            <path d={svgData.mainPath} fill="none" stroke="#E10600" strokeWidth="4.6" strokeLinejoin="round" strokeLinecap="round" opacity="0.88" />
            {svgData.drsPaths.map((d, i) => (
              <React.Fragment key={i}>
                <path d={d} fill="none" stroke="#22C55E" strokeWidth="8.5" strokeLinecap="round" opacity="0.28" />
                <path d={d} fill="none" stroke="#4ADE80" strokeWidth="2.8" strokeLinecap="round" opacity="0.95" />
              </React.Fragment>
            ))}
            <path d={svgData.mainPath} fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
            {svgData.pitPath && (
              <path d={svgData.pitPath} fill="none" stroke="#F59E0B" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            )}
            <line
              x1={svgData.startFinish.x1}
              y1={svgData.startFinish.y1}
              x2={svgData.startFinish.x2}
              y2={svgData.startFinish.y2}
              stroke="#0B0E14"
              strokeWidth="4.8"
            />
            <line
              x1={svgData.startFinish.x1}
              y1={svgData.startFinish.y1}
              x2={svgData.startFinish.x2}
              y2={svgData.startFinish.y2}
              stroke="#FFFFFF"
              strokeWidth="3.0"
              strokeDasharray="2.8,2.8"
            />
            {svgData.arrows.map((pts, i) => (
              <polygon key={i} points={pts} fill="#FFFFFF" stroke="#E10600" strokeWidth="0.9" />
            ))}
            {svgData.turnBadges.map((b) => (
              <g key={b.num}>
                <circle cx={b.x} cy={b.y} r="6.8" fill="#0B0E14" stroke="#E2E8F0" strokeWidth="0.9" />
                <text x={b.x} y={b.y + 2.4} textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontWeight="700" fontFamily="SF Mono, Menlo, monospace">
                  {b.num}
                </text>
              </g>
            ))}
          </svg>
        ) : (
          <div className="flex h-[158px] items-center justify-center font-mono text-[10px] text-slate-400">
            Loading 1:1 blueprint geometry...
          </div>
        )}
      </div>

      <div className="grid grid-cols-4 gap-1 border-t border-white/10 bg-[#0D1014]/90 px-2.5 py-1.5 text-center font-mono text-[9.5px] tabular-nums">
        <div>
          <div className="text-[7.5px] tracking-wider text-slate-400">LENGTH</div>
          <div className="font-bold text-white">{info.km}</div>
        </div>
        <div>
          <div className="text-[7.5px] tracking-wider text-slate-400">TURNS</div>
          <div className="font-bold text-white">{info.turns}</div>
        </div>
        <div>
          <div className="text-[7.5px] tracking-wider text-slate-400">DIR</div>
          <div className="font-bold text-white">{info.shortDir}</div>
        </div>
        <div>
          <div className="text-[7.5px] tracking-wider text-slate-400">DRS</div>
          <div className={`font-bold ${svgData && svgData.drsCount > 0 ? "text-emerald-400" : "text-amber-400"}`}>
            {svgData && svgData.drsCount > 0 ? `${svgData.drsCount} ZONE${svgData.drsCount > 1 ? "S" : ""}` : "ACTIVE"}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0A0D12] px-2.5 py-1 text-[8.5px] text-slate-300">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1"><i className="inline-block h-[2.5px] w-3 bg-white shadow-[0_0_4px_#E10600]" />1:1</span>
          <span className="inline-flex items-center gap-1"><i className="inline-block h-[2.5px] w-3 bg-amber-400" />Pit</span>
          {svgData && svgData.drsCount > 0 && (
            <span className="inline-flex items-center gap-1"><i className="inline-block h-[2.5px] w-3 bg-emerald-400" />DRS</span>
          )}
        </div>
        <span className="font-mono text-[8px] text-slate-400">
          2025: 85mm DRS &bull; 2026: X/Z Aero + MOM
        </span>
      </div>
    </div>
  );
};
