// Abre Chrome: arma el sitio con la cara nueva entera, lo sirve y corre los guiones de revisar que se le nombran, uno atrás del otro.
//   node .tmp-agente/f-aud.mjs "a delatores wheel --semillas 200" "m sorpresa todos"
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const env = { ...process.env, VITE_SITIO_NUEVO: "1", VITE_MUNDO: "1", VITE_ANOTARSE_NUEVO: "1", CDP_PORT: "9455" };
const DIST = "dist-cara-entera", BASE = "http://localhost:4173";
if (process.env.SIN_ARMAR !== "1") {
  const b = spawnSync("pnpm", ["exec", "vite", "build", "--outDir", DIST, "--logLevel", "error"], { stdio: "inherit", shell: true, env, timeout: 900_000 });
  if (b.status) process.exit(3);
}
const sirve = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", DIST, "--port", "4173", "--strictPort"], { env, stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break; } catch { /* todavía no */ } await new Promise((r) => setTimeout(r, 1000)); }
const tipos = { a: "audit", m: "medir", c: "check", s: "" };
mkdirSync(".tmp-agente/f-aud", { recursive: true });
let mal = 0;
for (const pedido of process.argv.slice(2)) {
  const [t, nombre, ...resto] = pedido.split(" ");
  const guion = "scripts/" + [tipos[t], nombre].filter(Boolean).join("-") + ".mjs";
  const args = resto.map((x) => x.replace("URL", BASE));
  if (!args.includes("--sin-base") && !args.includes("--base")) args.push("--base", BASE);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [guion, ...args.filter((x) => x !== "--sin-base")], { env, encoding: "utf8", maxBuffer: 256e6, timeout: Number(process.env.TOPE_MIN || 85) * 60_000 });
  const sale = (r.stdout ?? "") + (r.stderr ?? "");
  writeFileSync(`.tmp-agente/f-aud/${pedido.replace(/[^\w.-]+/g, "_").slice(0, 80)}.log`, sale);
  if (r.status !== 0) mal++;
  console.log(`\n===== ${pedido} -> ${r.status}${r.error ? " " + r.error.message : ""} en ${Math.round((Date.now() - t0) / 1000)} s`);
  console.log(sale.split("\n").slice(-Number(process.env.RENGLONES || 45)).join("\n"));
}
spawnSync("taskkill", ["/pid", String(sirve.pid), "/T", "/F"], { shell: true });
process.exit(mal ? 1 : 0);
