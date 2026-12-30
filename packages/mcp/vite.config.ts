import { resolve } from "node:path";
import { defineConfig } from "vite";
import { catalogoSinEscenas, soloElNucleo } from "../en-el-armado";

/** Un solo archivo que corre en Node. Las dependencias quedan afuera: las instala quien lo usa. */
export default defineConfig({
  root: import.meta.dirname,
  publicDir: false,
  plugins: [soloElNucleo(), catalogoSinEscenas()],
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
