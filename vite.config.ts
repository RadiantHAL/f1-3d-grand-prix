import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

// Inlines the `<!-- @include path -->` markup partials into index.html, both in
// `vite dev` and `vite build`, so the browser still receives one complete page.
function htmlIncludes(): Plugin {
  return {
    name: "html-includes",
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html.replace(/^[ \t]*<!-- @include (\S+) -->\n/gm, (_, file: string) =>
          readFileSync(resolve(__dirname, file), "utf8")
        ),
    },
    handleHotUpdate({ file, server }) {
      if (file.startsWith(resolve(__dirname, "src/ui"))) {
        server.ws.send({ type: "full-reload" });
        return [];
      }
    },
  };
}

export default defineConfig({
  plugins: [htmlIncludes()],
  build: {
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
        },
      },
    },
  },
});
