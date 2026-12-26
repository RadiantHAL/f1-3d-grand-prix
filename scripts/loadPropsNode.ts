// Parses the prop GLBs in Node (geometry only, images stripped) so headless tests see the real models.
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { registerBlenderAsset } from "../src/game/BlenderAssets";

const stripImages = (buf: Buffer): ArrayBuffer => {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const m of json.materials ?? []) {
    delete m.normalTexture;
    delete m.occlusionTexture;
    delete m.emissiveTexture;
    delete m.pbrMetallicRoughness?.baseColorTexture;
    delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
    delete m.extensions;
  }
  let text = JSON.stringify(json);
  text += " ".repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const body = Buffer.from(text, "utf8");
  const rest = buf.subarray(20 + jsonLen);
  const head = Buffer.alloc(20);
  buf.copy(head, 0, 0, 8);
  head.writeUInt32LE(20 + body.length + rest.length, 8);
  head.writeUInt32LE(body.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const out = Buffer.concat([head, body, rest]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
};

export async function loadPropsNode(keys: string[]): Promise<string[]> {
  const missing: string[] = [];
  const loader = new GLTFLoader();
  for (const key of keys) {
    const path = [`public/models/props/${key}.glb`, `public/models/${key}.glb`].find((p) => existsSync(p));
    if (!path) {
      missing.push(key);
      continue;
    }
    const gltf = await loader.parseAsync(stripImages(readFileSync(path)), "");
    registerBlenderAsset(key, gltf.scene as THREE.Group);
  }
  return missing;
}
