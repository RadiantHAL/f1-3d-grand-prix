/** Decodes policy_weights.bin + policy_meta.json (written by rl_ai/policy_binary.py). */

interface MetaLayer {
  type: string;
  in?: number;
  out?: number;
}

/**
 * Rebuilds the in-memory policy object, with linear layers as views into `buffer`.
 * Browsers are little-endian, matching the file.
 */
export function decodePolicyBinary(meta: unknown, buffer: ArrayBuffer): unknown {
  const m = meta as { dtype?: string; layers?: MetaLayer[] } | null;
  if (!m || m.dtype !== "float32" || !Array.isArray(m.layers)) {
    throw new Error("Unsupported policy metadata");
  }
  const expected = m.layers.reduce(
    (n, l) => (l.type === "linear" ? n + (l.in ?? 0) * (l.out ?? 0) + (l.out ?? 0) : n),
    0
  );
  if (buffer.byteLength !== expected * 4) {
    throw new Error(`Policy weights are ${buffer.byteLength} bytes, expected ${expected * 4}`);
  }
  const data = new Float32Array(buffer);
  let offset = 0;
  const take = (n: number): Float32Array => data.subarray(offset, (offset += n));
  const layers = m.layers.map((layer) => {
    if (layer.type !== "linear") return layer;
    const cols = layer.in ?? 0;
    const rows = layer.out ?? 0;
    const weight = Array.from({ length: rows }, () => take(cols));
    return { type: "linear", weight, bias: take(rows) };
  });
  return { ...m, layers };
}
