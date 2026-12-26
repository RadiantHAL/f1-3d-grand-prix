import * as THREE from "three";
import type { CarModelId, CarTeamSpec } from "./CarCatalog";

/**
 * Unified 2025 FIA Formula 1 livery texture generator.
 * Mirrors blender/vehicle_livery.py UV layout so Blender GLBs and Non-Blender
 * procedural 2025 F1 meshes share the exact same team-authentic livery & per-seat number:
 *   U = 0.0 (rear) -> 1.0 (nose)
 *   V = 0.0 (right) -> 0.5 (centerline) -> 1.0 (left)
 *   flipY = false (glTF UV convention)
 */
export type F1RegYear = 2025 | 2026;

const W = 1024;
const H = 512;
const cache = new Map<string, THREE.CanvasTexture>();

export const F1_PAINT_FINISH: Record<
  CarModelId,
  { color: number; roughness: number; metalness: number; envMapIntensity: number }
> = {
  rossa: { color: 0xd40000, roughness: 0.16, metalness: 0.22, envMapIntensity: 1.35 },
  apex_rb: { color: 0x0c173d, roughness: 0.56, metalness: 0.14, envMapIntensity: 0.95 },
  silver_arrow: { color: 0xc8d2dc, roughness: 0.18, metalness: 0.78, envMapIntensity: 1.55 },
  papaya: { color: 0xff7b00, roughness: 0.22, metalness: 0.20, envMapIntensity: 1.30 },
  emerald: { color: 0x00685b, roughness: 0.20, metalness: 0.55, envMapIntensity: 1.40 },
  enstone: { color: 0x0088f0, roughness: 0.20, metalness: 0.45, envMapIntensity: 1.40 },
  grove: { color: 0x0052e8, roughness: 0.20, metalness: 0.40, envMapIntensity: 1.35 },
  faenza: { color: 0xeef2f7, roughness: 0.18, metalness: 0.18, envMapIntensity: 1.25 },
  kannapolis: { color: 0xeceff4, roughness: 0.22, metalness: 0.14, envMapIntensity: 1.20 },
  hinwil: { color: 0x00e018, roughness: 0.22, metalness: 0.25, envMapIntensity: 1.30 },
  detroit: { color: 0xcfa01e, roughness: 0.22, metalness: 0.62, envMapIntensity: 1.45 },
};

const AUDI_2026_FINISH = { color: 0xc2c7cf, roughness: 0.20, metalness: 0.65, envMapIntensity: 1.45 };

export function getF1PaintFinish(
  id: CarModelId,
  regYear: F1RegYear = 2026
): { color: number; roughness: number; metalness: number; envMapIntensity: number } {
  if (regYear === 2026 && id === "hinwil") return AUDI_2026_FINISH;
  return F1_PAINT_FINISH[id] ?? { color: 0x888888, roughness: 0.22, metalness: 0.35, envMapIntensity: 1.3 };
}

const F1_PALETTE: Record<
  CarModelId,
  { pri: string; sec: string; acc: string; stp: string; numBg: string; numFg: string }
> = {
  rossa: { pri: "#d40000", sec: "#14161a", acc: "#f5f7fa", stp: "#ffd700", numBg: "#f5f7fa", numFg: "#14161a" },
  apex_rb: { pri: "#0c173d", sec: "#090d16", acc: "#da291c", stp: "#fcd116", numBg: "#da291c", numFg: "#fcd116" },
  silver_arrow: { pri: "#c8d2dc", sec: "#0f141a", acc: "#00d2be", stp: "#e6edf3", numBg: "#0f141a", numFg: "#00d2be" },
  papaya: { pri: "#ff7b00", sec: "#12151a", acc: "#00a3e0", stp: "#17191f", numBg: "#12151a", numFg: "#ffffff" },
  emerald: { pri: "#00685b", sec: "#0a1715", acc: "#cedc00", stp: "#00a88f", numBg: "#004d43", numFg: "#cedc00" },
  enstone: { pri: "#0088f0", sec: "#12161f", acc: "#ff5fa2", stp: "#f5f7fa", numBg: "#12161f", numFg: "#ff5fa2" },
  grove: { pri: "#0052e8", sec: "#041e42", acc: "#00a3e0", stp: "#f5f7fa", numBg: "#041e42", numFg: "#ffffff" },
  faenza: { pri: "#eef2f7", sec: "#0d246b", acc: "#e11d48", stp: "#2473f0", numBg: "#0d246b", numFg: "#ffffff" },
  kannapolis: { pri: "#eceff4", sec: "#0f1217", acc: "#e6002b", stp: "#23262d", numBg: "#0f1217", numFg: "#ffffff" },
  hinwil: { pri: "#00e018", sec: "#0b0e11", acc: "#2eff6b", stp: "#14181e", numBg: "#0b0e11", numFg: "#00e018" },
  detroit: { pri: "#cfa01e", sec: "#0d1015", acc: "#e11d48", stp: "#f5f7fa", numBg: "#0d1015", numFg: "#f5f7fa" },
};

