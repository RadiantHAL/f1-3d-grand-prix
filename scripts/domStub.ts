// Minimal headless DOM canvas stub so Three.js CanvasTexture decals build identically in Node
if (typeof globalThis.document === "undefined") {
  const noop = () => {};
  const makeCtx = () =>
    new Proxy(
      {
        measureText: (t: string) => ({ width: t.length * 8 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      } as Record<string, unknown>,
      {
        get: (target, prop: string) => (prop in target ? target[prop] : noop),
        set: () => true,
      }
    );
  (globalThis as Record<string, unknown>).document = {
    createElement: (tag: string) =>
      tag === "canvas"
        ? { width: 256, height: 256, getContext: () => makeCtx() }
        : { style: {} },
  };
}

export {};
