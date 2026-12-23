/** Fixed pseudo-random observation vectors in [-1, 1], the same on every run. */
export function observations(dim: number, count = 8): Float32Array[] {
  let seed = 1234567;
  const next = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  return Array.from({ length: count }, () => Float32Array.from({ length: dim }, next));
}
