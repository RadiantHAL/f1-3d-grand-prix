import * as THREE from "three";

export interface CustomLiveryConfig {
  baseColor: string;
  stripeColor: string;
  accentColor: string;
  helmetColor: string;
  sponsorText: string;
  carNumber: string;
  finish: "gloss" | "matte" | "metallic";
}

const STORAGE_KEY = "f1_custom_livery_v1";

export const DEFAULT_CUSTOM_LIVERY: CustomLiveryConfig = {
  baseColor: "#e10600",
  stripeColor: "#111827",
  accentColor: "#facc15",
  helmetColor: "#38bdf8",
  sponsorText: "APEX MOTORSPORT",
  carNumber: "77",
  finish: "metallic",
};

/**
 * Lightweight HTML5 Canvas Livery & Helmet Painter (zero runtime shader cost).
 * Persists user custom paint, stripes, finish, sponsor text, and car number in localStorage.
 */
export function loadCustomLivery(): CustomLiveryConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CUSTOM_LIVERY };
    return { ...DEFAULT_CUSTOM_LIVERY, ...(JSON.parse(raw) as Partial<CustomLiveryConfig>) };
  } catch {
    return { ...DEFAULT_CUSTOM_LIVERY };
  }
}

export function saveCustomLivery(cfg: CustomLiveryConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function renderCustomLiveryTexture(cfg: CustomLiveryConfig): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = cfg.baseColor;
  g.fillRect(0, 0, 512, 512);
  // Dynamic racing stripe
  g.fillStyle = cfg.stripeColor;
  g.beginPath();
  g.moveTo(0, 175);
  g.lineTo(512, 130);
  g.lineTo(512, 265);
  g.lineTo(0, 310);
  g.closePath();
  g.fill();
  // Accent pinstripe
  g.fillStyle = cfg.accentColor;
  g.fillRect(0, 312, 512, 18);
  // Sponsor text & racing number
  g.fillStyle = "#f8fafc";
  g.font = "900 42px Arial Black, Arial, sans-serif";
  g.textAlign = "center";
  g.fillText(cfg.sponsorText.slice(0, 18).toUpperCase(), 256, 232);
  g.font = "900 96px Arial Black, Arial, sans-serif";
  g.fillStyle = cfg.accentColor;
  g.fillText(cfg.carNumber.slice(0, 3), 256, 425);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function finishPropsForLivery(finish: CustomLiveryConfig["finish"]): {
  roughness: number;
  metalness: number;
} {
  if (finish === "matte") return { roughness: 0.72, metalness: 0.08 };
  if (finish === "metallic") return { roughness: 0.22, metalness: 0.68 };
  return { roughness: 0.24, metalness: 0.28 };
}
