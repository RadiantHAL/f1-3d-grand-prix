#!/usr/bin/env node
// Draco-compress GLB files in place: node blender/compress_glb.mjs [--bits=18] file.glb ...
// Used because some Blender builds (including the bpy pip module) ship without Draco
// and silently export uncompressed meshes.
import { NodeIO } from "@gltf-transform/core";
import { KHRDracoMeshCompression } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";

const args = process.argv.slice(2);
const bits = Number(args.find((a) => a.startsWith("--bits="))?.slice(7) ?? 18);
const io = new NodeIO()
  .registerExtensions([KHRDracoMeshCompression])
  .registerDependencies({
    "draco3d.encoder": await draco3d.createEncoderModule(),
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });

for (const file of args.filter((a) => !a.startsWith("--"))) {
  const doc = await io.read(file);
  doc
    .createExtension(KHRDracoMeshCompression)
    .setRequired(true)
    // 14 bits (the usual default) is about 12 cm of error on a 2 km circuit.
    .setEncoderOptions({ quantizationBits: { POSITION: bits } });
  await io.write(file, doc);
}
