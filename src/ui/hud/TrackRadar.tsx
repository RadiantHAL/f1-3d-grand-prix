import React, { useMemo } from "react";
import type { RadarCarDot } from "../../store/useTelemetryStore";

interface TrackRadarProps {
  points: Array<[number, number]>;
  drsPoints: Array<[number, number]>;
  cars: RadarCarDot[];
  teamAccent: string;
}

export const TrackRadar: React.FC<TrackRadarProps> = ({
  points,
  drsPoints,
  cars,
  teamAccent,
}) => {
  const pathD = useMemo(() => {
    if (points.length < 3) return "";
    const pad = 10;
    const w = 152 - pad * 2;
    const h = 104 - pad * 2;
    return (
      points
        .map(([x, y], i) => `${i === 0 ? "M" : "L"}${(pad + x * w).toFixed(1)},${(pad + y * h).toFixed(1)}`)
        .join(" ") + " Z"
    );
  }, [points]);

  const drsD = useMemo(() => {
    if (drsPoints.length < 2) return "";
    const pad = 10;
    const w = 152 - pad * 2;
    const h = 104 - pad * 2;
    let out = "";
    for (let i = 1; i < drsPoints.length; i++) {
      const [x1, y1] = drsPoints[i - 1];
      const [x2, y2] = drsPoints[i];
      if (Math.hypot(x2 - x1, y2 - y1) < 0.12) {
        out += `M${(pad + x1 * w).toFixed(1)},${(pad + y1 * h).toFixed(1)} L${(pad + x2 * w).toFixed(1)},${(pad + y2 * h).toFixed(1)} `;
      }
    }
    return out;
  }, [drsPoints]);

  if (!pathD) return null;

  const pad = 10;
  const w = 152 - pad * 2;
  const h = 104 - pad * 2;

  return (
    <div
      className="hud-glass hud-radar pointer-events-none fixed bottom-3 left-3 overflow-hidden rounded-lg border border-white/15 bg-[#0b0e14]/78 p-1.5 backdrop-blur-md"
      aria-label="Track Radar"
    >
      <svg width="152" height="104" viewBox="0 0 152 104" className="block h-auto w-full">
        <path
          d={pathD}
          fill="none"
          stroke="rgba(148,163,184,0.38)"
          strokeWidth="6"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="rgba(226,232,240,0.65)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {drsD && (
          <path
            d={drsD}
            fill="none"
            stroke="#22c55e"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        )}
        {cars.map((c, idx) => {
          if (c.isPlayer) return null;
          const cx = pad + c.x * w;
          const cy = pad + c.y * h;
          return (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={c.isTeammate ? 4 : 2.6}
              fill={c.color}
              stroke={c.isTeammate ? "#ffffff" : "rgba(0,0,0,0.7)"}
              strokeWidth={c.isTeammate ? 1.5 : 0.8}
            />
          );
        })}
        {cars
          .filter((c) => c.isPlayer)
          .map((p, idx) => {
            const cx = pad + p.x * w;
            const cy = pad + p.y * h;
            const deg = (-p.yaw * 180) / Math.PI;
            return (
              <g key={`p-${idx}`} transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
                <polygon points="6,0 -4,-3.8 -2.2,0 -4,3.8" fill={teamAccent} stroke="#ffffff" strokeWidth="1" />
              </g>
            );
          })}
      </svg>
    </div>
  );
};
