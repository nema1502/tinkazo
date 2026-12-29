import { resolve } from "node:path";
import { defineConfig } from "vite";
import { soloElNucleo } from "../en-el-armado";

/** Un solo archivo que corre en Node. Las dependencias quedan afuera: las instala quien lo usa. */
export default defineConfig({
  root: import.meta.dirname,
  publicDir: false,
  plugins: [soloElNucleo(), {
    name: "catalogo-sin-escenas",
    enforce: "pre",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").endsWith("/games/pixi/kit/catalogo.ts")) return;
      // El selector solo necesita los datos, no las funciones que importan las escenas.
      const data = code.replace(/^\s*cargar: \(\) => import\(.*$/gm, "");
      if (/\bimport\s*\(/.test(data)) throw new Error("Revisar las escenas del catálogo");
      return data;
    },
  }],
  build: {
    target: "node22",
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    minify: false,
    lib: { entry: resolve(import.meta.dirname, "src/tinkazo-mcp.ts"), formats: ["es"], fileName: () => "tinkazo-mcp.js" },
    rollupOptions: {
      external: [/^node:/, /^@stellar\//, /^@noble\//, /^@modelcontextprotocol\//, /^@jitl\//, /^quickjs-emscripten-core/, "zod"],
      output: { codeSplitting: false, banner: "#!/usr/bin/env node" },
      treeshake: { propertyReadSideEffects: false },
    },
  },
});
