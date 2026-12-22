import { fileURLToPath } from "node:url";
// Las partes del banco, nombradas acá para que viajen con la orden.
export const PARTES = ["index.html", "banco.ts", "utileria.ts"];
const aca = fileURLToPath(new URL("./", import.meta.url));
export default { root: aca, base: "./", logLevel: "warn", build: { outDir: "../dist-banco", emptyOutDir: true, target: "es2022", rollupOptions: { input: aca + PARTES[0] }, chunkSizeWarningLimit: 3000 } };