const AUDI_2026_PALETTE = {
  pri: "#c2c7cf",
  sec: "#0d0f13",
  acc: "#f22414",
  stp: "#f5f7fa",
  numBg: "#0d0f13",
  numFg: "#f22414",
};

function hexCss(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

export function f1LiveryTexture(spec: CarTeamSpec, regYear: F1RegYear = 2026): THREE.CanvasTexture {
  const key = `${regYear}_${spec.id}_${spec.carNumber}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;

  const isAudi2026 = regYear === 2026 && spec.id === "hinwil";
  const pal = isAudi2026
    ? AUDI_2026_PALETTE
    : F1_PALETTE[spec.id] ?? {
        pri: hexCss(spec.primaryHex),
        sec: hexCss(spec.secondaryHex),
        acc: hexCss(spec.accentHex),
        stp: "#ffffff",
        numBg: "#111318",
        numFg: "#ffffff",
      };

  const X = (u: number) => u * W;
  const Y = (v: number) => v * H;
  const poly = (fill: string, pts: [number, number][]) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach(([u, v], i) => (i === 0 ? g.moveTo(X(u), Y(v)) : g.lineTo(X(u), Y(v))));
    g.closePath();
    g.fill();
  };
  const mir = (fill: string, pts: [number, number][]) => {
    poly(fill, pts);
    poly(fill, pts.map(([u, v]) => [u, 1 - v]));
  };

  // Base primary paint
  g.fillStyle = pal.pri;
  g.fillRect(0, 0, W, H);

  // Shared 2025 F1 lower carbon flanks & rear packaging (matches vehicle_livery.py)
  g.fillStyle = pal.sec;
  g.fillRect(0, 0, X(0.14), H);
  g.fillRect(0, 0, W, Y(0.14));
  g.fillRect(0, Y(0.86), W, H - Y(0.86));

  switch (spec.id) {
    case "papaya":
      // Diagonal sweeping angular carbon sidepod cutout + cyan stripe + nose spine
      mir(pal.sec, [[0, 0.14], [0.44, 0.40], [0.69, 0.14]]);
      mir(pal.acc, [[0.43, 0.40], [0.46, 0.40], [0.71, 0.14], [0.68, 0.14]]);
      poly(pal.stp, [[0.18, 0.475], [0.76, 0.475], [0.76, 0.525], [0.18, 0.525]]);
      break;

    case "rossa":
      // Classic SF-25 glossy crimson with crisp white rear band & yellow pinstripe
      poly(pal.acc, [[0.20, 0.175], [0.34, 0.175], [0.34, 0.825], [0.20, 0.825]]);
      poly(pal.stp, [[0.341, 0.16], [0.352, 0.16], [0.352, 0.84], [0.341, 0.84]]);
      mir(pal.stp, [[0.34, 0.25], [0.76, 0.25], [0.76, 0.275], [0.34, 0.275]]);
      poly(pal.acc, [[0.78, 0.43], [0.87, 0.43], [0.87, 0.57], [0.78, 0.57]]);
      break;

    case "apex_rb":
      // Deep matte navy with bold crimson wedge & golden nose cone tip
      poly(pal.acc, [[0.0, 0.27], [0.58, 0.36], [0.58, 0.64], [0.0, 0.73]]);
      poly(pal.stp, [[0.89, 0.0], [1.0, 0.0], [1.0, 1.0], [0.89, 1.0]]);
      mir(pal.acc, [[0.22, 0.22], [0.72, 0.33], [0.72, 0.36], [0.22, 0.25]]);
      poly(pal.stp, [[0.36, 0.435], [0.50, 0.435], [0.50, 0.565], [0.36, 0.565]]);
      break;

    case "silver_arrow": {
      // Brushed silver fading into obsidian carbon with electric teal stripes
      const grad = g.createLinearGradient(X(0.40), 0, X(0.65), 0);
      grad.addColorStop(0, pal.sec);
      grad.addColorStop(1, pal.pri);
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      mir(pal.acc, [[0.18, 0.38], [0.84, 0.38], [0.84, 0.405], [0.18, 0.405]]);
      poly(pal.acc, [[0.86, 0.46], [1.0, 0.46], [1.0, 0.54], [0.86, 0.54]]);
      break;
    }

    case "emerald":
      // British racing green with sweeping lime wingline & carbon rear flanks
      mir(pal.sec, [[0.0, 0.14], [0.42, 0.14], [0.42, 0.225], [0.0, 0.225]]);
      mir(pal.acc, [[0.20, 0.21], [0.88, 0.36], [0.88, 0.385], [0.20, 0.235]]);
      poly(pal.acc, [[0.25, 0.48], [0.72, 0.48], [0.72, 0.52], [0.25, 0.52]]);
      break;

    case "enstone":
      // Alpine blue center, carbon flanks, pink sidepod blocks & white pin
      mir(pal.acc, [[0.36, 0.14], [0.68, 0.14], [0.68, 0.33], [0.36, 0.33]]);
      mir(pal.stp, [[0.675, 0.14], [0.69, 0.14], [0.69, 0.35], [0.675, 0.35]]);
      break;

    case "kannapolis":
      // Crisp white nose/top, obsidian flanks, bold crimson slash & nose tip
      mir(pal.sec, [[0.0, 0.0], [1.0, 0.0], [1.0, 0.29], [0.0, 0.29]]);
      mir(pal.acc, [[0.16, 0.276], [0.88, 0.276], [0.88, 0.304], [0.16, 0.304]]);
      poly(pal.acc, [[0.90, 0.0], [1.0, 0.0], [1.0, 1.0], [0.90, 1.0]]);
      break;

    case "faenza":
      // Pearl white with cobalt navy rear & twin blue/red racing stripes
      poly(pal.sec, [[0.0, 0.0], [0.36, 0.0], [0.36, 1.0], [0.0, 1.0]]);
      mir(pal.stp, [[0.30, 0.32], [0.84, 0.32], [0.84, 0.38], [0.30, 0.38]]);
      mir(pal.acc, [[0.24, 0.38], [0.88, 0.38], [0.88, 0.398], [0.24, 0.398]]);
      break;

    case "grove":
      // Royal blue body with forward chevron cyan & white racing lines + navy lowers
      mir(pal.sec, [[0.0, 0.0], [1.0, 0.0], [1.0, 0.23], [0.0, 0.23]]);
      mir(pal.acc, [[0.40, 0.0], [0.58, 0.50], [0.64, 0.50], [0.46, 0.0]]);
      mir(pal.stp, [[0.46, 0.0], [0.64, 0.50], [0.652, 0.50], [0.472, 0.0]]);
      break;

    case "hinwil":
      if (isAudi2026) {
        // 2026 Audi Works F1: titanium silver front/top, obsidian carbon rear/sidepods, bold lava-red slash & nose tip
        g.fillStyle = pal.pri;
        g.fillRect(0, 0, W, H);
        poly(pal.sec, [[0.0, 0.0], [0.48, 0.0], [0.40, 0.50], [0.48, 1.0], [0.0, 1.0]]);
        mir(pal.sec, [[0.0, 0.0], [1.0, 0.0], [1.0, 0.14], [0.0, 0.14]]);
        mir(pal.acc, [[0.46, 0.0], [0.51, 0.0], [0.43, 0.50], [0.38, 0.50]]);
        poly(pal.acc, [[0.90, 0.0], [1.0, 0.0], [1.0, 1.0], [0.90, 1.0]]);
        mir(pal.acc, [[0.50, 0.27], [0.86, 0.27], [0.86, 0.295], [0.50, 0.295]]);
      } else {
        // 2025 Sauber: stealth matte carbon body with bright signal green energy blocks
        g.fillStyle = pal.sec;
        g.fillRect(0, 0, W, H);
        poly(pal.pri, [[0.62, 0.24], [1.0, 0.24], [1.0, 0.76], [0.62, 0.76]]);
        mir(pal.pri, [[0.24, 0.18], [0.56, 0.18], [0.56, 0.35], [0.24, 0.35]]);
        mir(pal.acc, [[0.48, 0.14], [0.58, 0.50], [0.61, 0.50], [0.51, 0.14]]);
      }
      break;

    case "detroit":
      // Obsidian carbon rear/flanks, metallic gold monocoque/nose, white & crimson crest stripes
      g.fillStyle = pal.pri;
      g.fillRect(0, 0, W, H);
      g.fillStyle = pal.sec;
      g.fillRect(0, 0, X(0.30), H);
      g.fillRect(0, 0, W, Y(0.16));
      g.fillRect(0, Y(0.84), W, H - Y(0.84));
      mir(pal.stp, [[0.26, 0.24], [0.88, 0.36], [0.88, 0.376], [0.26, 0.256]]);
      mir(pal.acc, [[0.28, 0.222], [0.84, 0.342], [0.84, 0.358], [0.28, 0.238]]);
      poly(pal.sec, [[0.30, 0.472], [0.90, 0.472], [0.90, 0.528], [0.30, 0.528]]);
      break;
  }

  // Subtle bulkhead & panel seams matching blender/vehicle_livery.py
  g.fillStyle = "rgba(0,0,0,0.28)";
  for (const su of [0.22, 0.48, 0.72]) {
    g.fillRect(X(su) - 1, 0, 2, H);
  }

  // Per-seat crisp driver number on nose (u ~ 0.825) & flanking engine cover (u ~ 0.30)
  const numStr = String(spec.carNumber);
  const drawNum = (u: number, v: number, size: number, rot: number, boxW: number, boxH: number) => {
    g.save();
    g.translate(X(u), Y(v));
    g.rotate(rot);
    g.fillStyle = pal.numBg;
    g.beginPath();
    g.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 6);
    g.fill();
    g.fillStyle = pal.numFg;
    g.font = `900 ${size}px ui-sans-serif, system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(numStr, 0, 2, boxW * 0.86);
    g.restore();
  };
  drawNum(0.80, 0.5, 50, -Math.PI / 2, 70, 62);
  drawNum(0.36, 0.33, 38, 0, 58, 44);
  drawNum(0.36, 0.67, 38, Math.PI, 58, 44);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // glTF UV convention
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}
