// Parses the prop GLBs in Node (geometry only, images stripped, Draco decoded) so headless tests see the real models.
import { existsSync, readFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { KHRDracoMeshCompression } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { registerBlenderAsset } from "../src/game/BlenderAssets";

let ioPromise: Promise<NodeIO> | null = null;

function getNodeIO(): Promise<NodeIO> {
  if (!ioPromise) {
    const wasmPath = ["node_modules/draco3dgltf/draco_decoder_gltf.wasm", "public/draco/gltf/draco_decoder.wasm"].find((p) =>
      existsSync(p),
    );
    const opts = wasmPath ? { wasmBinary: readFileSync(wasmPath) } : undefined;
    ioPromise = draco3d.createDecoderModule(opts).then((decoder) =>
      new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
        "draco3d.decoder": decoder,
      }),
    );
  }
  return ioPromise;
}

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

async function decodeGlbForNode(raw: Buffer): Promise<ArrayBuffer> {
  const jsonLen = raw.readUInt32LE(12);
  const jsonText = raw.subarray(20, 20 + jsonLen).toString("utf8");
  if (!jsonText.includes("KHR_draco_mesh_compression")) {
    return stripImages(raw);
  }
  const io = await getNodeIO();
  const doc = await io.readBinary(new Uint8Array(raw));
  // Strip textures/images so Node GLTFLoader doesn't require Image/createObjectURL
  for (const tex of doc.getRoot().listTextures()) {
    tex.dispose();
  }
  for (const ext of doc.getRoot().listExtensionsUsed()) {
    if (ext.extensionName === "KHR_draco_mesh_compression") {
      ext.dispose();
    }
  }
  const uncompressed = await io.writeBinary(doc);
  return stripImages(Buffer.from(uncompressed));
}

export async function loadPropsNode(keys: string[]): Promise<string[]> {
  const missing: string[] = [];
  const loader = new GLTFLoader();
  for (const key of keys) {
    const path = [`public/models/props/${key}.glb`, `public/models/${key}.glb`].find((p) => existsSync(p));
    if (!path) {
      missing.push(key);
      continue;
    }
    const gltf = await loader.parseAsync(await decodeGlbForNode(readFileSync(path)), "");
    registerBlenderAsset(key, gltf.scene as THREE.Group);
  }
  return missing;
}
