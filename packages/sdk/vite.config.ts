import { resolve } from "node:path";
import { defineConfig } from "vite";
import { soloElNucleo } from "../en-el-armado";
import { withTheLicenses } from "../distribution/licenses";

/**
 * Dos armados. El de siempre deja afuera las dependencias, que las instala quien lo usa. El de la página (`--mode browser`) trae
 * todo adentro: un solo archivo para un `<script type="module">`, sin herramientas.
 */
export default defineConfig(({ mode }) => {
  const enteroParaLaPagina = mode === "browser";
  return {
    root: import.meta.dirname,
    publicDir: false,
    plugins: [soloElNucleo(), withTheLicenses()],
    build: {
      target: "es2022",
      outDir: resolve(import.meta.dirname, "dist"),
      emptyOutDir: !enteroParaLaPagina,
      minify: enteroParaLaPagina,
      sourcemap: false,
      chunkSizeWarningLimit: 2000,
      lib: { entry: resolve(import.meta.dirname, "src/index.ts"), formats: ["es"], fileName: () => (enteroParaLaPagina ? "tinkazo.browser.js" : "index.js") },
      rollupOptions: {
        external: enteroParaLaPagina ? [] : [/^@stellar\//, /^@noble\//],
        output: { codeSplitting: false },
        // Leer una propiedad no hace nada: sin esto se queda la elección de red de la página, que nadie usa.
        treeshake: { propertyReadSideEffects: false },
      },
    },
  };
});
