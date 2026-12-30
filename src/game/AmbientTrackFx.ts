import * as THREE from "three";

interface Puff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Lightweight Track Ambient FX: circling broadcast helicopter, pooled tyre-lockup
 * smoke & rain spray plumes (zero per-frame allocs, 60/120 FPS safe on MEDIUM).
 */
export class AmbientTrackFx {
  public readonly group = new THREE.Group();
  public readonly heli = new THREE.Group();
  private readonly rotor: THREE.Mesh;
  private readonly smokePool: Puff[] = [];
  private cursor = 0;
  private orbitAngle = 0;

  constructor() {
    this.group.name = "ambient_track_fx";

    // Broadcast helicopter silhouette circling overhead
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 });
    const fuse = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 4.2), bodyMat);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 3.8), bodyMat);
    tail.position.set(0, 0.25, -3.5);
    this.rotor = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.08, 0.28),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
    );
    this.rotor.position.set(0, 0.95, 0);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    beacon.position.set(0, -0.72, 0.4);
    this.heli.add(fuse, tail, this.rotor, beacon);
    this.group.add(this.heli);

    // Pooled lockup tyre smoke / rain spray puffs
    const geo = new THREE.SphereGeometry(0.32, 6, 5);
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.smokePool.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.6 });
    }
  }

  public emitSmoke(x: number, y: number, z: number, colorHex = 0xe2e8f0, scale = 1.0): void {
    const p = this.smokePool[this.cursor];
    this.cursor = (this.cursor + 1) % this.smokePool.length;
    p.mesh.position.set(x, y + 0.16, z);
    p.mesh.scale.setScalar(scale * 0.7);
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.48;
    p.vel.set((Math.random() - 0.5) * 1.4, 0.8 + Math.random() * 0.9, (Math.random() - 0.5) * 1.4);
    p.life = 0;
    p.maxLife = 0.45 + Math.random() * 0.25;
    p.mesh.visible = true;
  }

  public update(dt: number, focusX: number, focusY: number, focusZ: number): void {
    this.orbitAngle += dt * 0.14;
    this.heli.position.set(
      focusX + Math.cos(this.orbitAngle) * 110,
      focusY + 46 + Math.sin(this.orbitAngle * 2.1) * 4,
      focusZ + Math.sin(this.orbitAngle) * 110
    );
    this.heli.rotation.y = -this.orbitAngle;
    this.rotor.rotation.y += dt * 26;

    for (const p of this.smokePool) {
      if (!p.mesh.visible) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.mesh.visible = false;
        continue;
      }
      const u = p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.addScalar(dt * 1.4);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.48 * (1 - u);
    }
  }
}
