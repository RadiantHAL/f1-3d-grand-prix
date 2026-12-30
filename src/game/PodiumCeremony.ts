import * as THREE from "three";

interface ConfettiPiece {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotSpeed: number;
}

/**
 * Lightweight 3D Parc Fermé / Podium Ceremony staging top 3 cars behind 1-2-3 boards
 * with pooled confetti burst particles (60 FPS safe, zero runtime allocations).
 */
export class PodiumCeremony {
  public readonly group = new THREE.Group();
  public active = false;
  private readonly confetti: ConfettiPiece[] = [];
  private elapsed = 0;

  constructor() {
    this.group.name = "parc_ferme_podium";
    this.group.visible = false;

    const colors = [0xef4444, 0xfacc15, 0x38bdf8, 0x22c55e, 0xf8fafc];
    const geo = new THREE.PlaneGeometry(0.18, 0.10);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      this.group.add(mesh);
      this.confetti.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4),
        rotSpeed: (Math.random() - 0.5) * 8,
      });
    }

    // 1 - 2 - 3 Parc Fermé boards
    const makeBoard = (label: string, x: number, h: number, color: string) => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const g = c.getContext("2d")!;
      g.fillStyle = "#0b0e14";
      g.fillRect(0, 0, 128, 128);
      g.strokeStyle = color;
      g.lineWidth = 8;
      g.strokeRect(4, 4, 120, 120);
      g.fillStyle = color;
      g.font = "900 72px Arial Black, Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, 64, 68);
      const tex = new THREE.CanvasTexture(c);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, h, 0.18),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      board.position.set(x, h * 0.5, 4.2);
      this.group.add(board);
    };
    makeBoard("1", 0, 1.35, "#facc15");
    makeBoard("2", -3.8, 1.1, "#cbd5e1");
    makeBoard("3", 3.8, 0.95, "#f97316");
  }

  public show(x: number, y: number, z: number, yaw: number): void {
    this.active = true;
    this.elapsed = 0;
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
    this.group.visible = true;
    for (const c of this.confetti) {
      c.mesh.position.set((Math.random() - 0.5) * 10, 1.2 + Math.random() * 2.0, (Math.random() - 0.5) * 4);
      c.vel.set((Math.random() - 0.5) * 3.5, 2.5 + Math.random() * 3.2, (Math.random() - 0.5) * 3.5);
    }
  }

  public hide(): void {
    this.active = false;
    this.group.visible = false;
  }

  public update(dt: number): void {
    if (!this.active) return;
    this.elapsed += dt;
    for (const c of this.confetti) {
      c.mesh.position.addScaledVector(c.vel, dt);
      c.vel.y -= 3.2 * dt;
      if (c.mesh.position.y < 0.05) {
        c.mesh.position.y = 3.8 + Math.random() * 1.5;
        c.vel.y = -0.8;
      }
      c.mesh.rotation.x += c.rotSpeed * dt;
      c.mesh.rotation.y += c.rotSpeed * 0.7 * dt;
    }
  }
}
