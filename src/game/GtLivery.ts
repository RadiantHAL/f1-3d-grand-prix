import * as THREE from "three";
import type { CarTeamSpec } from "./CarCatalog";

// Atlas laid out by blender/vehicle_gt3.py: top view in the upper half, right and left
// sides in the two lower quarters. u is nose-to-tail (-1..1), v is across (-1..1), z is metres.
const S = 1024;
const cache = new Map<string, THREE.CanvasTexture>();
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export function gtLiveryTexture(spec: CarTeamSpec): THREE.CanvasTexture {
  const key = `${spec.id}_${spec.carNumber}`;
  let tex = cache.get(key);
  if (tex) return tex;
  const canvas = Object.assign(document.createElement("canvas"), { width: S, height: S });
  const g = canvas.getContext("2d")!;
  const second = hex(spec.secondaryHex);
  const X = (u: number) => ((u + 1) / 2) * S;
  const top = (v: number) => (1 - (0.5 + (v / 2 + 0.5) * 0.5)) * S;

  const poly = (fill: string, pts: [number, number][]) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  };
  /** Stripe along the car in the top view. */
  const stripe = (fill: string, v0: number, v1: number, u0 = -1, u1 = 1) =>
    poly(fill, [[X(u0), top(v0)], [X(u1), top(v0)], [X(u1), top(v1)], [X(u0), top(v1)]]);
  const plate = (x: number, y: number, w: number, h: number, angle = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = panel;
    g.beginPath();
    g.roundRect(-w / 2, -h / 2, w, h, 8);
    g.fill();
    g.fillStyle = "#0b0d10";
    g.font = `900 ${h * 0.8}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(spec.carNumber), 0, h * 0.04, w * 0.88);
    g.restore();
  };

  const panel = spec.id === "kannapolis" ? "#ff7a00" : spec.id === "hinwil" || spec.id === "detroit" ? "#19b35a" : "#ffffff";
  g.fillStyle = hex(spec.primaryHex);
  g.fillRect(0, 0, S, S);

  // Top view (number panel colour is set below, before the first plate is drawn)
  const id = spec.id;
  if (id === "rossa") stripe(second, -0.16, 0.16);
  if (id === "kannapolis") [-1, 1].forEach((s) => stripe(second, s * 0.05, s * 0.2));
  if (id === "apex_rb") {
    stripe("#111216", -0.22, 0.22, 0.45);
    [-1, 1].forEach((k) => poly("#111216", [[X(-0.75), top(k)], [X(-0.4), top(k)], [X(0.15), top(k * 0.3)], [X(-0.05), top(k * 0.3)]]));
  }
  if (id === "detroit") [-1, 1].forEach((k) => {
    poly(second, [[X(0.2), top(k * 0.15)], [X(1), top(k * 0.55)], [X(1), top(k * 0.8)], [X(0.2), top(k * 0.3)]]);
    stripe(second, k * 0.5, k * 0.62, -0.95, -0.55);
  });
  if (id === "enstone") {
    ["#0066b1", "#14245c", "#e4002b"].forEach((c, i) => {
      const u = 0.1 + i * 0.13;
      poly(c, [[X(u), top(-1)], [X(u + 0.13), top(-1)], [X(u + 0.43), top(0)], [X(u + 0.13), top(1)], [X(u), top(1)], [X(u + 0.3), top(0)]]);
    });
  }
  if (id === "hinwil") poly(second, [[X(-0.1), top(-1)], [X(0.25), top(-1)], [X(1), top(0)], [X(0.25), top(1)], [X(-0.1), top(1)], [X(0.6), top(0)]]);
  if (id === "grove" || id === "faenza") poly(id === "grove" ? second : "#111216", [[X(-1), top(-1)], [X(-0.45), top(-1)], [X(-0.7), top(0)], [X(-0.45), top(1)], [X(-1), top(1)]]);
  const mid = ["rossa", "papaya", "faenza", "grove", "hinwil"].includes(id);
  const [n0, n1] = mid ? [0.52, 0.68] : [0.34, 0.62];
  for (const v of [-0.33, 0.33]) poly("#121316", [[X(n0), top(v - 0.1)], [X(n1), top(v - 0.04)], [X(n1), top(v + 0.04)], [X(n0), top(v + 0.1)]]);

    if (id === "enstone") [["#0066b1", 0.42], ["#e4002b", 0.56]].forEach(([c, v]) => [-1, 1].forEach((k) => stripe(c as string, k * Number(v), k * (Number(v) + 0.12))));
  if (id === "silver_arrow") [-1, 1].forEach((k) => poly(second, [[X(-1), top(k)], [X(-0.5), top(k)], [X(0.9), top(k * 0.45)], [X(0.3), top(k * 0.55)]]));
  // painted roofs
  if (id === "papaya" || id === "hinwil") stripe("#17181c", -0.75, 0.75, -0.2, 0.14);
  plate(X(id === "apex_rb" ? 0.82 : 0.72), top(0), spec.carNumber > 99 ? 118 : 92, 88, -Math.PI / 2);

  // Sides: u runs toward the nose, so the left side is mirrored in the atlas.
  for (const [base, dir] of [[0.25, 1], [0, -1]]) {
    const x = (u: number) => X(u * dir);
    const y = (z: number) => (1 - (base + (z / 1.5) * 0.25)) * S;
    const band = (fill: string, pts: [number, number][]) => poly(fill, pts.map(([u, z]) => [x(u), y(z)]));
    const sill = (fill: string, z: number) => band(fill, [[-1, 0], [1, 0], [1, z], [-1, z]]);
    const slash = (fill: string, u: number, w: number, lean = 0.28) => band(fill, [[u, 0], [u + w, 0], [u + w - lean, 1.3], [u - lean, 1.3]]);

    g.save();
    g.beginPath();
    g.rect(0, y(1.5), S, S * 0.25);
    g.clip();
    if (id === "rossa") sill(second, 0.36);
    if (id === "apex_rb") { slash(second, 0.1, 0.12, -0.4); slash(second, -0.55, 0.1, -0.4); sill("#111216", 0.34); }
    if (id === "silver_arrow") {
      band(second, [[-1, 0.2], [-0.3, 0.2], [0.35, 0.42], [1, 0.36], [1, 0.48], [0.3, 0.54], [-0.45, 0.34], [-1, 0.8]]);
    }
    if (id === "enstone") {
      ["#0066b1", "#14245c", "#e4002b"].forEach((c, i) => slash(c, -0.72 + i * 0.13, 0.13));
      band("#0066b1", [[-0.6, 0.3], [1, 0.3], [1, 0.42], [-0.6, 0.42]]);
      band("#e4002b", [[-0.6, 0.42], [1, 0.42], [1, 0.49], [-0.6, 0.49]]);
    }
    if (id === "emerald") band(second, [[-1, 0.3], [1, 0.3], [1, 0.36], [-1, 0.36]]);
    if (id === "papaya") sill("#26282d", 0.5);
    if (id === "faenza") { [-0.62, -0.4, 0.22].forEach((u) => slash("#111216", u, 0.1, 0.4)); sill("#111216", 0.34); }
    if (id === "grove") { slash(second, -0.95, 0.3, -0.45); slash(second, 0.24, 0.12); sill(second, 0.34); }
    if (id === "kannapolis") {
      band(second, [[-1, 0.34], [1, 0.34], [1, 0.4], [-1, 0.4]]);
      [0, 1, 2, 3].forEach((i) => slash(second, -0.85 + i * 0.09, 0.035));
    }
    if (id === "hinwil") { slash("#111216", -0.62, 0.26, -0.55); slash(second, -0.3, 0.2, -0.55); sill(second, 0.36); }
    if (id === "detroit") { [-0.75, -0.6, -0.45, 0.3, 0.45].forEach((u) => slash(second, u, 0.07, -0.35)); sill(second, 0.34); }
    if (mid) band("#121316", [[-0.38, 0.34], [-0.17, 0.34], [-0.11, 0.66], [-0.3, 0.6]]);
    sill("#141519", 0.24);
    g.font = "italic 900 30px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillStyle = ["rossa", "kannapolis", "grove", "detroit"].includes(id) ? "#ffffff" : "#101114";
    g.fillText("VOLTRA", x(0.42), y(0.5));
    if (id !== "papaya") g.fillText("NORDIK", x(-0.68), y(0.66));
    const low = id === "papaya" || id === "faenza";
    plate(x(0.04), y(low ? 0.46 : 0.57), 96, low ? 66 : 78);
    g.restore();
  }

  tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // glTF UV convention
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}
