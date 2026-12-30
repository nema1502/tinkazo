import { resolve } from "node:path";
import { defineConfig } from "vite";
import { catalogoSinEscenas, soloElNucleo } from "../en-el-armado";
import { withTheLicenses } from "../distribution/licenses";

/**
 * Tres armados. El de siempre deja afuera las dependencias, que las instala quien lo usa. El de la página (`--mode browser`) trae
 * todo adentro: un solo archivo para un `<script type="module">`, sin herramientas. El de antes de conectar (`--mode offline`) también, y
 * trae solo la revisión de la lista y el selector de juegos.
 */
export default defineConfig(({ mode }) => {
  const offline = mode === "offline";
  const enteroParaLaPagina = mode === "browser" || offline;
  return {
    root: import.meta.dirname,
    publicDir: false,
    plugins: [soloElNucleo(), offline && catalogoSinEscenas(), withTheLicenses()],
    build: {
      target: "es2022",
      outDir: resolve(import.meta.dirname, "dist"),
      emptyOutDir: !enteroParaLaPagina,
      minify: enteroParaLaPagina,
      sourcemap: false,
      chunkSizeWarningLimit: 2000,
      lib: { entry: resolve(import.meta.dirname, offline ? "src/offline.ts" : "src/index.ts"), formats: ["es"], fileName: () => (offline ? "offline.js" : enteroParaLaPagina ? "tinkazo.browser.js" : "index.js") },
      rollupOptions: {
        external: enteroParaLaPagina ? [] : [/^@stellar\//, /^@noble\//],
        output: { codeSplitting: false },
        // Leer una propiedad no hace nada: sin esto se queda la elección de red de la página, que nadie usa.
        treeshake: { propertyReadSideEffects: false },
      },
    },
  };
});
