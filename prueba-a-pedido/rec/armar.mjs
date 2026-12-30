// Junta el servicio en un solo archivo de Node: .tmp-agente/rec/servicio.js
import { build } from "vite";
await build({
  configFile: false, publicDir: false, logLevel: "warn", ssr: { noExternal: true },
  plugins: [{ name: "cf", enforce: "pre", resolveId: (id) => (id === "cloudflare:workers" ? "\0cf" : null), load: (id) => (id === "\0cf" ? "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }" : null) }],
  build: { ssr: ".tmp-agente/rec/servicio.ts", outDir: ".tmp-agente/rec/armado", emptyOutDir: true, minify: false, target: "node22", rollupOptions: { output: { entryFileNames: "servicio.mjs", codeSplitting: false } } },
});
const { montar } = await import(new URL("armado/" + "servicio" + ".mjs", import.meta.url).href);
const m = montar(), ana = await m.persona("a");
const r = await m.mandar("/v1/identidad", { headers: { Origin: "http://localhost:4173", Authorization: `Bearer ${ana.sesion}` } });
console.log("el servicio contesta", r.estado, r.texto.slice(0, 200));
