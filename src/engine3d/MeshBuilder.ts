import * as THREE from "three";

export interface RibbonQuad {
  p0Left: [number, number, number];
  p0Right: [number, number, number];
  p1Right: [number, number, number];
  p1Left: [number, number, number];
  color: number;
}

export class MaterialLibrary {
  private cache = new Map<string, THREE.MeshStandardMaterial>();

  public standard(color: number, roughness = 0.5, metalness = 0.2): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}`;
    let mat = this.cache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.cache.set(key, mat);
    }
    return mat;
  }

  public dispose(): void {
    for (const mat of this.cache.values()) {
      mat.dispose();
    }
    this.cache.clear();
  }
}

export const MeshBuilder = {
  createGroundPlane(size: number, color: number, y = -0.05): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(size, size);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.receiveShadow = true;
    return mesh;
  },

  createRibbonMesh(quads: readonly RibbonQuad[], roughness = 0.85, uvScale = 0.08): THREE.Mesh {
    const verts: number[] = [];
    const cols: number[] = [];
    const uvs: number[] = [];
    const tmpColor = new THREE.Color();

    for (const q of quads) {
      verts.push(
        ...q.p0Left,
        ...q.p0Right,
        ...q.p1Right,
        ...q.p0Left,
        ...q.p1Right,
        ...q.p1Left
      );
      uvs.push(
        q.p0Left[0] * uvScale, q.p0Left[2] * uvScale,
        q.p0Right[0] * uvScale, q.p0Right[2] * uvScale,
        q.p1Right[0] * uvScale, q.p1Right[2] * uvScale,
        q.p0Left[0] * uvScale, q.p0Left[2] * uvScale,
        q.p1Right[0] * uvScale, q.p1Right[2] * uvScale,
        q.p1Left[0] * uvScale, q.p1Left[2] * uvScale
      );
      tmpColor.setHex(q.color);
      for (let i = 0; i < 6; i++) {
        cols.push(tmpColor.r, tmpColor.g, tmpColor.b);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness })
    );
    mesh.receiveShadow = true;
    return mesh;
  },

  createBox(
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    castShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = castShadow;
    return mesh;
  },

  createSphere(
    radius: number,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    castShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = castShadow;
    return mesh;
  },

  createCylinder(
    radiusTop: number,
    radiusBottom: number,
    height: number,
    radialSegments: number,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    rotateX = 0,
    castShadow = true
  ): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments);
    if (rotateX !== 0) geo.rotateX(rotateX);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = castShadow;
    return mesh;
  },

  createCone(
    radius: number,
    height: number,
    radialSegments: number,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    rotateZ = 0,
    castShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, radialSegments), mat);
    if (rotateZ !== 0) mesh.rotation.z = rotateZ;
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = castShadow;
    return mesh;
  },

  createTorus(
    radius: number,
    tube: number,
    radialSegments: number,
    tubularSegments: number,
    arc: number,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    castShadow = true
  ): THREE.Mesh {
    const geo = new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments, arc);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = castShadow;
    return mesh;
  },

  createExtrude(
    shape: THREE.Shape,
    depth: number,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    castShadow = true
  ): THREE.Mesh {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = castShadow;
    return mesh;
  },
};

export function disposeGeometries(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
    }
  });
}
