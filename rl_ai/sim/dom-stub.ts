// The game builds meshes and canvas textures when cars are created; nothing is drawn here.
const noop: any = new Proxy(function () {}, { get: () => noop, apply: () => noop, set: () => true });
(globalThis as any).document ??= {
  createElement: () => ({ width: 0, height: 0, getContext: () => noop, style: {} }),
};
